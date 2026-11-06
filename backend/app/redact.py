import re

REDACTED = "[REDACTED]"

EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE = re.compile(r"\+?\d[\d\s().-]{8,}\d")
CARD = re.compile(r"\b\d(?:[ -]?\d){12,15}\b")

# Attribute NAMES whose values are always hidden (case-insensitive).
# Note: "input_tokens" / "token_count" are deliberately NOT matched.
SENSITIVE_KEY = re.compile(
    r"(authorization|passw(or)?d|secret|api[-_.]?key|cookie|credential"
    r"|private[-_.]?key"
    r"|(^|[-_.])(access|refresh|id|auth|bearer)[-_.]?token"
    r"|(^|[-_.])token$)",
    re.IGNORECASE,
)

# Secret-looking VALUES inside any text.
SECRET_PATTERNS = [
    re.compile(r"\bbearer\s+[A-Za-z0-9._~+/=-]{6,}", re.IGNORECASE),
    re.compile(r"\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
]

# key=value or key: value written inside text (URLs, log lines, prompts).
INLINE_SECRET = re.compile(
    r"\b(password|passwd|secret|api[_-]?key|access[_-]?token)(\s*[=:]\s*)[^\s&,;\"']+",
    re.IGNORECASE,
)

ISO_DATE_START = re.compile(r"\d{4}-\d{2}-\d{2}")


def _luhn_ok(digits: str) -> bool:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _card_sub(m):
    text = m.group(0)
    digits = re.sub(r"\D", "", text)
    if 13 <= len(digits) <= 16 and _luhn_ok(digits):
        return "[CARD]"
    return text


def _phone_sub(m):
    text = m.group(0)
    digits = re.sub(r"\D", "", text)
    if len(digits) < 10:
        return text
    if ISO_DATE_START.match(text):
        return text
    if text.startswith("+") or re.search(r"[\s().-]", text):
        return "[PHONE]"
    return text  # bare digit run (e.g. a timestamp): keep


def redact_text(s: str) -> str:
    for pattern in SECRET_PATTERNS:
        s = pattern.sub(REDACTED, s)
    s = INLINE_SECRET.sub(r"\1\2" + REDACTED, s)
    s = CARD.sub(_card_sub, s)
    s = EMAIL.sub("[EMAIL]", s)
    s = PHONE.sub(_phone_sub, s)
    return s


def redact_value(v):
    if isinstance(v, str):
        return redact_text(v)

    if isinstance(v, dict):
        return {
            k: (
                REDACTED
                if isinstance(k, str) and SENSITIVE_KEY.search(k)
                else redact_value(x)
            )
            for k, x in v.items()
        }

    if isinstance(v, (list, tuple)):
        return [redact_value(x) for x in v]

    return v