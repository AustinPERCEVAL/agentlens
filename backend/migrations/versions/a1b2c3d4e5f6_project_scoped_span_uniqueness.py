"""project scoped span uniqueness

Revision ID: a1b2c3d4e5f6
Revises: e8f31122cda2
Create Date: 2026-12-07 12:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "e8f31122cda2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Switch spans uniqueness from (trace_id, span_id) to (project_id, trace_id, span_id)."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    constraints = {c["name"] for c in inspector.get_unique_constraints("spans")}

    if "uq_trace_span" in constraints:
        op.drop_constraint("uq_trace_span", "spans", type_="unique")

    if "uq_project_trace_span" not in constraints:
        op.create_unique_constraint(
            "uq_project_trace_span",
            "spans",
            ["project_id", "trace_id", "span_id"],
        )


def downgrade() -> None:
    """Revert spans uniqueness to (trace_id, span_id)."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    constraints = {c["name"] for c in inspector.get_unique_constraints("spans")}

    if "uq_project_trace_span" in constraints:
        op.drop_constraint("uq_project_trace_span", "spans", type_="unique")

    if "uq_trace_span" not in constraints:
        op.create_unique_constraint(
            "uq_trace_span",
            "spans",
            ["trace_id", "span_id"],
        )
