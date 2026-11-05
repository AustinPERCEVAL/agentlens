from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest
from app.ingest import parse_otlp
from app.redact import redact_text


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