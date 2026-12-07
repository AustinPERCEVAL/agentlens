import json
import os

from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

# Best practice: use a different model for judging, if possible.
MODEL = os.environ.get("JUDGE_MODEL") or os.environ.get(
    "GEMINI_MODEL", "gemini-flash-latest"
)

_client = None


def _get_client():
    global _client
    if _client is None:
        _client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    return _client


def judge_answer(case: dict, answer: str) -> dict:
    prompt = (
        "You are a strict grader of customer support answers.\n"
        "Question: " + case["input"] + "\n"
        "Agent answer: " + answer + "\n"
        "Rubric: " + case["rubric"] + "\n"
        "Decide whether the answer satisfies the rubric. "
        "Reply as JSON with two fields: verdict (the word pass or the word fail) "
        "and reason (one short sentence)."
    )

    resp = _get_client().models.generate_content(
        model=MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0,
        ),
    )

    try:
        data = json.loads(resp.text)
        return {
            "pass": str(data.get("verdict", "")).lower() == "pass",
            "reason": data.get("reason", ""),
        }
    except Exception:
        return {
            "pass": False,
            "reason": "judge returned invalid JSON",
        }