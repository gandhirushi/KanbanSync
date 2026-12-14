# KanbanSync Docker Guide

## 1. What Docker Is & How It Is Used Here

Docker packages each part of **KanbanSync** (the Next.js frontend, NestJS backend, PostgreSQL database, and Redis Pub/Sub & BullMQ broker) into isolated, reproducible Linux containers. Instead of installing matching Node.js, PostgreSQL, and Redis versions directly on every host, Docker Compose builds and connects the full stack consistently for local development and future server deployments (such as AWS EC2).

---

## 2. Existing Docker Infrastructure Discovered

Before configuring Compose, inspecting the host Docker engine (`docker ps -a`, `docker images`, `docker network ls`, `docker volume ls`) showed:

- **Containers**: No running or stopped containers existed (`docker ps -a` was empty).
- **Pre-existing Images**: `postgres:16-alpine`, `redis:7-alpine`, and `kanban-backend:latest`.
- **Pre-existing Persistent Volumes**:
  - `kanban_postgres_data` (existing PostgreSQL data volume)
  - `kanban_redis_data` (existing Redis append-only data volume)
- **Networks**: Only default Docker networks (`bridge`, `host`, `none`).

To preserve all existing database and Redis data, `docker-compose.yml` declares `kanban_postgres_data` and `kanban_redis_data` as **`external: true`** volumes and mounts them directly into `kanban_postgres` and `kanban_redis`. Marking them external ensures `docker compose down -v` cannot accidentally delete stored data.

---

## 3. Docker Configuration Files Explained

| File | Purpose |
| :--- | :--- |
| [docker-compose.yml](docker-compose.yml) | Orchestrates `postgres`, `redis`, `backend`, and `frontend` services on the shared `kanban_net` bridge network, manages external volumes, health checks, and restart policies. |
| [backend/Dockerfile](backend/Dockerfile) | 3-stage multi-stage build (`prod-deps` → `builder` → `runner`) on `node:20-alpine` with `tini`, non-root `node` user, compiled NestJS `dist/`, and `/health` check. |
| [backend/.dockerignore](backend/.dockerignore) | Excludes host `node_modules/`, `dist/`, `.env*`, test files, logs, and build caches from the backend Docker build context. |
| [frontend/Dockerfile](frontend/Dockerfile) | 3-stage multi-stage build (`deps` → `builder` → `runner`) using Next.js `output: 'standalone'`, build-time `NEXT_PUBLIC_*` args, `tini`, non-root `node` user, and `/` health check. |
| [frontend/.dockerignore](frontend/.dockerignore) | Excludes host `node_modules/`, `.next/`, `.env*`, logs, and `*.tsbuildinfo` from the frontend Docker build context. |
| [frontend/next.config.mjs](frontend/next.config.mjs) | Enables `output: 'standalone'` so the runtime container only includes the traced `server.js` bundle and `.next/static` assets. |
| [.env.example](.env.example) | Safe environment variable template without real secrets. |

---

## 4. Container Architecture & Service Communication

```text
Browser (Host)
  ├── http://localhost:3000  ──▶ kanban_frontend (Next.js standalone, port 3000)
  ├── http://localhost:4000/api/v1  ──▶ kanban_backend (NestJS REST + SSE, port 4000)
  └── ws://localhost:4000/socket.io ──▶ kanban_backend (Socket.IO Gateway)
                                           │
                                  [kanban_net bridge]
                                   ├──▶ kanban_postgres:5432 (private, volume: kanban_postgres_data)
                                   └──▶ kanban_redis:6379    (private, volume: kanban_redis_data)
```

