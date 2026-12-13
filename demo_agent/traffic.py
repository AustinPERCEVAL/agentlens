
import sys
import time

import agentlens
from demo_agent.agent import support_agent
from demo_agent.data import QUESTIONS


if __name__ == "__main__":
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 1

    agentlens.init()

    for r in range(rounds):
        for q in QUESTIONS:
            try:
                answer = support_agent(q)
                print("OK ", q[:50], "->", answer[:60].replace("\n", " "))
            except Exception as e:
                print("FAIL", q[:50], "->", e)

        time.sleep(20)  # stay under the free-tier request limit

    agentlens.shutdown()
