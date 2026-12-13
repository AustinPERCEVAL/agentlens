"""Offline demo traffic: real AgentLens SDK spans, simulated model calls.

Use this to see traces in the dashboard without a Gemini API key. It runs the
same SDK decorators and the same tool functions as the real support agent,
but replaces the Gemini call with a scripted "model" that sleeps for a
realistic time and reports made-up token counts. About 1 in 8 runs simulates
a model timeout so the dashboard's error views have something to show.

Run (from the repo root, with AGENTLENS_API_KEY set):

    python -m demo_agent.offline            # 20 traces
    python -m demo_agent.offline 50         # 50 traces

Numbers produced by this script are synthetic. Never quote them as measured
model latency or cost.
"""

import random
import re
import sys
import time

import agentlens
from agentlens import llm_span, record_usage, trace_agent
from demo_agent.data import QUESTIONS
from demo_agent.tools import create_ticket, lookup_order, search_policy

MODEL = "offline-sim-model"

rng = random.Random(42)


class SimulatedTimeout(Exception):
    pass


def fake_model_call(prompt_tokens: int, fail: bool = False) -> None:
    with llm_span(MODEL) as span:
        time.sleep(rng.uniform(0.15, 0.6))

        if fail:
            raise SimulatedTimeout("simulated model timeout (offline demo)")

        record_usage(span, prompt_tokens, rng.randint(20, 120))


@trace_agent("support-agent-offline")
def offline_agent(question: str) -> str:
    order_ids = re.findall(r"\b\d{4}\b", question)
    fail = rng.random() < 0.125

    # First model turn decides which tools to call.
    fake_model_call(rng.randint(350, 500))

    results = [lookup_order(order_id) for order_id in order_ids]
    policy = search_policy(question)

    if "charged twice" in question.lower() or "human" in question.lower():
        create_ticket(question[:80])

    # Second model turn writes the answer (sometimes times out).
    fake_model_call(rng.randint(500, 800), fail=fail)

    return f"(offline) looked up {len(results)} order(s), {len(policy)} policy line(s)"


def main() -> None:
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 20

    agentlens.init()

    for i in range(count):
        question = QUESTIONS[i % len(QUESTIONS)]

        try:
            print("OK  ", question[:50], "->", offline_agent(question))
        except SimulatedTimeout as e:
            print("FAIL", question[:50], "->", e)

    agentlens.shutdown()
    print(f"sent {count} traces")


if __name__ == "__main__":
    main()