- **Frontend (`kanban_frontend`)**: Runs Next.js standalone server on `0.0.0.0:3000` as non-root `node`. Client-side Axios (`api-client.ts`), SSE streaming (`ai-stream-client.ts`), and Socket.IO (`socket.ts`) read `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` inlined at build time (`http://localhost:4000/api/v1` and `http://localhost:4000`) so the user's browser connects directly to the backend container.
- **Backend (`kanban_backend`)**: Runs NestJS (`node dist/src/main`) under `tini` as non-root `node` on port `4000`. Uses `env_file` (`.env` and optional `backend/.env`) with Compose `environment` overrides pointing `POSTGRES_HOST=postgres`, `POSTGRES_PORT=5432`, `REDIS_HOST=redis`, and `REDIS_PORT=6379`.
  - Connects to PostgreSQL via TypeORM (`DatabaseModule`).
  - Connects to Redis via `ioredis` (`RedisModule`), BullMQ queues (`due-date`, `reports`, `automations`), and `@socket.io/redis-adapter` (`RedisIoAdapter`) for multi-instance Socket.IO Pub/Sub.
  - Exposes `GET /health` (`HealthController`) verifying both PostgreSQL and Redis liveness.
- **PostgreSQL (`kanban_postgres`) & Redis (`kanban_redis`)**: Expose ports `5432` and `6379` **only inside `kanban_net`** (`expose:` instead of `ports:`), keeping database and cache ports private and unexposed on the host/public interfaces.

---

## 5. Exact Commands for KanbanSync

> **Prerequisite**: Ensure `.env` exists in the repository root (`cp .env.example .env`) and Docker Desktop is running.

### Build Docker Images
```bash
docker compose build
```
Rebuild without cache (for example, after changing `NEXT_PUBLIC_*` build arguments):
```bash
docker compose build --no-cache
```

### Start All Containers
```bash
docker compose up -d
```
Build and start in one step:
```bash
docker compose up -d --build
```

### Check Container Status & Health
```bash
docker compose ps
```

### Stop Containers (Preserves Volumes & Data)
```bash
docker compose down
```
*(Or stop only the app containers while leaving PostgreSQL and Redis running:)*
```bash
docker compose stop frontend backend
```

### View Logs
All services:
```bash
docker compose logs -f
```
Specific service:
```bash
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f postgres
docker compose logs -f redis
```

### Restart Individual Application Containers
```bash
docker compose restart backend
docker compose restart frontend
```

### Rebuild After Code Changes
Rebuild and recreate only the changed service:
```bash
docker compose up -d --build backend
docker compose up -d --build frontend
```

### Run Database Migrations or Seed (Inside Backend Network)
```bash
docker compose exec backend npx typeorm -d dist/database/data-source.js migration:run
```

---

## 6. Accessing the Application Locally

- **Frontend Web App**: `http://localhost:3000`
- **Backend REST API**: `http://localhost:4000/api/v1`
- **Backend Health Probe**: `http://localhost:4000/health`
- **Swagger OpenAPI Docs**: `http://localhost:4000/api/docs`

---

## 7. Troubleshooting

1. **Docker daemon connection error (`open //./pipe/dockerDesktopLinuxEngine`)**:
   - Start **Docker Desktop** and wait until the engine reports ready (`docker info`).
2. **External volume not found (`volume kanban_postgres_data declared as external, but could not be found`)**:
   - On a brand-new host where those volumes do not exist yet, create them once before `docker compose up -d`:
     ```bash
     docker volume create kanban_postgres_data
     docker volume create kanban_redis_data
     ```
3. **Frontend still calling an old API/Socket URL**:
   - `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` are compiled into the Next.js bundle at build time. Rebuild the frontend image after updating them:
     ```bash
     docker compose build --no-cache frontend && docker compose up -d frontend
     ```
4. **Backend fails health check on startup**:
   - Inspect backend logs (`docker compose logs -f backend`) to verify PostgreSQL/Redis connectivity and `JWT_SECRET` / DB credentials in `.env`.
5. **Need temporary host access to PostgreSQL or Redis**:
   - Database and Redis ports are intentionally private to `kanban_net`. For temporary local GUI access (e.g., pgAdmin/DBeaver), create a local `docker-compose.override.yml` binding `127.0.0.1:5433:5432` and `127.0.0.1:6379:6379` (keep overrides untracked).
