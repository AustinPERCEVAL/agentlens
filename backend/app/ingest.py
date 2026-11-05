
import gzip
from app.redact import redact_value
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
)


def _any_value(v):
    kind = v.WhichOneof("value")

    if kind is None:
        return None

    if kind in ("string_value", "int_value", "double_value", "bool_value"):
        return getattr(v, kind)

    return str(getattr(v, kind))


def parse_otlp(body: bytes, encoding: str = "") -> list[dict]:
    if encoding == "gzip":
        body = gzip.decompress(body)

    req = ExportTraceServiceRequest()
    req.ParseFromString(body)

    spans = []

    for rs in req.resource_spans:
        for ss in rs.scope_spans:
            for s in ss.spans:
                attrs = redact_value({
                    kv.key: _any_value(kv.value)
                    for kv in s.attributes
                })

                spans.append(
                    {
                        "trace_id": s.trace_id.hex(),
                        "span_id": s.span_id.hex(),
                        "parent_id": s.parent_span_id.hex() or None,
                        "name": redact_value(s.name),
                        "start_ns": s.start_time_unix_nano,
                        "duration_ms": (
                            s.end_time_unix_nano - s.start_time_unix_nano
                        ) / 1e6,
                        "status": "error" if s.status.code == 2 else "ok",
                        "attributes": attrs,
                    }
                )

    return spans
