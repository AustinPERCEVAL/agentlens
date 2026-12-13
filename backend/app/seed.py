"""Create a project API key.

    docker compose exec api python -m app.seed

The `al_...` key is printed once. Only its SHA-256 hash is stored, so a lost
key cannot be recovered: run this again to make a new one.
"""

import secrets

from sqlalchemy import select

from app.auth import hash_key
from app.db import SessionLocal
from app.models import ApiKey, Project


def create_key(project_name: str = "demo", label: str = "dev") -> str:
    """Create (or reuse) the project and return a brand-new API key for it."""
    with SessionLocal() as db:
        project = db.execute(
            select(Project).where(Project.name == project_name)
        ).scalar_one_or_none()

        if project is None:
            project = Project(name=project_name)
            db.add(project)
            db.flush()

        key = "al_" + secrets.token_urlsafe(24)

        db.add(
            ApiKey(
                project_id=project.id,
                key_hash=hash_key(key),
                label=label,
            )
        )

        db.commit()

    return key


if __name__ == "__main__":
    key = create_key()
    print("Your API key (shown only once):")
    print(key)
