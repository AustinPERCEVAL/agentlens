
import re


EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE = re.compile(r"\+?\d[\d\s().-]{8,}\d")
CARD = re.compile(r"\b(?:\d[ -]?){13,16}\b")


def redact_text(s: str) -> str:
    s = CARD.sub("[CARD]", s)
    s = EMAIL.sub("[EMAIL]", s)
    s = PHONE.sub("[PHONE]", s)
    return s


def redact_value(v):
    if isinstance(v, str):
        return redact_text(v)

    if isinstance(v, dict):
        return {k: redact_value(x) for k, x in v.items()}

    if isinstance(v, list):
        return [redact_value(x) for x in v]

    return v
