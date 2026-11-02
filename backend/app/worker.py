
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

    return {
        "project_id": project_id,
        "trace_id": s["trace_id"],
        "span_id": s["span_id"],
        "parent_id": s["parent_id"],
        "name": s["name"][:300],
        "kind": str(a.get("gen_ai.operation.name") or ""),
        "start_time": dt.datetime.fromtimestamp(
            s["start_ns"] / 1e9,
            tz=dt.timezone.utc,
        ),
        "duration_ms": s["duration_ms"],
        "status": s["status"],
        "model": model,
        "input_tokens": in_t,
        "output_tokens": out_t,
        "cost_usd": compute_cost(model, in_t, out_t),
        "attributes": a,
    }


def handle(fields):
    project_id = int(fields[b"project_id"])
    spans = json.loads(fields[b"spans"])

    rows = [to_row(project_id, s) for s in spans]

    with SessionLocal() as db:
        stmt = insert(Span).values(rows).on_conflict_do_nothing(
            constraint="uq_trace_span"
        )
        db.execute(stmt)
        db.commit()


def main():
    r = redis.Redis.from_url(
        settings.redis_url,
        socket_timeout=10,
        socket_connect_timeout=5,
    )

    ensure_group(r)
    print("worker started")

    while True:
        resp = r.xreadgroup(
            GROUP,
            CONSUMER,
            {STREAM: ">"},
            count=10,
            block=5000,
        )

        for _stream, messages in resp:
            for msg_id, fields in messages:
                try:
                    handle(fields)
                    r.xack(STREAM, GROUP, msg_id)
                except Exception as e:
                    print("failed", msg_id, e)


if __name__ == "__main__":
    main()
