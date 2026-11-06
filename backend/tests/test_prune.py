import pytest

from app.prune import prune_old_spans


@pytest.mark.parametrize("days", [0, -1, -30])
def test_refuses_dangerous_day_values(days):
    with pytest.raises(ValueError):
        prune_old_spans(days)