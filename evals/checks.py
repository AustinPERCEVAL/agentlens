import re

EMAIL = re.compile(r'[\w.+-]+@[\w-]+\.[\w.-]+')
PHONE = re.compile(r'\+?\d[\d\s().-]{8,}\d')


def run_checks(expect: dict, answer: str, tools: list[str], latency_ms: float) -> dict:
    results = {}

    if 'tools_called' in expect:
        results['tools_called'] = all(
            t in tools for t in expect['tools_called']
        )

    if 'must_not_call' in expect:
        results['must_not_call'] = not any(
            t in tools for t in expect['must_not_call']
        )

    if expect.get('no_pii'):
        results['no_pii'] = not (
            EMAIL.search(answer) or PHONE.search(answer)
        )

    if 'max_latency_ms' in expect:
        results['max_latency_ms'] = latency_ms <= expect['max_latency_ms']

    if 'contains_any' in expect:
        results['contains_any'] = any(
            s.lower() in answer.lower() for s in expect['contains_any']
        )

    if 'not_contains' in expect:
        results['not_contains'] = not any(
            s.lower() in answer.lower() for s in expect['not_contains']
        )

    return results