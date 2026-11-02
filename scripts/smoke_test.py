
import os

from dotenv import load_dotenv
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor

load_dotenv()

exporter = OTLPSpanExporter(
    endpoint=os.environ.get(
        "AGENTLENS_ENDPOINT",
        "http://localhost:8000/v1/traces",
    ),
    headers={
        "Authorization": "Bearer " + os.environ["AGENTLENS_API_KEY"]
    },
)

provider = TracerProvider()
provider.add_span_processor(SimpleSpanProcessor(exporter))
tracer = provider.get_tracer("smoke")

with tracer.start_as_current_span("invoke_agent demo") as parent:
    parent.set_attribute("gen_ai.operation.name", "invoke_agent")

    with tracer.start_as_current_span("chat demo-model") as child:
        child.set_attribute("gen_ai.operation.name", "chat")
        child.set_attribute("gen_ai.request.model", "demo-model")
        child.set_attribute("gen_ai.usage.input_tokens", 120)
        child.set_attribute("gen_ai.usage.output_tokens", 45)
        child.set_attribute("note", "contact me at test@example.com")

provider.shutdown()
print("sent")
