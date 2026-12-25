"""Send transactional emails (such as 6-digit OTP codes) via the EmailJS REST API."""

from __future__ import annotations

import httpx


class EmailError(Exception):
    pass


class EmailJSMailer:
    URL = "https://api.emailjs.com/api/v1.0/email/send"

    def __init__(
        self,
        service_id: str,
        template_id: str,
        public_key: str,
        private_key: str = "",
        timeout: float = 15.0,
    ):
        self.service_id = service_id
        self.template_id = template_id
        self.public_key = public_key
        self.private_key = private_key
        self.timeout = timeout

    @property
    def configured(self) -> bool:
        return bool(self.service_id and self.template_id and self.public_key)

    def send_otp(self, to_email: str, code: str, name: str = "", expires_minutes: int = 10) -> None:
        if not self.configured:
            raise EmailError("EmailJS is not configured. Set EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, and EMAILJS_PUBLIC_KEY in .env.")

        payload: dict = {
            "service_id": self.service_id,
            "template_id": self.template_id,
            "user_id": self.public_key,
            "template_params": {
                # Common parameter names used by both EmailJS's built-in OTP template and custom templates
                "email": to_email,
                "to_email": to_email,
                "to_name": name or "there",
                "passcode": code,
                "otp": code,
                "time": f"{expires_minutes} minutes",
                "expires_minutes": str(expires_minutes),
            },
        }
        if self.private_key:
            payload["accessToken"] = self.private_key

        try:
            resp = httpx.post(self.URL, json=payload, timeout=self.timeout)
        except httpx.HTTPError as exc:
            raise EmailError(f"Could not reach EmailJS: {exc}") from exc

        if resp.status_code >= 400:
            detail = resp.text.strip()[:200]
            raise EmailError(f"EmailJS rejected the request ({resp.status_code}): {detail}")
