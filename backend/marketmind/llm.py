import json
import re
import time

import httpx


class LLMError(Exception):
    pass


def parse_json(text: str) -> dict:
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        raise LLMError("model returned no JSON")
    try:
        return json.loads(match.group(0))
    except json.JSONDecodeError as exc:
        raise LLMError(f"invalid JSON from model: {exc}") from exc


class GroqLLM:
    URL = "https://api.groq.com/openai/v1/chat/completions"

    def __init__(self, api_key: str, model: str, reasoning_effort: str = "low",
                 timeout: float = 120, max_retries: int = 4):
        if not api_key:
            raise LLMError("GROQ_API_KEY is not set")
        self.api_key = api_key
        self.model = model
        self.effort = reasoning_effort
        self.timeout = timeout
        self.max_retries = max_retries

    def complete(self, system: str, user: str, max_tokens: int = 1500) -> str:
        body = {
            "model": self.model,
            "messages": [{"role": "system", "content": system},
                         {"role": "user", "content": user}],
            "max_tokens": max_tokens,
            "temperature": 0.2,
        }
        if self.model.startswith("openai/gpt-oss") and self.effort:
            body["reasoning_effort"] = self.effort
        headers = {"Authorization": f"Bearer {self.api_key}"}
        last = ""
        for attempt in range(self.max_retries + 1):
            resp = httpx.post(self.URL, json=body, headers=headers, timeout=self.timeout)
            if resp.status_code == 429 or resp.status_code >= 500:
                last = f"{resp.status_code}: {resp.text[:200]}"
                wait = float(resp.headers.get("retry-after", 2 ** attempt * 2))
                time.sleep(min(wait, 60))
                continue
            if resp.status_code >= 400:
                raise LLMError(f"Groq error {resp.status_code}: {resp.text[:300]}")
            return resp.json()["choices"][0]["message"].get("content") or ""
        raise LLMError(f"Groq kept failing: {last}")

    def stream(self, system: str, user: str, max_tokens: int = 1800):
        """Yield text deltas. Retries only before the first byte of the answer arrives."""
        body = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": max_tokens, "temperature": 0.2, "stream": True,
        }
        if self.model.startswith("openai/gpt-oss") and self.effort:
            body["reasoning_effort"] = self.effort
        headers = {"Authorization": f"Bearer {self.api_key}"}
        last = ""
        for attempt in range(self.max_retries + 1):
            with httpx.stream("POST", self.URL, json=body, headers=headers, timeout=self.timeout) as resp:
                if resp.status_code == 429 or resp.status_code >= 500:
                    resp.read()
                    last = f"{resp.status_code}: {resp.text[:200]}"
                    wait = float(resp.headers.get("retry-after", 2 ** attempt * 2))
                else:
                    if resp.status_code >= 400:
                        resp.read()
                        raise LLMError(f"Groq error {resp.status_code}: {resp.text[:300]}")
                    for line in resp.iter_lines():
                        if not line.startswith("data:"):
                            continue
                        payload = line[5:].strip()
                        if payload == "[DONE]":
                            return
                        try:
                            delta = json.loads(payload)["choices"][0].get("delta", {}).get("content")
                        except (json.JSONDecodeError, KeyError, IndexError):
                            continue
                        if delta:
                            yield delta
                    return
            time.sleep(min(wait, 60))
        raise LLMError(f"Groq kept failing: {last}")

    def complete_json(self, system: str, user: str, max_tokens: int = 1500) -> dict:
        text = self.complete(system, user, max_tokens)
        try:
            return parse_json(text)
        except LLMError:
            text = self.complete(system + "\nReturn ONLY one valid JSON object.", user, max_tokens)
            return parse_json(text)
