import datetime as dt
import json

import redis
from sqlalchemy.dialects.postgresql import insert

from app.config import settings
from app.cost import compute_cost
from app.db import SessionLocal
from app.models import Span
from app.redact import redact_value


STREAM, GROUP, CONSUMER = "spans", "workers", "worker-1"
DLQ = "spans:dead"

CLAIM_IDLE_MS = 60_000
MAX_DELIVERIES = 5
BATCH_SIZE = 10


def ensure_group(r):
    try:
        r.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
    except redis.ResponseError as e:
        if "BUSYGROUP" not in str(e):
            raise


def to_row(project_id, s):
    a = redact_value(s["attributes"])

    in_t = int(a.get("gen_ai.usage.input_tokens") or 0)
    out_t = int(a.get("gen_ai.usage.output_tokens") or 0)
    model = a.get("gen_ai.request.model")
    model_str = str(model)[:100] if model is not None else None

    return {
        "project_id": project_id,
        "trace_id": s["trace_id"],
        "span_id": s["span_id"],
        "parent_id": s["parent_id"],
        "name": s["name"][:300],
        "kind": str(a.get("gen_ai.operation.name") or "")[:40],
        "start_time": dt.datetime.fromtimestamp(
            s["start_ns"] / 1e9,
            tz=dt.timezone.utc,
        ),
        "duration_ms": max(0.0, float(s["duration_ms"])),
        "status": s["status"],
        "model": model_str,
        "input_tokens": in_t,
        "output_tokens": out_t,
        "cost_usd": compute_cost(model_str, in_t, out_t),
        "attributes": a,
    }


def handle(fields):
    project_id = int(fields[b"project_id"])
    spans = json.loads(fields[b"spans"])

    rows = [to_row(project_id, s) for s in spans]

    if not rows:
        return

    with SessionLocal() as db:
        stmt = insert(Span).values(rows).on_conflict_do_nothing(
            constraint="uq_project_trace_span"
        )
        db.execute(stmt)
        db.commit()


def delivery_count(r, msg_id):
    pending = r.xpending_range(
        STREAM,
        GROUP,
        min=msg_id,
        max=msg_id,
        count=1,
    )

    if not pending:
        return 1

    return pending[0]["times_delivered"]


def ack_and_delete(r, msg_id):
    """Mark a message handled, then remove it so the stream cannot grow forever."""
    pipe = r.pipeline(transaction=True)
    pipe.xack(STREAM, GROUP, msg_id)
    pipe.xdel(STREAM, msg_id)
    pipe.execute()


def dead_letter(r, msg_id, fields, attempts, error):
    dead_fields = dict(fields)
    dead_fields[b"_source_id"] = msg_id
    dead_fields[b"_failure"] = str(error).encode("utf-8")[:1000]
    dead_fields[b"_deliveries"] = str(attempts).encode("utf-8")

    # Add to DLQ, acknowledge and remove the original atomically.
    pipe = r.pipeline(transaction=True)
    pipe.xadd(DLQ, dead_fields)
    pipe.xack(STREAM, GROUP, msg_id)
    pipe.xdel(STREAM, msg_id)
    pipe.execute()

    print(
        f"dead-lettered {msg_id} after {attempts} deliveries: {error}",
        flush=True,
    )


def process_message(r, msg_id, fields):
    try:
        handle(fields)
        ack_and_delete(r, msg_id)
    except Exception as e:
        attempts = delivery_count(r, msg_id)

        if attempts >= MAX_DELIVERIES:
            dead_letter(r, msg_id, fields, attempts, e)
        else:
            print(
                f"failed {msg_id}, delivery {attempts}/{MAX_DELIVERIES}: {e}",
                flush=True,
            )


def reclaim_pending(r):
    result = r.xautoclaim(
        STREAM,
        GROUP,
        CONSUMER,
        min_idle_time=CLAIM_IDLE_MS,
        start_id="0-0",
        count=BATCH_SIZE,
    )

    _next_id, messages, _deleted_ids = result
    return messages


def main():
    r = redis.Redis.from_url(
        settings.redis_url,
        socket_timeout=10,
        socket_connect_timeout=5,
    )

    ensure_group(r)
    print("worker started", flush=True)

    while True:
        # Recover messages left pending by a previous failed attempt.
        try:
            pending_messages = reclaim_pending(r)

            for msg_id, fields in pending_messages:
                process_message(r, msg_id, fields)

        except Exception as e:
            print(f"pending recovery failed: {e}", flush=True)

        # Read fresh messages.
        try:
            resp = r.xreadgroup(
                GROUP,
                CONSUMER,
                {STREAM: ">"},
                count=BATCH_SIZE,
                block=5000,
            )

            for _stream, messages in resp:
                for msg_id, fields in messages:
                    process_message(r, msg_id, fields)

        except Exception as e:
            print(f"stream read failed: {e}", flush=True)


if __name__ == "__main__":
    main()