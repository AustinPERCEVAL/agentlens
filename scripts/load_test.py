import os
import secrets
import time
from concurrent.futures import ThreadPoolExecutor

import httpx
from dotenv import load_dotenv
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest

load_dotenv()
URL = os.environ.get('AGENTLENS_ENDPOINT', 'http://localhost:8000/v1/traces')
HEADERS = {
    'Authorization': 'Bearer ' + os.environ['AGENTLENS_API_KEY'],
    'Content-Type': 'application/x-protobuf',
}
SPANS_PER_REQUEST = 10


def make_payload():
    req = ExportTraceServiceRequest()
    spans = req.resource_spans.add().scope_spans.add().spans
    trace_id = secrets.token_bytes(16)
    now = time.time_ns()
    for _ in range(SPANS_PER_REQUEST):
        s = spans.add()
        s.trace_id = trace_id
        s.span_id = secrets.token_bytes(8)
        s.name = 'load test span'
        s.start_time_unix_nano = now
        s.end_time_unix_nano = now + 5_000_000
    return req.SerializeToString()


def send(_):
    body = make_payload()
    t = time.perf_counter()
    r = httpx.post(URL, content=body, headers=HEADERS, timeout=30)
    return time.perf_counter() - t, r.status_code


if __name__ == '__main__':
    total, workers = 500, 8
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=workers) as ex:
        results = list(ex.map(send, range(total)))
    elapsed = time.perf_counter() - start
    lat = sorted(x[0] * 1000 for x in results)
    ok = sum(1 for x in results if x[1] == 200)
    p95 = lat[int(0.95 * (len(lat) - 1))]
    print(f'{ok}/{total} ok, {total * SPANS_PER_REQUEST / elapsed:.0f} spans/s accepted by the API, p95 {p95:.0f} ms')
