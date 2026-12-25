import asyncio
import json
import os
from typing import Any
import re
from pathlib import Path
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from datetime import datetime, timezone

from . import auth
from .app import make_pipeline
from .config import Settings, load_settings
from .emailjs import EmailError, EmailJSMailer
from .marketdata import RANGES, MarketData, MarketDataError
from .store import TERMINAL, Store

WEB = Path(__file__).parent / "web"
SYMBOL_RE = re.compile(r"^[A-Z0-9&\-]{1,20}\.(NS|BO)$")


# ---- request models --------------------------------------------------------------
class SignupIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=200)
    verification_token: str = Field(default="", max_length=200)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not auth.EMAIL_RE.match(v):
            raise ValueError("Enter a valid email address.")
        return v

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Enter your name.")
        return v


class SendOtpIn(BaseModel):
    email: str = Field(max_length=200)
    name: str = Field(default="", max_length=80)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not auth.EMAIL_RE.match(v):
            raise ValueError("Enter a valid email address.")
        return v


class VerifyOtpIn(BaseModel):
    email: str = Field(max_length=200)
    code: str = Field(min_length=6, max_length=6)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not auth.EMAIL_RE.match(v):
            raise ValueError("Enter a valid email address.")
        return v

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        v = v.strip()
        if not (len(v) == 6 and v.isdigit()):
            raise ValueError("Enter the 6-digit code.")
        return v


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=200)


class DeleteAccountIn(BaseModel):
    password: str = Field(max_length=200)


class ResearchIn(BaseModel):
    query: str = Field(min_length=1, max_length=200)


class NoteIn(BaseModel):
    note: str = Field(max_length=5000)


class PrefIn(BaseModel):
    value: Any = None
    at: int = Field(ge=0)


class ComparisonIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    symbols: list[str] = Field(min_length=2, max_length=4)
    range: str = "1y"


class WatchIn(BaseModel):
    symbol: str
    name: str = Field(default="", max_length=200)


# ---- dependencies ---------------------------------------------------------------------
def current_user(request: Request) -> dict:
    token = request.cookies.get(auth.COOKIE)
    if not token:
        raise HTTPException(401, "Sign in to continue.")
    user = request.app.state.store.get_session_user(auth.token_hash(token))
    if not user:
        raise HTTPException(401, "Your session has expired. Sign in again.")
    return user


