import argparse
import json
import os
import secrets
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import httpx
from dotenv import load_dotenv
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest

load_dotenv()

SPANS_PER_REQUEST = 10


def make_payload():
    req = ExportTraceServiceRequest()
    spans = req.resource_spans.add().scope_spans.add().spans
    trace_id = secrets.token_bytes(16)
    now = time.time_ns()

    for _ in range(SPANS_PER_REQUEST):
        span = spans.add()
        span.trace_id = trace_id
        span.span_id = secrets.token_bytes(8)
        span.name = "load test span"
        span.start_time_unix_nano = now
        span.end_time_unix_nano = now + 5_000_000

    return req.SerializeToString()


def send(url, headers, timeout):
    body = make_payload()
    start = time.perf_counter()

    try:
        response = httpx.post(
            url,
            content=body,
            headers=headers,
            timeout=timeout,
        )
        latency_ms = (time.perf_counter() - start) * 1000

        return {
            "latency_ms": latency_ms,
            "status_code": response.status_code,
            "error": None,
        }
    except Exception as exc:
        latency_ms = (time.perf_counter() - start) * 1000

        return {
            "latency_ms": latency_ms,
            "status_code": None,
            "error": str(exc),
        }


def percentile(values, p):
    if not values:
        return None

    values = sorted(values)
    index = round((p / 100) * (len(values) - 1))
    return round(values[index], 2)


def main():
    parser = argparse.ArgumentParser(description="AgentLens API load test")
    parser.add_argument(
        "--requests",
        type=int,
        default=500,
        help="Number of HTTP requests (default: 500)",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=8,
        help="Concurrent workers (default: 8)",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=30,
        help="Request timeout in seconds (default: 30)",
    )
    parser.add_argument(
        "--output",
        default="results/load_test_latest.json",
        help="JSON report output path",
    )
    args = parser.parse_args()

    if args.requests < 1 or args.workers < 1 or args.timeout <= 0:
        parser.error("requests, workers, and timeout must be positive")

    url = os.environ.get(
        "AGENTLENS_ENDPOINT",
        "http://localhost:8000/v1/traces",
    )
    api_key = os.environ.get("AGENTLENS_API_KEY")

    if not api_key:
        parser.error("AGENTLENS_API_KEY is missing from your environment/.env")

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/x-protobuf",
    }

    print(f"Endpoint: {url}")
    print(f"Requests: {args.requests}")
    print(f"Workers: {args.workers}")
    print(f"Timeout: {args.timeout}s")
    print("Running load test...")

    start = time.perf_counter()

    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        results = list(
            executor.map(
                lambda _: send(url, headers, args.timeout),
                range(args.requests),
            )
        )

    elapsed = time.perf_counter() - start

    latencies = [result["latency_ms"] for result in results]
    successful = sum(
        1 for result in results
        if result["status_code"] is not None
        and 200 <= result["status_code"] < 300
    )
    failed_http = sum(
        1 for result in results
        if result["status_code"] is not None
        and not 200 <= result["status_code"] < 300
    )
    network_errors = sum(
        1 for result in results
        if result["error"] is not None
    )

    status_counts = Counter(
        str(result["status_code"])
        for result in results
        if result["status_code"] is not None
    )

    report = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "endpoint": url,
        "requests": args.requests,
        "workers": args.workers,
        "timeout_seconds": args.timeout,
        "spans_per_request": SPANS_PER_REQUEST,
        "total_spans": args.requests * SPANS_PER_REQUEST,
        "elapsed_seconds": round(elapsed, 2),
        "successful_requests": successful,
        "failed_http_requests": failed_http,
        "network_errors": network_errors,
        "status_codes": dict(status_counts),
        "requests_per_second": round(args.requests / elapsed, 2),
        "successful_requests_per_second": round(successful / elapsed, 2),
        "spans_per_second": round(
            successful * SPANS_PER_REQUEST / elapsed, 2
        ),
        "latency_ms": {
            "p50": percentile(latencies, 50),
            "p95": percentile(latencies, 95),
            "p99": percentile(latencies, 99),
            "max": round(max(latencies), 2) if latencies else None,
        },
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\n--- Load Test Results ---")
    print(f"Successful requests: {successful}/{args.requests}")
    print(f"HTTP failures: {failed_http}")
    print(f"Network errors: {network_errors}")
    print(f"Elapsed: {elapsed:.2f}s")
    print(f"Requests/sec: {report['requests_per_second']}")
    print(f"Successful requests/sec: {report['successful_requests_per_second']}")
    print(f"Spans/sec: {report['spans_per_second']}")
    print(f"P50 latency: {report['latency_ms']['p50']} ms")
    print(f"P95 latency: {report['latency_ms']['p95']} ms")
    print(f"P99 latency: {report['latency_ms']['p99']} ms")
    print(f"Max latency: {report['latency_ms']['max']} ms")
    print(f"JSON report saved: {output_path}")


if __name__ == "__main__":
    main()
