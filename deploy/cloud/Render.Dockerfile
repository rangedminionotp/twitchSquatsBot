FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
COPY static/ /app/static/
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt requirements-cloud.txt ./
RUN pip install --no-cache-dir -r requirements-cloud.txt
COPY squat_capture/ ./squat_capture/
COPY static/ ./static/
COPY scripts/streamlabs_counter/ ./scripts/streamlabs_counter/
COPY scripts/ExerfriesCameraTest.pyw scripts/streamlabs_test.py scripts/install_counter.py scripts/requirements-streamlabs-test.txt ./scripts/
COPY docs/streamlabs-camera-test.md ./docs/
COPY --from=frontend /app/frontend/dist/ ./frontend/dist/
COPY deploy/cloud/start_render.py ./start_render.py
CMD ["python", "start_render.py"]
