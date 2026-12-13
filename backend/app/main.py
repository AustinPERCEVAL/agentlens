import json

import redis
from redis.exceptions import RedisError
from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.auth import get_project_id
from app.config import settings
from app.ingest import PayloadTooLarge, parse_otlp
from app.ratelimit import rate_limit_retry_after
from app.routes_read import router


MAX_REQUEST_BYTES = 1 * 1024 * 1024

app = FastAPI(title="AgentLens")
app.include_router(router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        o.strip() for o in settings.cors_origins.split(",") if o.strip()
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

r = redis.Redis.from_url(
    settings.redis_url,
    socket_timeout=5,
    socket_connect_timeout=5,
)

STREAM = "spans"


@app.get("/health")
def health():
    return {"status": "ok"}


async def read_limited_body(request: Request) -> bytes:
    body = bytearray()

    async for chunk in request.stream():
        body.extend(chunk)

        if len(body) > MAX_REQUEST_BYTES:
            raise PayloadTooLarge("request body exceeds 1 MB limit")

    return bytes(body)


@app.post("/v1/traces")
async def ingest(
    request: Request,
    project_id: int = Depends(get_project_id),
):
    retry_after = rate_limit_retry_after(r, project_id)
    if retry_after:
        return Response(
            status_code=429,
            content="rate limit exceeded",
            headers={"Retry-After": str(retry_after)},
        )

    try:
        body = await read_limited_body(request)

        spans = parse_otlp(
            body,
            request.headers.get("content-encoding", ""),
        )

    except PayloadTooLarge as exc:
        return Response(
            status_code=413,
            content=str(exc),
        )

    except Exception:
        return Response(
            status_code=400,
            content="bad OTLP payload",
        )

    if spans:
        try:
            r.xadd(
                STREAM,
                {
                    "project_id": project_id,
                    "spans": json.dumps(spans),
                },
            )

        except RedisError:
            return Response(
                status_code=503,
                content="ingestion queue unavailable",
                headers={"Retry-After": "5"},
            )

    return Response(
        content=b"",
        media_type="application/x-protobuf",
    )