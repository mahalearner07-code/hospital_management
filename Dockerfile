# syntax=docker/dockerfile:1

# ---------- Stage 1: build the React + TypeScript frontend ----------
FROM node:26-alpine AS frontend
RUN apk upgrade --no-cache
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
# Copy only the sources the build needs, so host node_modules / dist never leak in.
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src
RUN npm run build

# ---------- Stage 2: install Python dependencies ----------
FROM python:3.13-alpine AS backend
ENV PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# ---------- Stage 3: runtime (FastAPI serves the API + built SPA) ----------
FROM python:3.13-alpine
# The date keys the build cache so this layer installs today's OS fixes; AppJet keeps it current on deploy.
RUN echo "os-refresh 2026-12-03" && apk upgrade --no-cache && apk add --no-cache tzdata
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=3000 \
    TZ=Asia/Kolkata
WORKDIR /app
COPY --from=backend /install /usr/local
COPY app ./app
COPY main.py ./
COPY --from=frontend /app/frontend/dist ./frontend/dist
RUN adduser -D -u 10001 medidesk \
    && mkdir -p /app/data \
    && chown -R 10001:10001 /app
USER 10001:10001
EXPOSE 3000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-3000}"]
