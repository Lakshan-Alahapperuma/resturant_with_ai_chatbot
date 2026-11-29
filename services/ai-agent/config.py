import os
from dataclasses import dataclass
from pathlib import Path


def load_env_files() -> None:
    """Load root .env and local service .env without overriding already-set non-empty env vars."""
    ai_dir = Path(__file__).resolve().parent
    candidates = [ai_dir.parent.parent / ".env", ai_dir / ".env"]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                val = val[1:-1]
            if key and not os.environ.get(key, "").strip():
                os.environ[key] = val


def _env_or(key: str, default: str) -> str:
    return os.getenv(key, "").strip() or default


@dataclass(frozen=True)
class LlmConfig:
    configured: bool
    provider: str
    api_key: str
    base_url: str
    model: str


def resolve_llm_config() -> LlmConfig:
    """Resolve OpenAI, Google Gemini (OpenAI-compatible), or custom OpenAI-compatible credentials."""
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    custom_key = os.getenv("LLM_API_KEY", "").strip()

    if openai_key:
        base_url = _env_or("OPENAI_BASE_URL", _env_or("LLM_BASE_URL", "https://api.openai.com/v1")).rstrip("/")
        model = _env_or("OPENAI_MODEL", _env_or("LLM_MODEL", "gpt-4o-mini"))
        return LlmConfig(configured=True, provider="openai", api_key=openai_key, base_url=base_url, model=model)

    if gemini_key:
        base_url = _env_or(
            "LLM_BASE_URL",
            "https://generativelanguage.googleapis.com/v1beta/openai",
        ).rstrip("/")
        model = _env_or("GEMINI_MODEL", _env_or("LLM_MODEL", "gemini-flash-lite-latest"))
        return LlmConfig(configured=True, provider="gemini", api_key=gemini_key, base_url=base_url, model=model)

    if custom_key:
        base_url = _env_or("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        model = _env_or("LLM_MODEL", "gpt-4o-mini")
        return LlmConfig(configured=True, provider="openai-compatible", api_key=custom_key, base_url=base_url, model=model)

    return LlmConfig(configured=False, provider="offline-fallback", api_key="", base_url="", model="deterministic")
