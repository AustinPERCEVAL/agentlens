import os
import sys
import time
import urllib.request
import urllib.error

from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
)

DUMMY = "DUMMY_SECRET_12345"
key = os.environ["AL_KEY"]
base = os.environ.get("AL_URL", "http://localhost:8000")

req = ExportTraceServiceRequest()
span = req.resource_spans.add().scope_spans.add().spans.add()
trace_id = os.urandom(16)
span.trace_id = trace_id
span.span_id = os.urandom(8)
span.name = f"redaction e2e Bearer {DUMMY}"
now = time.time_ns()
span.start_time_unix_nano = now
span.end_time_unix_nano = now + 500_000_000


def add(k, v):
    kv = span.attributes.add()
    kv.key = k
    if isinstance(v, int):
        kv.value.int_value = v
    else:
        kv.value.string_value = v


add("http.request.header.authorization", f"Bearer {DUMMY}")
add("db.password", DUMMY)
add("http.url", f"https://x.test/?api_key={DUMMY}&a=1")
add("demo.note", "VISIBLE_MARKER_OK")
add("gen_ai.usage.input_tokens", 10)

r = urllib.request.Request(
    base + "/v1/traces",
    data=req.SerializeToString(),
    headers={
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/x-protobuf",
    },
    method="POST",
)

try:
    with urllib.request.urlopen(r) as resp:
        print("HTTP status:", resp.status)
except urllib.error.HTTPError as e:
    print("HTTP error:", e.code)
    sys.exit(1)

print("sent trace", trace_id.hex())