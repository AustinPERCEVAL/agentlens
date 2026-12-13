
import datetime as dt
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, text

from app.auth import get_project_id
from app.db import SessionLocal
from app.models import Project, Span

router = APIRouter(prefix="/api")

SPAN_FIELDS = (
    "span_id",
    "parent_id",
    "name",
    "kind",
    "start_time",
    "duration_ms",
    "status",
    "model",
    "input_tokens",
    "output_tokens",
    "cost_usd",
    "attributes",
)


@router.get("/traces")
def list_traces(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    only_errors: bool = False,
    q: str = Query(default="", max_length=200),
    project_id: int = Depends(get_project_id),
):
    """Recent traces, newest first.

    `q` matches the root span name, any span name (for example a tool name),
    the captured agent input, or a trace id prefix. Case-insensitive.
    """
    sql = text("""
        SELECT trace_id,
            MIN(start_time) AS start_time,
            MAX(CASE WHEN parent_id IS NULL THEN name END) AS root_name,
            MAX(CASE WHEN parent_id IS NULL THEN duration_ms END) AS duration_ms,
            MAX(CASE WHEN parent_id IS NULL
                THEN LEFT(attributes->>'agent.input', 300) END) AS input_preview,
            COALESCE(SUM(input_tokens), 0) AS input_tokens,
            COALESCE(SUM(output_tokens), 0) AS output_tokens,
            COALESCE(SUM(cost_usd), 0) AS cost_usd,
            BOOL_OR(status = 'error') AS has_error,
            COUNT(*) AS span_count,
            COUNT(*) FILTER (WHERE kind = 'execute_tool') AS tool_calls,
            COUNT(*) FILTER (WHERE kind = 'chat') AS llm_calls
        FROM spans
        WHERE project_id = :pid
        GROUP BY trace_id
        HAVING (:only_errors = false OR BOOL_OR(status = 'error'))
            AND (
                :q = ''
                OR trace_id ILIKE :prefix
                OR BOOL_OR(name ILIKE :pattern)
                OR BOOL_OR(COALESCE(attributes->>'agent.input', '') ILIKE :pattern)
            )
        ORDER BY MIN(start_time) DESC
        LIMIT :limit OFFSET :offset
    """)

    term = q.strip()
    escaped = (
        term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    )

    with SessionLocal() as db:
        rows = db.execute(
            sql,
            {
                "pid": project_id,
                "only_errors": only_errors,
                "q": term,
                "prefix": escaped + "%",
                "pattern": "%" + escaped + "%",
                "limit": limit,
                "offset": offset,
            },
        ).mappings().all()

    return [dict(r) for r in rows]


@router.get("/traces/{trace_id}")
def get_trace(
    trace_id: str,
    project_id: int = Depends(get_project_id),
):
    with SessionLocal() as db:
        spans = db.execute(
            select(Span)
            .where(
                Span.project_id == project_id,
                Span.trace_id == trace_id,
            )
            .order_by(Span.start_time)
        ).scalars().all()

    return [
        {f: getattr(s, f) for f in SPAN_FIELDS}
        for s in spans
    ]


@router.get("/metrics/summary")
def summary(project_id: int = Depends(get_project_id)):
    with SessionLocal() as db:
        roots = db.execute(text("""
            SELECT COUNT(*) AS traces,
                COALESCE(
                    percentile_cont(0.5)
                    WITHIN GROUP (ORDER BY duration_ms),
                    0
                ) AS p50_ms,
                COALESCE(
                    percentile_cont(0.95)
                    WITHIN GROUP (ORDER BY duration_ms),
                    0
                ) AS p95_ms
            FROM spans
            WHERE project_id = :pid
                AND parent_id IS NULL
        """), {"pid": project_id}).mappings().one()

        totals = db.execute(text("""
            SELECT COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens,
                COALESCE(SUM(cost_usd), 0) AS cost_usd,
                COUNT(DISTINCT trace_id)
                    FILTER (WHERE status = 'error') AS error_traces
            FROM spans
            WHERE project_id = :pid
        """), {"pid": project_id}).mappings().one()

    n = roots["traces"] or 1

    return {
        "traces": roots["traces"],
        "p50_ms": roots["p50_ms"],
        "p95_ms": roots["p95_ms"],
        "input_tokens": totals["input_tokens"],
        "output_tokens": totals["output_tokens"],
        "cost_usd": totals["cost_usd"],
        "trace_error_rate": totals["error_traces"] / n,
    }


@router.get("/project")
def project_info(project_id: int = Depends(get_project_id)):
    """Which project this API key belongs to, and the time range of its data."""
    with SessionLocal() as db:
        project = db.get(Project, project_id)
        extent = db.execute(text("""
            SELECT COUNT(*) AS spans,
                COUNT(DISTINCT trace_id) AS traces,
                MIN(start_time) AS first_seen,
                MAX(start_time) AS last_seen
            FROM spans
            WHERE project_id = :pid
        """), {"pid": project_id}).mappings().one()

    return {
        "id": project_id,
        "name": project.name if project else "unknown",
        **dict(extent),
    }


RANGES = {
    "15m": dt.timedelta(minutes=15),
    "1h": dt.timedelta(hours=1),
    "24h": dt.timedelta(hours=24),
    "7d": dt.timedelta(days=7),
}


