
import secrets

from sqlalchemy import select

from app.auth import hash_key
from app.db import SessionLocal
from app.models import ApiKey, Project


if __name__ == "__main__":
    with SessionLocal() as db:
        project = db.execute(
            select(Project).where(Project.name == "demo")
        ).scalar_one_or_none()

        if project is None:
            project = Project(name="demo")
            db.add(project)
            db.flush()

        key = "al_" + secrets.token_urlsafe(24)

        db.add(
            ApiKey(
                project_id=project.id,
                key_hash=hash_key(key),
                label="dev",
            )
        )

        db.commit()

    print("Your API key (shown only once):")
    print(key)
