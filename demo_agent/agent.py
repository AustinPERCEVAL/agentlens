
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types

from agentlens import llm_span, record_usage, trace_agent
from demo_agent.tools import TOOLS


load_dotenv()

MODEL = os.environ.get("GEMINI_MODEL", "gemini-flash-latest")
SYSTEM = Path(__file__).with_name("prompt.txt").read_text(encoding="utf-8")

_client = None


def _get_client():
    global _client
    if _client is None:
        _client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    return _client


@trace_agent("support-agent")
def support_agent(question: str) -> str:
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM,
        tools=list(TOOLS.values()),
        automatic_function_calling=types.AutomaticFunctionCallingConfig(
            disable=True
        ),
    )

    contents = [
        types.Content(
            role="user",
            parts=[types.Part(text=question)],
        )
    ]

    for _ in range(6):
        with llm_span(MODEL) as span:
            resp = _get_client().models.generate_content(
                model=MODEL,
                contents=contents,
                config=config,
            )

            usage = resp.usage_metadata
            record_usage(
                span,
                usage.prompt_token_count or 0,
                usage.candidates_token_count or 0,
            )

        calls = resp.function_calls

      

        if not calls:
            return resp.text or ""

        contents.append(resp.candidates[0].content)

        parts = []

        for call in calls:
            try:
                result = TOOLS[call.name](**(call.args or {}))
            except Exception as e:
                result = {"error": str(e)}

            parts.append(
                types.Part.from_function_response(
                    name=call.name,
                    response={"result": result},
                )
            )

        contents.append(
            types.Content(role="user", parts=parts)
        )

    return "Sorry, I could not finish this request."


if __name__ == "__main__":
    import agentlens

    agentlens.init()

    question = " ".join(sys.argv[1:]) or "Where is my order 1044?"

    print(support_agent(question))

    agentlens.shutdown()
