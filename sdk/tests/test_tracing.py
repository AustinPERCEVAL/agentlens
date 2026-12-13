
import pytest
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from agentlens import tracing


@pytest.fixture
def span_exporter(monkeypatch):
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))

    monkeypatch.setattr(tracing, "_tracer", provider.get_tracer("test"))
    monkeypatch.setattr(tracing, "_tools_log", [])

    yield exporter

    provider.shutdown()


def test_trace_agent_records_agent_name(span_exporter):
    @tracing.trace_agent("test-agent")
    def agent():
        return "hello"

    result = agent()

    assert result == "hello"

    spans = span_exporter.get_finished_spans()
    assert len(spans) == 1
    assert spans[0].name == "invoke_agent test-agent"
    assert spans[0].attributes["gen_ai.operation.name"] == "invoke_agent"
    assert spans[0].attributes["gen_ai.agent.name"] == "test-agent"


def test_trace_tool_records_tool_name(span_exporter):
    @tracing.trace_tool
    def lookup_order(order_id):
        return {"order_id": order_id}

    result = lookup_order(123)

    assert result == {"order_id": 123}
    assert tracing.get_tools_called() == ["lookup_order"]

    spans = span_exporter.get_finished_spans()
    assert len(spans) == 1
    assert spans[0].name == "execute_tool lookup_order"
    assert spans[0].attributes["gen_ai.tool.name"] == "lookup_order"


def test_trace_tool_records_error(span_exporter):
    @tracing.trace_tool
    def failing_tool():
        raise ValueError("tool failed")

    with pytest.raises(ValueError, match="tool failed"):
        failing_tool()

    spans = span_exporter.get_finished_spans()
    assert len(spans) == 1
    assert spans[0].status.status_code.name == "ERROR"
    assert len(spans[0].events) == 2


def test_trace_agent_records_error(span_exporter):
    @tracing.trace_agent("failing-agent")
    def agent():
        raise RuntimeError("agent failed")

    with pytest.raises(RuntimeError, match="agent failed"):
        agent()

    spans = span_exporter.get_finished_spans()
    assert len(spans) == 1
    assert spans[0].status.status_code.name == "ERROR"
    assert len(spans[0].events) == 2


def test_content_capture_enabled(span_exporter, monkeypatch):
    monkeypatch.setenv("AGENTLENS_CAPTURE_CONTENT", "1")

    @tracing.trace_tool
    def echo(message):
        return message

    echo("hello world")

    spans = span_exporter.get_finished_spans()
    assert spans[0].attributes["tool.arguments"] == "hello world"
    assert spans[0].attributes["tool.result"] == "hello world"


def test_content_capture_disabled(span_exporter, monkeypatch):
    monkeypatch.setenv("AGENTLENS_CAPTURE_CONTENT", "0")

    @tracing.trace_tool
    def echo(message):
        return message

    echo("secret")

    spans = span_exporter.get_finished_spans()
    assert "tool.arguments" not in spans[0].attributes
    assert "tool.result" not in spans[0].attributes


def test_llm_span_records_model_and_provider(span_exporter):
    with tracing.llm_span("gemini-test", provider="gcp.gemini"):
        pass

    spans = span_exporter.get_finished_spans()
    assert len(spans) == 1
    assert spans[0].name == "chat gemini-test"
    assert spans[0].attributes["gen_ai.operation.name"] == "chat"
    assert spans[0].attributes["gen_ai.provider.name"] == "gcp.gemini"
    assert spans[0].attributes["gen_ai.request.model"] == "gemini-test"


def test_llm_span_records_error(span_exporter):
    with pytest.raises(ValueError, match="llm failed"):
        with tracing.llm_span("gemini-test"):
            raise ValueError("llm failed")

    spans = span_exporter.get_finished_spans()
    assert spans[0].status.status_code.name == "ERROR"
    assert len(spans[0].events) == 2


def test_record_usage_sets_token_attributes(span_exporter):
    with tracing.llm_span("gemini-test") as span:
        tracing.record_usage(span, 100, 50)

    spans = span_exporter.get_finished_spans()
    assert spans[0].attributes["gen_ai.usage.input_tokens"] == 100
    assert spans[0].attributes["gen_ai.usage.output_tokens"] == 50


def test_get_tools_called_returns_copy(span_exporter):
    tracing._tools_log.append("lookup_order")

    result = tracing.get_tools_called()
    result.append("fake_tool")

    assert tracing.get_tools_called() == ["lookup_order"]


def test_preview_formats_arguments():
    from agentlens.tracing import _preview

    assert _preview(("hi",), {}) == "hi"
    assert _preview((), {"order_id": "1042"}) == "{'order_id': '1042'}"
    assert _preview(("a", "b"), {}) == "['a', 'b']"
    assert _preview(("a",), {"k": 1}) == "{'args': ['a'], 'k': 1}"
    assert len(_preview(("x" * 900,), {})) == 500


def test_init_without_key_explains_what_to_do(monkeypatch):
    import pytest

    import agentlens

    monkeypatch.delenv("AGENTLENS_API_KEY", raising=False)
    monkeypatch.delenv("AGENTLENS_DISABLED", raising=False)

    with pytest.raises(RuntimeError, match="AGENTLENS_API_KEY"):
        agentlens.init()
