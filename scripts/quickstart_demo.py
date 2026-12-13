"""One-command demo: create an API key (if needed) and send demo traces.

Runs inside Docker so you do not need Python on your machine:

    docker compose run --rm demo            # 30 traces
    docker compose run --rm demo 80         # 80 traces

Reuse a key you already have instead of making a new one:

    docker compose run --rm -e AGENTLENS_API_KEY=al_... demo

The traffic comes from `demo_agent.offline`: the real AgentLens SDK and the
real tool functions with a simulated model. Its latencies, token counts and
costs are synthetic. Never quote them as measured model numbers.
"""

import os
import sys


def main() -> None:
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 30

    key = os.environ.get("AGENTLENS_API_KEY", "").strip()
    created = False

    if not key:
        from app.seed import create_key

        key = create_key(label="quickstart")
        created = True

    os.environ["AGENTLENS_API_KEY"] = key
    # The demo data is synthetic, so show the agent's input and tool
    # arguments in the dashboard. Redaction still runs on the server.
    os.environ.setdefault("AGENTLENS_CAPTURE_CONTENT", "1")

    from demo_agent import offline

    print(f"Sending {count} demo traces to {os.environ.get('AGENTLENS_ENDPOINT')} ...")
    sys.argv = [sys.argv[0], str(count)]
    offline.main()

    line = "=" * 64
    print()
    print(line)
    print(" Done. Open http://localhost:5173 and paste this API key:")
    print()
    print("   " + key)
    print()
    if created:
        print(" The key is shown only once. Keep it private; to reuse it next")
        print(" time run:  docker compose run --rm -e AGENTLENS_API_KEY=<key> demo")
    print(line)


if __name__ == "__main__":
    main()
