
import json

import redis
from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

import app.models  # noqa: F401
from app.auth import get_project_id
from app.config import settings
from app.db import Base, engine
from app.ingest import parse_otlp
from app.routes_read import router


Base.metadata.create_all(engine)

app = FastAPI(title="AgentLens")
app.include_router(router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_methods=["*"],
    allow_headers=["*"],
)

r = redis.Redis.from_url(settings.redis_url)
STREAM = "spans"


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/v1/traces")
async def ingest(
    request: Request,
    project_id: int = Depends(get_project_id),
):
    body = await request.body()

    try:
        spans = parse_otlp(
            body,
            request.headers.get("content-encoding", ""),
        )
    except Exception:
        return Response(status_code=400, content="bad OTLP payload")

    if spans:
        r.xadd(
            STREAM,
            {
                "project_id": project_id,
                "spans": json.dumps(spans),
            },
        )

    return Response(
        content=b"",
        media_type="application/x-protobuf",
    )
