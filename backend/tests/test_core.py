from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest
from app.ingest import parse_otlp
from app.redact import redact_text
from app.worker import to_row


def test_redact_email_and_phone():
    out = redact_text('mail a.b@example.com or call +91 98765 43210')
    assert '@' not in out
    assert '98765' not in out


def test_parse_otlp():
    req = ExportTraceServiceRequest()

    span = req.resource_spans.add().scope_spans.add().spans.add()
    span.trace_id = bytes.fromhex('0123456789abcdef0123456789abcdef')
    span.span_id = bytes.fromhex('0123456789abcdef')
    span.name = 'chat demo'
    span.start_time_unix_nano = 1_000_000_000
    span.end_time_unix_nano = 1_500_000_000

    kv = span.attributes.add()
    kv.key = 'gen_ai.request.model'
    kv.value.string_value = 'demo'

    spans = parse_otlp(req.SerializeToString())

    assert spans[0]['name'] == 'chat demo'
    assert spans[0]['duration_ms'] == 500.0
    assert spans[0]['attributes']['gen_ai.request.model'] == 'demo'

def test_parse_otlp_redacts_sensitive_data():
    req = ExportTraceServiceRequest()

    span = req.resource_spans.add().scope_spans.add().spans.add()
    span.trace_id = bytes.fromhex("0123456789abcdef0123456789abcdef")
    span.span_id = bytes.fromhex("0123456789abcdef")
    span.name = "chat a.b@example.com"
    span.start_time_unix_nano = 1_000_000_000
    span.end_time_unix_nano = 2_000_000_000

    kv = span.attributes.add()
    kv.key = "user.email"
    kv.value.string_value = "a.b@example.com"

    spans = parse_otlp(req.SerializeToString())

    assert spans[0]["name"] == "chat [EMAIL]"
    assert spans[0]["attributes"]["user.email"] == "[EMAIL]"


def test_parse_otlp_clamps_negative_duration():
    req = ExportTraceServiceRequest()
    span = req.resource_spans.add().scope_spans.add().spans.add()
    span.trace_id = bytes.fromhex("0123456789abcdef0123456789abcdef")
    span.span_id = bytes.fromhex("0123456789abcdef")
    span.name = "clock-skew"
    span.start_time_unix_nano = 2_000_000_000
    span.end_time_unix_nano = 1_000_000_000

    spans = parse_otlp(req.SerializeToString())
    assert spans[0]["duration_ms"] == 0.0


def test_to_row_truncates_long_fields():
    row = to_row(
        1,
        {
            "trace_id": "0" * 32,
            "span_id": "1" * 16,
            "parent_id": None,
            "name": "n" * 400,
            "start_ns": 1_000_000_000,
            "duration_ms": -5.0,
            "status": "ok",
            "attributes": {
                "gen_ai.operation.name": "k" * 80,
                "gen_ai.request.model": "m" * 150,
            },
        },
    )
    assert len(row["name"]) == 300
    assert len(row["kind"]) == 40
    assert len(row["model"]) == 100
    assert row["duration_ms"] == 0.0

def _error_span_request(message="", with_event=True):
    req = ExportTraceServiceRequest()
    span = req.resource_spans.add().scope_spans.add().spans.add()
    span.trace_id = bytes.fromhex("0123456789abcdef0123456789abcdef")
    span.span_id = bytes.fromhex("0123456789abcdef")
    span.name = "chat demo"
    span.start_time_unix_nano = 1_000_000_000
    span.end_time_unix_nano = 2_000_000_000
    span.status.code = 2
    span.status.message = message

    if with_event:
        event = span.events.add()
        event.name = "exception"
        for key, value in (
            ("exception.type", "TimeoutError"),
            ("exception.message", "model timed out for a.b@example.com"),
        ):
            kv = event.attributes.add()
            kv.key = key
            kv.value.string_value = value

    return req.SerializeToString()


def test_parse_otlp_keeps_error_details_and_redacts_them():
    attrs = parse_otlp(_error_span_request())[0]["attributes"]

    assert attrs["error.type"] == "TimeoutError"
    assert attrs["error.message"] == "model timed out for [EMAIL]"


def test_parse_otlp_prefers_status_message():
    attrs = parse_otlp(_error_span_request("upstream 503"))[0]["attributes"]
    assert attrs["error.message"] == "upstream 503"


def test_parse_otlp_ok_span_has_no_error_details():
    req = ExportTraceServiceRequest()
    span = req.resource_spans.add().scope_spans.add().spans.add()
    span.trace_id = bytes.fromhex("0123456789abcdef0123456789abcdef")
    span.span_id = bytes.fromhex("0123456789abcdef")
    span.name = "ok"

    attrs = parse_otlp(req.SerializeToString())[0]["attributes"]
    assert "error.message" not in attrs and "error.type" not in attrs
