
from agentlens import trace_tool
from demo_agent.data import ORDERS, POLICY


@trace_tool
def lookup_order(order_id: str) -> dict:
    """Look up an order by id. Returns item, status, days since delivery,
    whether it was opened, and total in rupees."""
    order = ORDERS.get(order_id.strip())

    if order is None:
        return {"error": "order not found"}

    return order


@trace_tool
def search_policy(query: str) -> list[str]:
    """Search the store policy and return the most relevant policy sentences."""
    words = {
        w.lower().strip(".,?!")
        for w in query.split()
        if len(w) > 3
    }

    scored = []

    for line in POLICY:
        line_words = {
            w.lower().strip(".,?!;")
            for w in line.split()
        }
        scored.append((len(words & line_words), line))

    scored.sort(reverse=True)

    return [line for score, line in scored[:2] if score > 0]


@trace_tool
def create_ticket(summary: str) -> dict:
    """Create a support ticket for a human agent when the problem cannot be
    solved automatically."""
    return {
        "ticket_id": "T-" + str(abs(hash(summary)) % 10000),
        "status": "open",
    }


TOOLS = {
    f.__name__: f
    for f in (lookup_order, search_policy, create_ticket)
}
