
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, text

from app.auth import get_project_id
from app.db import SessionLocal
from app.models import Span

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
    project_id: int = Depends(get_project_id),
):
    sql = text("""
        SELECT trace_id,
            MIN(start_time) AS start_time,
            MAX(CASE WHEN parent_id IS NULL THEN name END) AS root_name,
            MAX(CASE WHEN parent_id IS NULL THEN duration_ms END) AS duration_ms,
            COALESCE(SUM(input_tokens), 0) AS input_tokens,
            COALESCE(SUM(output_tokens), 0) AS output_tokens,
            COALESCE(SUM(cost_usd), 0) AS cost_usd,
            BOOL_OR(status = 'error') AS has_error,
            COUNT(*) AS span_count
        FROM spans
        WHERE project_id = :pid
        GROUP BY trace_id
        HAVING (:only_errors = false OR BOOL_OR(status = 'error'))
        ORDER BY MIN(start_time) DESC
        LIMIT :limit OFFSET :offset
    """)

    with SessionLocal() as db:
        rows = db.execute(
            sql,
            {
                "pid": project_id,
                "only_errors": only_errors,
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
