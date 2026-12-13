
import functools
import os
from contextlib import contextmanager

from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.trace import Status, StatusCode


_tracer = trace.get_tracer("agentlens")
_provider = None
_tools_log: list[str] = []


def _capture() -> bool:
    return os.environ.get("AGENTLENS_CAPTURE_CONTENT", "0") == "1"


def _preview(args, kwargs) -> str:
    """Readable, bounded text for captured inputs.

    A single positional argument is shown as itself ("Where is my order?")
    rather than as a Python tuple ("('Where is my order?',)").
    """
    if len(args) == 1 and not kwargs:
        value = args[0]
    elif kwargs and not args:
        value = kwargs
    else:
        value = {"args": list(args), **kwargs} if kwargs else list(args)

    return str(value)[:500]


def init(api_key=None, endpoint=None):
    global _tracer, _provider

    if os.environ.get("AGENTLENS_DISABLED") == "1":
        return

    api_key = api_key or os.environ.get("AGENTLENS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "AgentLens: no API key. Pass init(api_key=...) or set the "
            "AGENTLENS_API_KEY environment variable (create a key with "
            "`docker compose exec api python -m app.seed`). "
            "Set AGENTLENS_DISABLED=1 to turn tracing off."
        )
    endpoint = endpoint or os.environ.get(
        "AGENTLENS_ENDPOINT",
        "http://localhost:8000/v1/traces",
    )

    exporter = OTLPSpanExporter(
        endpoint=endpoint,
        headers={"Authorization": "Bearer " + api_key},
    )

    _provider = TracerProvider()
    _provider.add_span_processor(BatchSpanProcessor(exporter))
    _tracer = _provider.get_tracer("agentlens")


def shutdown():
    if _provider is not None:
        _provider.shutdown()


def get_tools_called() -> list[str]:
    return list(_tools_log)


def _fail(span, e: Exception):
    span.record_exception(e)
    span.set_status(Status(StatusCode.ERROR, str(e)))


def trace_agent(name: str):
    def deco(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            _tools_log.clear()

            with _tracer.start_as_current_span(
                f"invoke_agent {name}"
            ) as span:
                span.set_attribute(
                    "gen_ai.operation.name",
                    "invoke_agent",
                )
                span.set_attribute("gen_ai.agent.name", name)

                if _capture():
                    span.set_attribute(
                        "agent.input",
                        _preview(args, kwargs),
                    )

                try:
                    return fn(*args, **kwargs)
                except Exception as e:
                    _fail(span, e)
                    raise

        return wrapper

    return deco


def trace_tool(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        _tools_log.append(fn.__name__)

        with _tracer.start_as_current_span(
            f"execute_tool {fn.__name__}"
        ) as span:
            span.set_attribute(
                "gen_ai.operation.name",
                "execute_tool",
            )
            span.set_attribute("gen_ai.tool.name", fn.__name__)

            if _capture():
                span.set_attribute(
                    "tool.arguments",
                    _preview(args, kwargs),
                )

            try:
                result = fn(*args, **kwargs)
            except Exception as e:
                _fail(span, e)
                raise

            if _capture():
                span.set_attribute(
                    "tool.result",
                    str(result)[:500],
                )

            return result

    return wrapper


@contextmanager
def llm_span(model: str, provider: str = "gcp.gemini"):
    with _tracer.start_as_current_span(f"chat {model}") as span:
        span.set_attribute("gen_ai.operation.name", "chat")
        span.set_attribute("gen_ai.provider.name", provider)
        span.set_attribute("gen_ai.request.model", model)

        try:
            yield span
        except Exception as e:
            _fail(span, e)
            raise


def record_usage(span, input_tokens: int, output_tokens: int):
    span.set_attribute(
        "gen_ai.usage.input_tokens",
        int(input_tokens),
    )
    span.set_attribute(
        "gen_ai.usage.output_tokens",
        int(output_tokens),
    )
