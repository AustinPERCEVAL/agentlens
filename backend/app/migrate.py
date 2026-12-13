"""Bring the database schema up to date with Alembic.

Safe to run on every start:
- fresh database: runs every migration;
- database created earlier with `app.init_db` (tables exist, but Alembic has
  never recorded a version): stamps the initial revision first, then upgrades;
- database already managed by Alembic: applies only new migrations.
"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.db import engine


INITIAL_REVISION = "e8f31122cda2"
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def main() -> None:
    cfg = Config(str(ALEMBIC_INI))
    tables = set(inspect(engine).get_table_names())

    if "spans" in tables and "alembic_version" not in tables:
        print("existing tables without Alembic history: stamping initial revision")
        command.stamp(cfg, INITIAL_REVISION)

    command.upgrade(cfg, "head")
    print("database schema is up to date")


if __name__ == "__main__":
    main()
