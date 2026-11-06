import pytest
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
)

from app.ingest import parse_otlp
from app.redact import redact_text, redact_value

DUMMY = "DUMMY_SECRET_12345"


@pytest.mark.parametrize(
    "key",
    [
        "authorization", "Authorization", "AUTHORIZATION",
        "http.request.header.authorization", "password", "DB_PASSWORD",
        "x-api-key", "api_key", "set-cookie", "client_secret",
        "access_token", "x-auth-token", "token",
    ],
)
def test_sensitive_keys_are_redacted(key):
    out = redact_value({key: DUMMY})
    assert out[key] == "[REDACTED]"
    assert DUMMY not in str(out)


@pytest.mark.parametrize(
    "key",
    [
        "gen_ai.usage.input_tokens", "gen_ai.usage.output_tokens",
        "gen_ai.request.model", "http.status_code", "token_count",
        "max_tokens", "valid_token_flag",
    ],
)
def test_safe_keys_are_kept(key):
    assert redact_value({key: 42}) == {key: 42}


def test_normal_text_is_kept():
    assert redact_value({"gen_ai.request.model": "gpt-4o"}) == {
        "gen_ai.request.model": "gpt-4o"
    }


def test_nested_dicts_and_lists():
    data = {
        "request": {
            "headers": {"Authorization": f"Bearer {DUMMY}"},
            "items": [
                {"password": DUMMY},
                {"note": f"sent Bearer {DUMMY} to server"},
            ],
        }
    }
    assert DUMMY not in str(redact_value(data))


def test_bearer_in_text():
    out = redact_text(f"Authorization: Bearer {DUMMY}")
    assert DUMMY not in out


def test_sk_key_in_text():
    out = redact_text("key is sk-abcdefghijklmnopqrstuvwx")
    assert "abcdefghijklmnop" not in out


def test_jwt_in_text():
    jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkdW1teSJ9.c2lnbmF0dXJl"
    assert jwt not in redact_text(f"token {jwt}")


def test_inline_key_value_in_url():
    out = redact_text(f"https://x.test/?api_key={DUMMY}&a=1")
    assert DUMMY not in out
    assert "a=1" in out


def test_card_number_redacted_only_when_valid():
    assert redact_text("pay 4111 1111 1111 1111 now") == "pay [CARD] now"
    assert redact_text("1730000000000") == "1730000000000"


def test_dates_and_timestamps_are_kept():
    assert redact_text("2024-01-15") == "2024-01-15"
    assert redact_text("ts=1730000000000") == "ts=1730000000000"


def test_phone_and_email_still_redacted():
    out = redact_text("call +91 98765 43210 or (555) 123-4567 or a.b@example.com")
    assert "98765" not in out
    assert "4567" not in out
    assert "@" not in out


def test_redaction_is_idempotent():
    data = {"password": DUMMY, "note": f"Bearer {DUMMY} a@b.com"}
    once = redact_value(data)
    assert redact_value(once) == once


def test_parse_otlp_never_returns_dummy_secret():
    req = ExportTraceServiceRequest()
    span = req.resource_spans.add().scope_spans.add().spans.add()
    span.trace_id = bytes.fromhex("0123456789abcdef0123456789abcdef")
    span.span_id = bytes.fromhex("0123456789abcdef")
    span.name = f"call Bearer {DUMMY}"
    span.start_time_unix_nano = 1_000_000_000
    span.end_time_unix_nano = 2_000_000_000

    kv = span.attributes.add()
    kv.key = "http.request.header.authorization"
    kv.value.string_value = f"Bearer {DUMMY}"

    kv = span.attributes.add()
    kv.key = "db.password"
    kv.value.string_value = DUMMY

    kv = span.attributes.add()
    kv.key = "gen_ai.usage.input_tokens"
    kv.value.int_value = 10

    spans = parse_otlp(req.SerializeToString())

    assert DUMMY not in str(spans)
    assert spans[0]["attributes"]["gen_ai.usage.input_tokens"] == 10