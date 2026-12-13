
import zlib

from app.redact import redact_value
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
)

MAX_DECOMPRESSED_BYTES = 8 * 1024 * 1024
MAX_SPANS_PER_REQUEST = 500


class PayloadTooLarge(Exception):
    """Raised when an OTLP payload exceeds configured size limits."""


def _any_value(v):
    kind = v.WhichOneof("value")

    if kind is None:
        return None

    if kind in ("string_value", "int_value", "double_value", "bool_value"):
        return getattr(v, kind)

    return str(getattr(v, kind))


def _decompress_gzip(body: bytes) -> bytes:
    decompressor = zlib.decompressobj(16 + zlib.MAX_WBITS)

    try:
        decompressed = decompressor.decompress(
            body,
            MAX_DECOMPRESSED_BYTES + 1,
        )

        if len(decompressed) > MAX_DECOMPRESSED_BYTES:
            raise PayloadTooLarge("decompressed payload exceeds limit")

        if decompressor.unconsumed_tail:
            raise PayloadTooLarge("decompressed payload exceeds limit")

        decompressed += decompressor.flush(
            MAX_DECOMPRESSED_BYTES + 1 - len(decompressed)
        )

    except zlib.error as exc:
        raise ValueError("invalid gzip payload") from exc

    if len(decompressed) > MAX_DECOMPRESSED_BYTES:
        raise PayloadTooLarge("decompressed payload exceeds limit")

    if not decompressor.eof:
        raise ValueError("incomplete gzip payload")

    return decompressed


MAX_ERROR_TEXT = 500


def _error_details(span) -> dict:
    """Why a span failed: the status message and the recorded exception.

    OpenTelemetry keeps these outside span attributes (in the status and in
    an "exception" event), so copy them in where the dashboard can show them.
    Values are redacted along with the other attributes.
    """
    if span.status.code != 2:
        return {}

    details = {}

    if span.status.message:
        details["error.message"] = span.status.message[:MAX_ERROR_TEXT]

    for event in span.events:
        if event.name != "exception":
            continue

        for kv in event.attributes:
            if kv.key == "exception.type":
                details["error.type"] = str(_any_value(kv.value))[:200]
            elif kv.key == "exception.message" and "error.message" not in details:
                details["error.message"] = str(_any_value(kv.value))[:MAX_ERROR_TEXT]
        break

    return details


def parse_otlp(body: bytes, encoding: str = "") -> list[dict]:
    encoding = encoding.strip().lower()

    if encoding == "gzip":
        body = _decompress_gzip(body)
    elif encoding not in ("", "identity"):
        raise ValueError("unsupported content encoding")

    if len(body) > MAX_DECOMPRESSED_BYTES:
        raise PayloadTooLarge("payload exceeds decompressed size limit")

    req = ExportTraceServiceRequest()

    try:
        req.ParseFromString(body)
    except Exception as exc:
        raise ValueError("invalid OTLP protobuf payload") from exc

    spans = []

    for rs in req.resource_spans:
        for ss in rs.scope_spans:
            for s in ss.spans:
                if len(spans) >= MAX_SPANS_PER_REQUEST:
                    raise PayloadTooLarge("too many spans in request")

                attrs = {
                    kv.key: _any_value(kv.value)
                    for kv in s.attributes
                }
                attrs.update(_error_details(s))
                attrs = redact_value(attrs)

                spans.append(
                    {
                        "trace_id": s.trace_id.hex(),
                        "span_id": s.span_id.hex(),
                        "parent_id": s.parent_span_id.hex() or None,
                        "name": redact_value(s.name),
                        "start_ns": s.start_time_unix_nano,
                        "duration_ms": max(
                            0.0,
                            (s.end_time_unix_nano - s.start_time_unix_nano) / 1e6,
                        ),
                        "status": "error" if s.status.code == 2 else "ok",
                        "attributes": attrs,
                    }
                )

    return spans
