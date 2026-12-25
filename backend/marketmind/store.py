"""MongoDB Atlas-backed persistence layer for MarketMind.

Keeps the exact public interface previously provided by the SQLite Store so
the FastAPI routes, pipeline, and frontend remain unchanged.
"""

from __future__ import annotations

import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import certifi
from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError

TERMINAL = {"completed", "completed_with_gaps", "failed", "cancelled"}


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _now() -> str:
    return _now_dt().isoformat()


def _strip_id(doc: dict | None) -> dict | None:
    if doc is None:
        return None
    out = dict(doc)
    out.pop("_id", None)
    return out


class Store:
    def __init__(self, uri: str = "", db_name: str = "marketmind", *, db: Any = None):
        self.db_name = db_name
        self._lock = threading.RLock()
        self._client: MongoClient | None = None

        if db is not None:
            self.db = db
        else:
            if not uri:
                raise RuntimeError(
                    "MONGODB_URI is not set. Add your MongoDB Atlas connection string to .env."
                )
            kwargs: dict[str, Any] = {"serverSelectionTimeoutMS": 5000}
            lower_uri = uri.lower()
            if lower_uri.startswith("mongodb+srv://") or "tls=true" in lower_uri or "ssl=true" in lower_uri:
                kwargs["tlsCAFile"] = certifi.where()
            self._client = MongoClient(uri, **kwargs)
            self.db = self._client[db_name]

        self.users = self.db["users"]
        self.sessions = self.db["sessions"]
        self.email_otps = self.db["email_otps"]
        self.runs = self.db["runs"]
        self.run_events = self.db["run_events"]
        self.user_prefs = self.db["user_prefs"]
        self.saved_comparisons = self.db["saved_comparisons"]
        self.watchlist = self.db["watchlist"]
        self.counters = self.db["counters"]

        self._ensure_indexes()

    def _ensure_indexes(self) -> None:
        self.users.create_index([("id", ASCENDING)], unique=True)
        self.users.create_index([("email", ASCENDING)], unique=True)

        self.sessions.create_index([("token_hash", ASCENDING)], unique=True)
        self.sessions.create_index([("user_id", ASCENDING)])
        self.sessions.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

        self.email_otps.create_index([("email", ASCENDING)], unique=True)
        self.email_otps.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

        self.runs.create_index([("id", ASCENDING)], unique=True)
        self.runs.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])

        self.run_events.create_index([("run_id", ASCENDING), ("seq", ASCENDING)], unique=True)

        self.user_prefs.create_index([("user_id", ASCENDING), ("key", ASCENDING)], unique=True)

        self.saved_comparisons.create_index([("id", ASCENDING)], unique=True)
        self.saved_comparisons.create_index([("user_id", ASCENDING), ("id", DESCENDING)])

        self.watchlist.create_index([("user_id", ASCENDING), ("symbol", ASCENDING)], unique=True)

    def close(self) -> None:
        if self._client is not None:
            self._client.close()

    def _next_id(self, name: str) -> int:
        doc = self.counters.find_one_and_update(
            {"_id": name},
            {"$inc": {"seq": 1}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        return int(doc["seq"])

    # ---- users ----------------------------------------------------------
    def create_user(self, email: str, name: str, password_hash: str, *, email_verified: bool = False) -> int:
        if self.users.find_one({"email": email}, {"_id": 1}) is not None:
            raise ValueError("email already registered")
        user_id = self._next_id("users")
        try:
            self.users.insert_one({
                "id": user_id,
                "email": email,
                "name": name,
                "password_hash": password_hash,
                "email_verified": bool(email_verified),
                "created_at": _now(),
            })
        except DuplicateKeyError as exc:
            raise ValueError("email already registered") from exc
        return user_id

    # ---- email OTPs -------------------------------------------------------
    def save_email_otp(self, email: str, code_hash: str, ttl_minutes: int = 10) -> None:
        now = _now_dt()
        expires = now + timedelta(minutes=ttl_minutes)
        self.email_otps.update_one(
            {"email": email},
            {"$set": {
                "email": email,
                "code_hash": code_hash,
                "attempts": 0,
                "verified_token_hash": None,
                "created_at": now,
                "expires_at": expires,
            }},
            upsert=True,
        )

    def get_email_otp(self, email: str) -> dict | None:
        doc = self.email_otps.find_one({"email": email})
        if not doc:
            return None
        expires = doc.get("expires_at")
        if expires is not None:
            if expires.tzinfo is None:
                expires = expires.replace(tzinfo=timezone.utc)
            if expires <= _now_dt():
                self.email_otps.delete_one({"email": email})
                return None
        return _strip_id(doc)

    def bump_otp_attempts(self, email: str) -> int:
        doc = self.email_otps.find_one_and_update(
            {"email": email},
            {"$inc": {"attempts": 1}},
            return_document=ReturnDocument.AFTER,
        )
        return int(doc["attempts"]) if doc else 0

    def mark_otp_verified(self, email: str, token_hash: str, ttl_minutes: int = 15) -> None:
        now = _now_dt()
        self.email_otps.update_one(
            {"email": email},
            {"$set": {
                "verified_token_hash": token_hash,
                "code_hash": "",
                "verified_at": now,
                "expires_at": now + timedelta(minutes=ttl_minutes),
            }},
        )

    def consume_verified_email(self, email: str, token_hash: str) -> bool:
        import hmac

        rec = self.get_email_otp(email)
        if not rec or not rec.get("verified_token_hash"):
            return False
        if not hmac.compare_digest(rec["verified_token_hash"], token_hash):
            return False
        self.email_otps.delete_one({"email": email})
        return True

    def delete_email_otp(self, email: str) -> None:
        self.email_otps.delete_one({"email": email})

    def get_user_by_email(self, email: str) -> dict | None:
        return _strip_id(self.users.find_one({"email": email}))

    def get_user(self, user_id: int) -> dict | None:
        return _strip_id(self.users.find_one({"id": user_id}))

    def update_user_name(self, user_id: int, name: str) -> None:
        self.users.update_one({"id": user_id}, {"$set": {"name": name}})

    def update_password(self, user_id: int, password_hash: str) -> None:
        self.users.update_one({"id": user_id}, {"$set": {"password_hash": password_hash}})

    def delete_user(self, user_id: int) -> None:
        run_ids = [r["id"] for r in self.runs.find({"user_id": user_id}, {"id": 1})]
        if run_ids:
            self.run_events.delete_many({"run_id": {"$in": run_ids}})
            self.counters.delete_many({"_id": {"$in": [f"run_seq:{rid}" for rid in run_ids]}})
        self.runs.delete_many({"user_id": user_id})
        self.sessions.delete_many({"user_id": user_id})
        self.watchlist.delete_many({"user_id": user_id})
        self.user_prefs.delete_many({"user_id": user_id})
        self.saved_comparisons.delete_many({"user_id": user_id})
        self.users.delete_one({"id": user_id})

    # ---- sessions ---------------------------------------------------------
    def create_session(self, user_id: int, token_hash: str, days: int) -> None:
        now = _now_dt()
        expires = now + timedelta(days=days)
        self.sessions.delete_many({"expires_at": {"$lt": now}})
        self.sessions.insert_one({
            "token_hash": token_hash,
            "user_id": user_id,
            "created_at": now.isoformat(),
            "expires_at": expires,
        })

    def get_session_user(self, token_hash: str) -> dict | None:
        sess = self.sessions.find_one({"token_hash": token_hash, "expires_at": {"$gt": _now_dt()}})
        if not sess:
            return None
        return self.get_user(sess["user_id"])

    def delete_session(self, token_hash: str) -> None:
        self.sessions.delete_one({"token_hash": token_hash})

    def delete_other_sessions(self, user_id: int, keep_hash: str) -> None:
        self.sessions.delete_many({"user_id": user_id, "token_hash": {"$ne": keep_hash}})

    # ---- runs -----------------------------------------------------------------
    def create(self, query: str, user_id: int | None = None) -> str:
        run_id = uuid.uuid4().hex[:12]
        now = _now()
        self.runs.insert_one({
            "id": run_id,
            "user_id": user_id,
            "query": query,
            "status": "queued",
            "company": None,
            "created_at": now,
            "updated_at": now,
            "result": None,
            "error": None,
            "note": "",
            "cancel_requested": 0,
        })
        return run_id

    def update(self, run_id: str, **fields) -> None:
        fields["updated_at"] = _now()
        self.runs.update_one({"id": run_id}, {"$set": fields})

    @staticmethod
    def _run(doc: dict) -> dict:
        out = dict(doc)
        out.pop("_id", None)
        out.pop("cancel_requested", None)
        return out

    def get(self, run_id: str, user_id: int | None = None) -> dict | None:
        filt: dict[str, Any] = {"id": run_id}
        if user_id is not None:
            filt["user_id"] = user_id
        doc = self.runs.find_one(filt)
        return self._run(doc) if doc else None

    def get_status(self, run_id: str) -> str | None:
        doc = self.runs.find_one({"id": run_id}, {"status": 1})
        return doc["status"] if doc else None

    def list_runs(self, user_id: int, limit: int = 200) -> list[dict]:
        cursor = (
            self.runs.find(
                {"user_id": user_id},
                {"_id": 0, "id": 1, "query": 1, "status": 1, "company": 1, "created_at": 1, "note": 1},
            )
            .sort("created_at", DESCENDING)
            .limit(limit)
        )
        return list(cursor)

    def delete_run(self, run_id: str, user_id: int) -> bool:
        res = self.runs.delete_one({"id": run_id, "user_id": user_id})
        if res.deleted_count > 0:
            self.run_events.delete_many({"run_id": run_id})
            self.counters.delete_one({"_id": f"run_seq:{run_id}"})
            return True
        return False

    def set_note(self, run_id: str, user_id: int, note: str) -> bool:
        res = self.runs.update_one({"id": run_id, "user_id": user_id}, {"$set": {"note": note}})
        return res.matched_count > 0

    def active_count(self, user_id: int) -> int:
        return self.runs.count_documents({"user_id": user_id, "status": {"$nin": list(TERMINAL)}})

    def request_cancel(self, run_id: str, user_id: int) -> bool:
        res = self.runs.update_one(
            {"id": run_id, "user_id": user_id, "status": {"$nin": list(TERMINAL)}},
            {"$set": {"cancel_requested": 1}},
        )
        return res.matched_count > 0

    def cancel_requested(self, run_id: str) -> bool:
        doc = self.runs.find_one({"id": run_id}, {"cancel_requested": 1})
        return bool(doc and doc.get("cancel_requested"))

    def mark_interrupted(self) -> int:
        docs = list(self.runs.find({"status": {"$nin": list(TERMINAL)}}, {"id": 1}))
        for d in docs:
            run_id = d["id"]
            msg = "The server restarted while this research was running."
            self.add_event(run_id, "failed", {"error": msg})
            self.update(run_id, status="failed", error=msg)
        return len(docs)

    def expire_stale(self, user_id: int, seconds: int) -> None:
        """Fail this user's runs that outlived the serverless time limit."""
        cutoff = (_now_dt() - timedelta(seconds=seconds)).isoformat()
        docs = list(self.runs.find(
            {"user_id": user_id, "status": {"$nin": list(TERMINAL)}, "created_at": {"$lt": cutoff}},
            {"id": 1},
        ))
        for d in docs:
            msg = "The research hit the server time limit. Please try again."
            self.add_event(d["id"], "failed", {"error": msg})
            self.update(d["id"], status="failed", error=msg)

    # ---- events --------------------------------------------------------------------
    def add_event(self, run_id: str, type_: str, data: dict) -> int:
        seq = self._next_id(f"run_seq:{run_id}")
        self.run_events.insert_one({
            "run_id": run_id,
            "seq": seq,
            "type": type_,
            "data": data,
            "ts": _now(),
        })
        return seq

    def events_after(self, run_id: str, after: int = 0, limit: int = 500) -> list[dict]:
        cursor = (
            self.run_events.find(
                {"run_id": run_id, "seq": {"$gt": after}},
                {"_id": 0, "seq": 1, "type": 1, "data": 1},
            )
            .sort("seq", ASCENDING)
            .limit(limit)
        )
        return list(cursor)

    # ---- watchlist -------------------------------------------------------------------
    def wl_list(self, user_id: int) -> list[dict]:
        cursor = self.watchlist.find(
            {"user_id": user_id},
            {"_id": 0, "symbol": 1, "name": 1},
        ).sort("added_at", ASCENDING)
        return list(cursor)

    def wl_add(self, user_id: int, symbol: str, name: str) -> None:
        self.watchlist.update_one(
            {"user_id": user_id, "symbol": symbol},
            {"$setOnInsert": {"user_id": user_id, "symbol": symbol, "name": name, "added_at": _now()}},
            upsert=True,
        )

    def wl_remove(self, user_id: int, symbol: str) -> None:
        self.watchlist.delete_one({"user_id": user_id, "symbol": symbol})

    # ---- preferences (synced with the browser's local storage) -----------------------------
    def prefs_all(self, user_id: int) -> dict:
        cursor = self.user_prefs.find({"user_id": user_id}, {"_id": 0, "key": 1, "value": 1, "at": 1})
        return {doc["key"]: {"value": doc["value"], "at": doc["at"]} for doc in cursor}

    def pref_set(self, user_id: int, key: str, value: Any, at: int) -> dict:
        """Last write wins: an older `at` than what is stored is ignored and the stored value returned."""
        with self._lock:
            existing = self.user_prefs.find_one({"user_id": user_id, "key": key}, {"value": 1, "at": 1})
            if existing and existing["at"] >= at:
                return {"value": existing["value"], "at": existing["at"]}
            self.user_prefs.update_one(
                {"user_id": user_id, "key": key},
                {"$set": {"user_id": user_id, "key": key, "value": value, "at": at}},
                upsert=True,
            )
        return {"value": value, "at": at}

    # ---- saved comparisons --------------------------------------------------------------------
    def cmp_list(self, user_id: int) -> list[dict]:
        cursor = self.saved_comparisons.find(
            {"user_id": user_id},
            {"_id": 0, "id": 1, "name": 1, "symbols": 1, "range": 1, "created_at": 1},
        ).sort("id", DESCENDING)
        return list(cursor)

    def cmp_add(self, user_id: int, name: str, symbols: list[str], rng: str) -> int:
        cmp_id = self._next_id("saved_comparisons")
        self.saved_comparisons.insert_one({
            "id": cmp_id,
            "user_id": user_id,
            "name": name,
            "symbols": symbols,
            "range": rng,
            "created_at": _now(),
        })
        return cmp_id

    def cmp_delete(self, user_id: int, cmp_id: int) -> bool:
        res = self.saved_comparisons.delete_one({"id": cmp_id, "user_id": user_id})
        return res.deleted_count > 0

    # ---- profile ------------------------------------------------------------------------------------
    def profile_stats(self, user_id: int) -> dict:
        total = self.runs.count_documents({"user_id": user_id})
        done = self.runs.count_documents({
            "user_id": user_id,
            "status": {"$in": ["completed", "completed_with_gaps"]},
        })
        wl = self.watchlist.count_documents({"user_id": user_id})
        cmp_ = self.saved_comparisons.count_documents({"user_id": user_id})
        return {"research_total": total, "research_completed": done, "watchlist": wl, "comparisons": cmp_}
