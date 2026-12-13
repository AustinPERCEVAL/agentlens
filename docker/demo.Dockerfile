# Demo traffic generator: `docker compose run --rm demo`.
# Bundles the backend (to create an API key), the SDK and the offline demo
# agent, so no Python is needed on the host machine.
FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY sdk/ sdk/
RUN pip install --no-cache-dir ./sdk
COPY backend/ backend/
COPY demo_agent/ demo_agent/
COPY scripts/quickstart_demo.py scripts/quickstart_demo.py
ENV PYTHONPATH=/app:/app/backend \
    PYTHONUNBUFFERED=1
ENTRYPOINT ["python", "scripts/quickstart_demo.py"]
