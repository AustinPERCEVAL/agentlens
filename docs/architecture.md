AgentLens Architecture

```mermaid
flowchart TD
    User[Developer / User]
    Frontend[React + TypeScript Frontend]
    API[FastAPI Backend API]
    Redis[(Redis Queue)]
    Worker[Background Worker]
    DB[(PostgreSQL + pgvector)]

    User --> Frontend
    Frontend --> API
    API --> Redis
    Redis --> Worker
    Worker --> DB
    API --> DB
```
