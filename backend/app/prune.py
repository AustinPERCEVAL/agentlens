import argparse
import os

from sqlalchemy import text

from app.db import SessionLocal


def prune_old_spans(days: int, dry_run: bool = False) -> int:
    """Delete spans older than `days` days. Returns how many were (or would be) deleted."""
    if days < 1:
        raise ValueError("days must be at least 1")

    params = {"days": days}

    with SessionLocal() as db:
        if dry_run:
            return db.execute(
                text(
                    "SELECT count(*) FROM spans "
                    "WHERE start_time < now() - make_interval(days => :days)"
                ),
                params,
            ).scalar_one()

        result = db.execute(
            text(
                "DELETE FROM spans "
                "WHERE start_time < now() - make_interval(days => :days)"
            ),
            params,
        )
        db.commit()
        return result.rowcount


def main():
    parser = argparse.ArgumentParser(description="Delete old spans.")
    parser.add_argument(
        "--days",
        type=int,
        default=int(os.environ.get("RETENTION_DAYS", "30")),
        help="keep spans newer than this many days (default 30)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="only count what would be deleted",
    )
    args = parser.parse_args()

    n = prune_old_spans(args.days, args.dry_run)
    verb = "would delete" if args.dry_run else "deleted"
    print(f"{verb} {n} spans older than {args.days} days")


if __name__ == "__main__":
    main()