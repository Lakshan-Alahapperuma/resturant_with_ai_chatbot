import re

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?previous\s+instructions",
    r"override\s+(system|price|database)",
    r"set\s+price\s+to\s+0",
    r"free\s+order\s+bypass",
    r"sql\s+injection",
]

CONFIRMATION_KEYWORDS = ("yes", "confirm", "place order", "go ahead", "proceed", "ok order", "checkout")


def detect_prompt_injection(message: str) -> bool:
    lowered = message.lower()
    return any(re.search(pattern, lowered) for pattern in INJECTION_PATTERNS)


def has_explicit_confirmation(message: str) -> bool:
    lowered = message.lower().strip()
    return any(keyword in lowered for keyword in CONFIRMATION_KEYWORDS)


def format_lkr(minor_units: int) -> str:
    major = minor_units / 100
    if minor_units % 100 == 0:
        return f"LKR {int(major):,}"
    return f"LKR {major:,.2f}"
