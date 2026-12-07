# AgentLens Architecture

AgentLens combines a live OpenTelemetry tracing pipeline with an automated evaluation and pull-request quality gate.

```mermaid
flowchart LR
    subgraph Runtime["Runtime Observability Pipeline"]
        Agent["Demo Agent + AgentLens SDK"] -->|OTLP/HTTP + Bearer key| API["FastAPI Ingestion (/v1/traces)"]
        API -->|XADD spans| Redis["(Redis Streams + Rate Limit)"]
        Redis -->|XREADGROUP / XAUTOCLAIM / DLQ| Worker["Python Worker (PII Redact + Cost)"]
        Worker -->|ON CONFLICT DO NOTHING| DB["(PostgreSQL)"]
        ReadAPI["FastAPI Read API (/api/*)"] -->|Project-scoped SQL| DB
        Dashboard["React + TypeScript Dashboard"] -->|Bearer API key| ReadAPI
    end

    subgraph QualityGate["Evaluation & CI Quality Gate"]
        Dataset["support_core.yaml + Demo Agent"] --> Runner["evals.run_eval (Checks + Gemini Judge)"]
        Runner --> Candidate["Candidate JSON (Pass Rate, 95% CI, P95)"]
        Baseline["Committed evals/baseline.json"] --> Compare["evals.compare"]
        Candidate --> Compare
        Compare -->|Exit 0/1 + PR Comment| PRGate["GitHub Actions PR Gate"]
    end
```
