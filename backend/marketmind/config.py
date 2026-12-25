import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# The backend folder (parent of the `marketmind` package).
BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = BACKEND_DIR.parent

DEFAULT_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://marketmind-liard.vercel.app",
)


@dataclass
class Settings:
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    reasoning_effort: str = "low"
    tavily_api_key: str = ""
    mongodb_uri: str = ""
    mongodb_db: str = "marketmind"
    emailjs_service_id: str = ""
    emailjs_template_id: str = ""
    emailjs_public_key: str = ""
    emailjs_private_key: str = ""
    require_email_verification: bool | None = None
    otp_ttl_minutes: int = 10
    otp_cooldown_seconds: int = 60
    otp_max_attempts: int = 5
    results_per_search: int = 3
    max_docs: int = 10
    doc_char_limit: int = 30000
    chunk_chars: int = 900
    passages_per_agent: int = 8
    secure_cookies: bool = False
    cookie_samesite: str = "lax"
    session_days: int = 14
    max_active_runs: int = 1
    # Runs older than this are treated as dead (0 = never). Set on Vercel.
    run_timeout_seconds: int = 0
    allowed_origins: tuple = DEFAULT_ORIGINS

    @property
    def emailjs_configured(self) -> bool:
        return bool(self.emailjs_service_id and self.emailjs_template_id and self.emailjs_public_key)

    @property
    def email_verification_enabled(self) -> bool:
        if self.require_email_verification is not None:
            return self.require_email_verification
        return self.emailjs_configured


def _parse_optional_bool(raw: str | None) -> bool | None:
    if raw is None or not raw.strip():
        return None
    val = raw.strip().lower()
    if val in ("1", "true", "yes"):
        return True
    if val in ("0", "false", "no"):
        return False
    return None


def _parse_origins(raw: str) -> tuple[str, ...]:
    merged = list(DEFAULT_ORIGINS)
    for item in raw.split(","):
        origin = item.strip().rstrip("/")
        if origin and origin not in merged:
            merged.append(origin)
    return tuple(merged)


def load_settings() -> Settings:
    load_dotenv()
    load_dotenv(BACKEND_DIR / ".env")
    load_dotenv(ROOT_DIR / ".env")
    on_vercel = os.getenv("VERCEL", "").lower() in ("1", "true", "yes")
    secure_env = os.getenv("MARKETMIND_SECURE_COOKIES", "").lower() in ("1", "true", "yes")
    samesite = os.getenv("COOKIE_SAMESITE", "lax").strip().lower()
    if samesite not in ("lax", "strict", "none"):
        samesite = "lax"
    return Settings(
        groq_api_key=os.getenv("GROQ_API_KEY", ""),
        groq_model=os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
        reasoning_effort=os.getenv("GROQ_REASONING_EFFORT", "low"),
        tavily_api_key=os.getenv("TAVILY_API_KEY", ""),
        mongodb_uri=os.getenv("MONGODB_URI", ""),
        mongodb_db=os.getenv("MONGODB_DB", "marketmind"),
        emailjs_service_id=os.getenv("EMAILJS_SERVICE_ID", "").strip(),
        emailjs_template_id=os.getenv("EMAILJS_TEMPLATE_ID", "").strip(),
        emailjs_public_key=os.getenv("EMAILJS_PUBLIC_KEY", "").strip(),
        emailjs_private_key=os.getenv("EMAILJS_PRIVATE_KEY", "").strip(),
        require_email_verification=_parse_optional_bool(os.getenv("REQUIRE_EMAIL_VERIFICATION")),
        secure_cookies=secure_env or on_vercel or samesite == "none",
        cookie_samesite=samesite,
        # just above maxDuration in vercel.json
        run_timeout_seconds=320 if on_vercel else 0,
        allowed_origins=_parse_origins(os.getenv("ALLOWED_ORIGINS", "")),
    )
