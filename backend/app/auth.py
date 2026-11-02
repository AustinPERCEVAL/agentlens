
import hashlib

from fastapi import Header, HTTPException
from sqlalchemy import select

from app.db import SessionLocal
from app.models import ApiKey


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def get_project_id(authorization: str = Header(default="")) -> int:
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing API key")

    key = authorization[7:].strip()

    with SessionLocal() as db:
        row = db.execute(
            select(ApiKey).where(ApiKey.key_hash == hash_key(key))
        ).scalar_one_or_none()

    if row is None:
        raise HTTPException(status_code=401, detail="Invalid API key")

    return row.project_id