@router.get("/metrics/timeseries")
def timeseries(
    window: Literal["auto", "15m", "1h", "24h", "7d"] = Query(
        default="auto", alias="range"
    ),
    buckets: int = Query(default=40, ge=4, le=120),
    project_id: int = Depends(get_project_id),
):
    """Traces, errors and latency per time bucket.

    `auto` spans the project's own data (oldest to newest trace in the last
    7 days), so a burst of demo traffic fills the chart instead of showing
    up as one spike at the edge of a fixed window.
    """
    now = dt.datetime.now(dt.timezone.utc)

    with SessionLocal() as db:
        if window == "auto":
            extent = db.execute(text("""
                SELECT MIN(start_time) AS lo, MAX(start_time) AS hi
                FROM spans
                WHERE project_id = :pid
                    AND parent_id IS NULL
                    AND start_time >= :since
            """), {"pid": project_id, "since": now - RANGES["7d"]}).mappings().one()

            if extent["lo"] is None:
                lo, hi = now - RANGES["1h"], now
            else:
                lo, hi = extent["lo"], extent["hi"]
                # Pad so the first and last trace sit inside a bucket.
                pad = max((hi - lo) * 0.02, dt.timedelta(seconds=1))
                lo, hi = lo - pad, hi + pad
        else:
            lo, hi = now - RANGES[window], now

        width_s = max((hi - lo).total_seconds() / buckets, 0.001)

        rows = db.execute(text("""
            WITH t AS (
                SELECT trace_id,
                    MIN(start_time) AS start_time,
                    MAX(CASE WHEN parent_id IS NULL THEN duration_ms END) AS duration_ms,
                    BOOL_OR(status = 'error') AS has_error,
                    COALESCE(SUM(input_tokens + output_tokens), 0) AS tokens,
                    COALESCE(SUM(cost_usd), 0) AS cost_usd
                FROM spans
                WHERE project_id = :pid
                GROUP BY trace_id
                HAVING MIN(start_time) >= :lo AND MIN(start_time) <= :hi
            )
            SELECT LEAST(
                    FLOOR(EXTRACT(EPOCH FROM (start_time - :lo)) / :width)::int,
                    :last
                ) AS bucket,
                COUNT(*) AS traces,
                COUNT(*) FILTER (WHERE has_error) AS errors,
                COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms), 0) AS p50_ms,
                COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms), 0) AS p95_ms,
                SUM(tokens) AS tokens,
                SUM(cost_usd) AS cost_usd
            FROM t
            GROUP BY 1
        """), {
            "pid": project_id,
            "lo": lo,
            "hi": hi,
            "width": width_s,
            "last": buckets - 1,
        }).mappings().all()

    by_bucket = {r["bucket"]: r for r in rows}
    points = []

    for i in range(buckets):
        r = by_bucket.get(i)
        points.append({
            "start": lo + dt.timedelta(seconds=width_s * i),
            "traces": r["traces"] if r else 0,
            "errors": r["errors"] if r else 0,
            "p50_ms": r["p50_ms"] if r else None,
            "p95_ms": r["p95_ms"] if r else None,
            "tokens": int(r["tokens"]) if r else 0,
            "cost_usd": float(r["cost_usd"]) if r else 0.0,
        })

    return {
        "range": window,
        "from": lo,
        "to": hi,
        "bucket_seconds": width_s,
        "points": points,
    }


@router.get("/metrics/breakdown")
def breakdown(project_id: int = Depends(get_project_id)):
    """Per-operation (tool / model call / agent) and per-model statistics."""
    with SessionLocal() as db:
        operations = db.execute(text("""
            SELECT kind,
                COALESCE(
                    attributes->>'gen_ai.tool.name',
                    attributes->>'gen_ai.agent.name',
                    model,
                    name
                ) AS name,
                COUNT(*) AS calls,
                COUNT(*) FILTER (WHERE status = 'error') AS errors,
                AVG(duration_ms) AS avg_ms,
                percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms,
                COALESCE(SUM(input_tokens + output_tokens), 0) AS tokens,
                COALESCE(SUM(cost_usd), 0) AS cost_usd
            FROM spans
            WHERE project_id = :pid
            GROUP BY 1, 2
            ORDER BY calls DESC
            LIMIT 50
        """), {"pid": project_id}).mappings().all()

        models = db.execute(text("""
            SELECT model,
                COUNT(*) AS calls,
                COUNT(*) FILTER (WHERE status = 'error') AS errors,
                COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens,
                COALESCE(SUM(cost_usd), 0) AS cost_usd,
                AVG(duration_ms) AS avg_ms
            FROM spans
            WHERE project_id = :pid AND model IS NOT NULL
            GROUP BY model
            ORDER BY calls DESC
            LIMIT 20
        """), {"pid": project_id}).mappings().all()

        histogram = db.execute(text("""
            WITH roots AS (
                SELECT duration_ms FROM spans
                WHERE project_id = :pid AND parent_id IS NULL
            ), bounds AS (
                SELECT MIN(duration_ms) AS lo, MAX(duration_ms) AS hi FROM roots
            )
            SELECT LEAST(
                    FLOOR((duration_ms - lo) / GREATEST((hi - lo) / 16.0, 0.001))::int,
                    15
                ) AS bin,
                MIN(lo) AS lo, MIN(hi) AS hi,
                COUNT(*) AS traces
            FROM roots, bounds
            GROUP BY 1
            ORDER BY 1
        """), {"pid": project_id}).mappings().all()

    latency_bins = []
    if histogram:
        lo, hi = histogram[0]["lo"], histogram[0]["hi"]
        width = max((hi - lo) / 16.0, 0.001)
        counts = {h["bin"]: h["traces"] for h in histogram}
        latency_bins = [
            {
                "from_ms": lo + width * i,
                "to_ms": lo + width * (i + 1),
                "traces": counts.get(i, 0),
            }
            for i in range(16)
        ]

    return {
        "operations": [dict(r) for r in operations],
        "models": [dict(r) for r in models],
        "latency_histogram": latency_bins,
    }