def same_origin(request: Request) -> None:
    """Reject cross-site state-changing requests (defence in depth on top of SameSite cookies)."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    origin = (request.headers.get("origin") or "").rstrip("/")
    if not origin:
        return
    origin_host = urlparse(origin).netloc.lower()
    allowed = {o.rstrip("/").lower() for o in request.app.state.settings.allowed_origins}
    hosts = {
        (request.headers.get("host") or "").lower(),
        (request.headers.get("x-forwarded-host") or "").split(",")[0].strip().lower(),
    }
    hosts.discard("")
    if origin_host not in hosts and origin.lower() not in allowed:
        raise HTTPException(403, "Cross-site request blocked.")


def clean_symbol(raw: str) -> str:
    sym = raw.strip().upper()
    if not SYMBOL_RE.match(sym):
        raise HTTPException(400, "Use an NSE or BSE symbol such as TCS.NS.")
    return sym


def public_user(u: dict) -> dict:
    return {
        "id": u["id"],
        "name": u["name"],
        "email": u["email"],
        "email_verified": bool(u.get("email_verified", False)),
        "created_at": u["created_at"],
    }


PREF_KEYS = {"compare", "theme", "research_draft", "bio", "avatar", "watch_sort"}
MAX_PREF_CHARS = 20_000


router = APIRouter(prefix="/api", dependencies=[Depends(same_origin)])


# ---- auth ------------------------------------------------------------------------------
def _start_session(request: Request, response: Response, user_id: int) -> None:
    s: Settings = request.app.state.settings
    token = auth.new_token()
    request.app.state.store.create_session(user_id, auth.token_hash(token), s.session_days)
    response.set_cookie(auth.COOKIE, token, max_age=s.session_days * 86400, httponly=True,
                        samesite=s.cookie_samesite, secure=s.secure_cookies, path="/")


@router.get("/health")
def health(request: Request):
    s = request.app.state.settings
    return {"llm": bool(s.groq_api_key), "search": bool(s.tavily_api_key)}


@router.get("/auth/config")
def auth_config(request: Request):
    s: Settings = request.app.state.settings
    return {"email_verification": s.email_verification_enabled}


@router.post("/auth/send-otp")
def send_otp(body: SendOtpIn, request: Request):
    s: Settings = request.app.state.settings
    if not s.email_verification_enabled:
        raise HTTPException(400, "Email verification is not enabled on this server.")
    lim = request.app.state.otp_limiter
    ip = request.client.host if request.client else "?"
    if lim.blocked(ip):
        raise HTTPException(429, "Too many verification emails requested. Try again later.")

    store: Store = request.app.state.store
    if store.get_user_by_email(body.email):
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")

    existing = store.get_email_otp(body.email)
    if existing and existing.get("created_at"):
        created = existing["created_at"]
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        elapsed = (datetime.now(timezone.utc) - created).total_seconds()
        if elapsed < s.otp_cooldown_seconds:
            wait = max(1, int(s.otp_cooldown_seconds - elapsed))
            raise HTTPException(429, f"Please wait {wait} seconds before requesting another code.")

    code = auth.new_otp()
    mailer: EmailJSMailer = request.app.state.mailer
    try:
        mailer.send_otp(body.email, code, name=body.name.strip(), expires_minutes=s.otp_ttl_minutes)
    except EmailError as exc:
        raise HTTPException(502, f"Could not send verification email: {exc}")

    store.save_email_otp(body.email, auth.otp_hash(body.email, code), ttl_minutes=s.otp_ttl_minutes)
    lim.hit(ip)
    return {"ok": True, "expires_in": s.otp_ttl_minutes * 60, "cooldown": s.otp_cooldown_seconds}


@router.post("/auth/verify-otp")
def verify_otp(body: VerifyOtpIn, request: Request):
    s: Settings = request.app.state.settings
    store: Store = request.app.state.store
    rec = store.get_email_otp(body.email)
    if not rec or not rec.get("code_hash"):
        raise HTTPException(400, "No active code found for this email. Request a new code.")

    if int(rec.get("attempts", 0)) >= s.otp_max_attempts:
        store.delete_email_otp(body.email)
        raise HTTPException(429, "Too many wrong attempts. Request a new verification code.")

    if not auth.verify_hash(auth.otp_hash(body.email, body.code), rec["code_hash"]):
        attempts = store.bump_otp_attempts(body.email)
        left = max(0, s.otp_max_attempts - attempts)
        if left == 0:
            store.delete_email_otp(body.email)
            raise HTTPException(429, "Too many wrong attempts. Request a new verification code.")
        raise HTTPException(400, f"Incorrect code. {left} {'try' if left == 1 else 'tries'} left.")

    token = auth.new_token()
    store.mark_otp_verified(body.email, auth.token_hash(token), ttl_minutes=15)
    return {"ok": True, "verification_token": token}


@router.post("/auth/signup", status_code=201)
def signup(body: SignupIn, request: Request, response: Response):
    s: Settings = request.app.state.settings
    lim = request.app.state.signup_limiter
    key = request.client.host if request.client else "?"
    if lim.blocked(key):
        raise HTTPException(429, "Too many sign-ups from this address. Try again later.")
    lim.hit(key)
    store: Store = request.app.state.store
    if store.get_user_by_email(body.email):
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")

    email_verified = False
    if s.email_verification_enabled or body.verification_token:
        if not body.verification_token:
            raise HTTPException(400, "Verify your email address before creating an account.")
        if not store.consume_verified_email(body.email, auth.token_hash(body.verification_token)):
            raise HTTPException(400, "Your email verification has expired or is invalid. Verify again.")
        email_verified = True

    try:
        uid = store.create_user(
            body.email,
            body.name,
            auth.hash_password(body.password),
            email_verified=email_verified,
        )
    except ValueError:
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    _start_session(request, response, uid)
    return public_user(store.get_user(uid))


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response):
    lim = request.app.state.login_limiter
    email = body.email.strip().lower()
    key = f"{request.client.host if request.client else '?'}|{email}"
    if lim.blocked(key):
        raise HTTPException(429, "Too many failed attempts. Wait a few minutes and try again.")
    store: Store = request.app.state.store
    user = store.get_user_by_email(email)
    ok = auth.verify_password(body.password, user["password_hash"] if user else auth.DUMMY_HASH)
    if not user or not ok:
        lim.hit(key)
        raise HTTPException(401, "Incorrect email or password.")
    lim.reset(key)
    _start_session(request, response, user["id"])
    return public_user(user)


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response):
    token = request.cookies.get(auth.COOKIE)
    if token:
        request.app.state.store.delete_session(auth.token_hash(token))
    s: Settings = request.app.state.settings
    response.delete_cookie(auth.COOKIE, path="/", samesite=s.cookie_samesite, secure=s.secure_cookies)


@router.get("/auth/me")
def me(user: dict = Depends(current_user)):
    return public_user(user)


@router.patch("/auth/me")
def update_me(body: ProfileIn, request: Request, user: dict = Depends(current_user)):
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Enter your name.")
    request.app.state.store.update_user_name(user["id"], name)
    return public_user({**user, "name": name})


@router.post("/auth/password", status_code=204)
def change_password(body: PasswordIn, request: Request, user: dict = Depends(current_user)):
    if not auth.verify_password(body.current, user["password_hash"]):
        raise HTTPException(400, "Your current password is incorrect.")
    store: Store = request.app.state.store
    store.update_password(user["id"], auth.hash_password(body.new))
    store.delete_other_sessions(user["id"], auth.token_hash(request.cookies[auth.COOKIE]))


@router.post("/auth/delete", status_code=204)
def delete_account(body: DeleteAccountIn, request: Request, response: Response,
                   user: dict = Depends(current_user)):
    if not auth.verify_password(body.password, user["password_hash"]):
        raise HTTPException(400, "Password is incorrect.")
    request.app.state.store.delete_user(user["id"])
    s: Settings = request.app.state.settings
    response.delete_cookie(auth.COOKIE, path="/", samesite=s.cookie_samesite, secure=s.secure_cookies)


# ---- preferences, saved comparisons, profile, export ------------------------------------------------
@router.get("/prefs")
def get_prefs(request: Request, user: dict = Depends(current_user)):
    return request.app.state.store.prefs_all(user["id"])


@router.put("/prefs/{key}")
def put_pref(key: str, body: PrefIn, request: Request, user: dict = Depends(current_user)):
    if key not in PREF_KEYS:
        raise HTTPException(400, "Unknown preference.")
    if len(json.dumps(body.value)) > MAX_PREF_CHARS:
        raise HTTPException(413, "That value is too large to save.")
    return request.app.state.store.pref_set(user["id"], key, body.value, body.at)


@router.get("/comparisons")
def list_comparisons(request: Request, user: dict = Depends(current_user)):
    return request.app.state.store.cmp_list(user["id"])


@router.post("/comparisons", status_code=201)
def add_comparison(body: ComparisonIn, request: Request, user: dict = Depends(current_user)):
    if body.range not in RANGES:
        raise HTTPException(400, "Range must be one of " + ", ".join(RANGES))
    syms = list(dict.fromkeys(clean_symbol(s) for s in body.symbols))
    if len(syms) < 2:
        raise HTTPException(400, "A comparison needs at least two different stocks.")
    store: Store = request.app.state.store
    if len(store.cmp_list(user["id"])) >= 30:
        raise HTTPException(400, "You have 30 saved comparisons. Delete one first.")
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Give the comparison a name.")
    return {"id": store.cmp_add(user["id"], name, syms, body.range)}


@router.delete("/comparisons/{cmp_id}", status_code=204)
def delete_comparison(cmp_id: int, request: Request, user: dict = Depends(current_user)):
    if not request.app.state.store.cmp_delete(user["id"], cmp_id):
        raise HTTPException(404, "Comparison not found.")


@router.get("/profile")
def profile(request: Request, user: dict = Depends(current_user)):
    store: Store = request.app.state.store
    runs = store.list_runs(user["id"], limit=1)
    return {**public_user(user), **store.profile_stats(user["id"]),
            "last_research": runs[0] if runs else None}


@router.get("/account/export")
def export_account(request: Request, user: dict = Depends(current_user)):
    store: Store = request.app.state.store
    data = {
        "account": public_user(user),
        "watchlist": store.wl_list(user["id"]),
        "preferences": store.prefs_all(user["id"]),
        "saved_comparisons": store.cmp_list(user["id"]),
        "research": [store.get(r["id"], user["id"]) for r in store.list_runs(user["id"])],
    }
    return JSONResponse(data, headers={"Content-Disposition": 'attachment; filename="marketmind-data.json"'})


# ---- market data -----------------------------------------------------------------------------
def _market(request: Request) -> MarketData:
    return request.app.state.market


def _guard(fn, *args):
    try:
        return fn(*args)
    except MarketDataError as exc:
        raise HTTPException(502, f"Market data is unavailable: {exc}")


@router.get("/market/indices")
def market_indices(request: Request, user: dict = Depends(current_user)):
    return _market(request).indices()


@router.get("/market/recommendations")
def market_recommendations(request: Request, limit: int = 6, category: str = "all",
                           user: dict = Depends(current_user)):
    if not 1 <= limit <= 12:
        raise HTTPException(400, "Limit must be between 1 and 12.")
    if category not in ("all", "momentum", "news"):
        raise HTTPException(400, "Category must be one of all, momentum, news.")
    return _guard(_market(request).recommendations, limit, category)


@router.get("/market/search")
def market_search(q: str, request: Request, user: dict = Depends(current_user)):
    q = q.strip()
    if len(q) < 2:
        return []
    return _guard(_market(request).search, q[:60])


@router.get("/market/stock/{symbol}")
def market_stock(symbol: str, request: Request, user: dict = Depends(current_user)):
    sym = clean_symbol(symbol)
    m = _market(request)
    data = _guard(m.stock, sym)
    return {**data, "quote": m.quote(sym, data["name"])}


@router.get("/market/stock/{symbol}/history")
def market_history(symbol: str, request: Request, range: str = "1y", user: dict = Depends(current_user)):
    if range not in RANGES:
        raise HTTPException(400, "Range must be one of " + ", ".join(RANGES))
    return _guard(_market(request).history, clean_symbol(symbol), range)


@router.get("/market/stock/{symbol}/news")
def market_news(symbol: str, request: Request, user: dict = Depends(current_user)):
    return _market(request).news(clean_symbol(symbol))


@router.get("/market/compare")
def market_compare(symbols: str, request: Request, range: str = "1y", user: dict = Depends(current_user)):
    syms = list(dict.fromkeys(clean_symbol(s) for s in symbols.split(",") if s.strip()))
    if not 2 <= len(syms) <= 4:
        raise HTTPException(400, "Pick between 2 and 4 stocks to compare.")
    if range not in RANGES:
        raise HTTPException(400, "Range must be one of " + ", ".join(RANGES))
    return _guard(_market(request).compare, syms, range)


# ---- watchlist ----------------------------------------------------------------------------------
@router.get("/watchlist")
def watchlist(request: Request, user: dict = Depends(current_user)):
    items = request.app.state.store.wl_list(user["id"])
    quotes = _market(request).quotes([(i["symbol"], i["name"]) for i in items])
    return [{"symbol": i["symbol"], "name": i["name"], "quote": q} for i, q in zip(items, quotes)]


@router.post("/watchlist", status_code=201)
def watch_add(body: WatchIn, request: Request, user: dict = Depends(current_user)):
    sym = clean_symbol(body.symbol)
    store: Store = request.app.state.store
    if len(store.wl_list(user["id"])) >= 50:
        raise HTTPException(400, "Your watchlist is full (50 stocks).")
    store.wl_add(user["id"], sym, body.name.strip() or sym)
    return {"symbol": sym}


@router.delete("/watchlist/{symbol}", status_code=204)
def watch_remove(symbol: str, request: Request, user: dict = Depends(current_user)):
    request.app.state.store.wl_remove(user["id"], clean_symbol(symbol))


# ---- research -------------------------------------------------------------------------------------
def _job(app: FastAPI, run_id: str, query: str) -> None:
    store: Store = app.state.store
    try:
        pipeline = app.state.pipeline_factory(app.state.settings, store)
    except Exception as exc:
        msg = f"{type(exc).__name__}: {exc}"
        store.add_event(run_id, "failed", {"error": msg})
        store.update(run_id, status="failed", error=msg)
        return
    pipeline.run(run_id, query)


def _expire_stale(request: Request, user: dict) -> None:
    seconds = request.app.state.settings.run_timeout_seconds
    if seconds:
        request.app.state.store.expire_stale(user["id"], seconds)


@router.post("/research", status_code=202)
def start_research(body: ResearchIn, request: Request, bg: BackgroundTasks,
                   user: dict = Depends(current_user)):
    store: Store = request.app.state.store
    _expire_stale(request, user)
    if store.active_count(user["id"]) >= request.app.state.settings.max_active_runs:
        raise HTTPException(409, "You already have research running. Wait for it to finish or cancel it.")
    query = body.query.strip()
    if not query:
        raise HTTPException(422, "Enter a company name or ticker.")
    run_id = store.create(query, user["id"])
    bg.add_task(_job, request.app, run_id, query)
    return {"run_id": run_id}


@router.get("/research")
def list_research(request: Request, user: dict = Depends(current_user)):
    _expire_stale(request, user)
    return request.app.state.store.list_runs(user["id"])


def _own_run(request: Request, run_id: str, user: dict) -> dict:
    _expire_stale(request, user)
    run = request.app.state.store.get(run_id, user["id"])
    if not run:
        raise HTTPException(404, "Research not found.")
    return run


@router.get("/research/{run_id}")
def get_research(run_id: str, request: Request, user: dict = Depends(current_user)):
    return _own_run(request, run_id, user)


@router.delete("/research/{run_id}", status_code=204)
def delete_research(run_id: str, request: Request, user: dict = Depends(current_user)):
    run = _own_run(request, run_id, user)
    if run["status"] not in TERMINAL:
        raise HTTPException(409, "Cancel the research before deleting it.")
    request.app.state.store.delete_run(run_id, user["id"])


@router.patch("/research/{run_id}")
def note_research(run_id: str, body: NoteIn, request: Request, user: dict = Depends(current_user)):
    _own_run(request, run_id, user)
    request.app.state.store.set_note(run_id, user["id"], body.note)
    return {"note": body.note}


@router.post("/research/{run_id}/cancel", status_code=202)
def cancel_research(run_id: str, request: Request, user: dict = Depends(current_user)):
    _own_run(request, run_id, user)
    if not request.app.state.store.request_cancel(run_id, user["id"]):
        raise HTTPException(409, "This research has already finished.")
    return {"ok": True}


@router.get("/research/{run_id}/report.md", response_class=PlainTextResponse)
def download_report(run_id: str, request: Request, user: dict = Depends(current_user)):
    run = _own_run(request, run_id, user)
    if not run["result"]:
        raise HTTPException(409, f"The research is {run['status']}.")
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", run["result"]["company"]["symbol"]) or "report"
    return PlainTextResponse(run["result"]["report_markdown"], headers={
        "Content-Disposition": f'attachment; filename="marketmind-{name}.md"'})


@router.get("/research/{run_id}/events")
async def research_events(run_id: str, request: Request, after: int = 0, user: dict = Depends(current_user)):
    store: Store = request.app.state.store
    await run_in_threadpool(_own_run, request, run_id, user)
    try:
        last = max(after, int(request.headers.get("last-event-id", 0)))
    except ValueError:
        last = after

    async def gen():
        nonlocal last
        idle = 0
        while True:
            # Read the status first: terminal events are written before the status flips.
            status = await run_in_threadpool(store.get_status, run_id)
            events = await run_in_threadpool(store.events_after, run_id, last)
            for e in events:
                last = e["seq"]
                yield f"id: {last}\nevent: {e['type']}\ndata: {json.dumps(e['data'])}\n\n"
            if status is None or (status in TERMINAL and not events):
                yield "event: end\ndata: {}\n\n"
                return
            if await request.is_disconnected():
                return
            idle = 0 if events else idle + 1
            if idle and idle % 30 == 0:
                yield ": keep-alive\n\n"
            await asyncio.sleep(0.4)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---- app factory ---------------------------------------------------------------------------------------# IPO Intelligence (kept in its own module)
from . import ipo  # noqa: E402

router.include_router(ipo.build(current_user))


def create_app(settings: Settings | None = None, store: Store | None = None,
               market=None, pipeline_factory=None, mailer=None) -> FastAPI:
    settings = settings or load_settings()
    app = FastAPI(title="MarketMind", docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.state.settings = settings
    app.state.store = store or Store(settings.mongodb_uri, settings.mongodb_db)
    app.state.market = market or MarketData()
    app.state.pipeline_factory = pipeline_factory or make_pipeline
    app.state.mailer = mailer or EmailJSMailer(
        settings.emailjs_service_id,
        settings.emailjs_template_id,
        settings.emailjs_public_key,
        settings.emailjs_private_key,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.login_limiter = auth.Limiter(8, 600)
    app.state.signup_limiter = auth.Limiter(10, 3600)
    app.state.otp_limiter = auth.Limiter(10, 3600)
    if os.getenv("VERCEL", "").lower() not in ("1", "true", "yes"):
        app.state.store.mark_interrupted()
    app.include_router(router)

    if (WEB / "index.html").exists():
        if (WEB / "assets").exists():
            app.mount("/assets", StaticFiles(directory=WEB / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                raise HTTPException(404, "Not found")
            target = (WEB / path).resolve()
            if path and target.is_file() and WEB.resolve() in target.parents:
                return FileResponse(target)
            return FileResponse(WEB / "index.html")
    else:
        @app.get("/", include_in_schema=False)
        def root():
            return {"service": "MarketMind API", "status": "ok", "docs": "/api/docs"}
    return app


_default_app = None


def __getattr__(name: str):
    """Build the default app lazily so importing this module has no side effects."""
    global _default_app
    if name == "app":
        if _default_app is None:
            _default_app = create_app()
        return _default_app
    raise AttributeError(name)
