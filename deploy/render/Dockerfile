FROM node:24-bookworm-slim AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/index.html frontend/vite.config.ts frontend/tsconfig.json frontend/tailwind.config.ts frontend/postcss.config.js ./
COPY frontend/src ./src
COPY frontend/public ./public
# Fixed, non-secret build constants. Never declare Render secret build ARGs.
ENV VITE_API_BASE_URL="" \
    VITE_RENDER_READ_ONLY_STAGING=true \
    VITE_ENABLE_ORDER_LEDGER_UI=true \
    VITE_ENABLE_LOCAL_OPENING_VOICE=false \
    VITE_ENABLE_LOCAL_DECISION_READ_ALOUD=false \
    VITE_ENABLE_QA_INSPECTOR=false \
    VITE_ENABLE_FOUNDER_CANVAS=false \
    VITE_ENABLE_FOUNDER_LOCAL_JOURNEY=false
RUN npm run build

FROM python:3.12-slim AS backend-build
WORKDIR /app/backend
ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
RUN pip install --no-cache-dir uv
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --frozen --no-dev --no-install-project

FROM python:3.12-slim AS runtime
WORKDIR /app/backend
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    PATH="/app/backend/.venv/bin:$PATH" \
    PYTHONPATH="/app/backend:/app/deploy/render" \
    STAGING_STATIC_DIR="/app/frontend/dist"
COPY --from=backend-build /app/backend/.venv /app/backend/.venv
COPY backend/app ./app
COPY backend/alembic/env.py backend/alembic/script.py.mako ./alembic/
COPY backend/alembic/versions ./alembic/versions
COPY backend/alembic.ini ./
COPY policy_corpus /app/policy_corpus
COPY domain_packs /app/domain_packs
COPY features.yaml /app/features.yaml
COPY --from=frontend-build /build/frontend/dist /app/frontend/dist
COPY deploy/render/bootstrap.py deploy/render/preview.py /app/deploy/render/
RUN groupadd --system appuser && useradd --system --gid appuser --home-dir /nonexistent --no-create-home appuser
USER appuser
EXPOSE 10000
CMD ["python", "/app/deploy/render/bootstrap.py"]
