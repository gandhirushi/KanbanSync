# KanbanSync — Manual AWS EC2 Production Deployment Guide

This guide walks you through deploying **KanbanSync** (Next.js 14 + NestJS 10 + PostgreSQL 16 + Redis 7 + Socket.IO) manually onto an **AWS EC2 Ubuntu** instance using **Docker Compose**, **Nginx**, and **Certbot (HTTPS)**.

> **Important**: Every step below is manual. Commands are explicitly labeled by where you run them:
> - **Local Windows PowerShell** (your development machine)
> - **AWS Console** (browser)
> - **EC2 Ubuntu Terminal** (over SSH)

---

## Phase 0: Pre-Deployment Code & Config Audit (Local Machine)

Before pushing to GitHub or deploying on EC2, fix these verified issues found in the current repository:

### 0.1 Pre-Deployment Fixes Applied (Verify Before Pushing)

1. **`typescript` moved to `backend/package.json` `dependencies`**:
   - `backend/src/project-summary/services/script-ast.service.ts` imports `typescript` at runtime, and `backend/Dockerfile` uses `npm ci --omit=dev`. Moving `"typescript"` into `dependencies` prevents `Cannot find module 'typescript'` on container startup.
2. **CORS, Socket.IO Origin List & `trust proxy` Configured**:
   - `backend/src/main.ts` now enables `app.set('trust proxy', 1)` so `RateLimiterGuard` tracks real client IPs behind Nginx, and strictly validates origins against comma-separated `CORS_ORIGIN` values in production.
   - `backend/src/redis/redis-io.adapter.ts` parses comma-separated `CORS_ORIGIN` values consistently for Socket.IO.
3. **Container Ports Bound to Loopback (`127.0.0.1`)**:
   - `docker-compose.yml` binds `127.0.0.1:4000:4000` and `127.0.0.1:3000:3000` so containers are only reachable through Nginx on EC2 (and via `localhost` in local dev), never exposed directly on public interfaces.

### 0.2 Remaining Deployment Characteristics to Keep in Mind

1. **Missing Initial Schema Migration for Fresh Production PostgreSQL**:
   - `backend/src/database/database.module.ts` sets `synchronize: false` when `NODE_ENV=production`.
   - `backend/src/database/migrations/` starts at `1700000000000-WorkspaceOwnershipAndMembers.ts` (which expects `"users"` to exist) and has no `CREATE TABLE` migration for `"users"`, `"boards"`, `"board_members"`, `"columns"`, `"tasks"`, `"task_assignees"`, `"comments"`, `"activity_logs"`, or `"notifications"`.
   - **How Phase 7 handles this**: On your first EC2 deployment with an empty PostgreSQL database, run TypeORM `schema:sync` once inside the `backend` container (or restore a `pg_dump`).
2. **External Volumes in `docker-compose.yml`**:
   - `kanban_postgres_data` and `kanban_redis_data` are `external: true`. Create them once with `docker volume create` before `docker compose up -d` (covered in Phase 7).
3. **Auth Cookies on Plain HTTP IP Testing**:
   - `backend/src/auth/auth.controller.ts` sets `secure: true` on cookies when `NODE_ENV=production`. Over plain `http://<EC2_PUBLIC_IP>`, browsers skip `Secure` cookies, so auth relies on `localStorage` + `Authorization: Bearer` headers and Socket.IO `auth.token` (already implemented in `frontend/src/lib/api-client.ts` and `socket.ts`). Full `Secure` cookies activate once you add a domain + HTTPS in Phase 9.
4. **Legacy/Optional Components**:
   - `backend/prisma/schema.prisma` is unused at runtime (TypeORM + `pg` is used).
   - `node:20-alpine` does not include `python3` or `git`; Python script sandbox and local Git codebase scanning are safely disabled unless explicitly added.

### 0.3 Commit and Push Local Changes to GitHub

- **Where**: Local Windows PowerShell (`d:\Office\kanban`)

```powershell
cd d:\Office\kanban
git status
git add .env.example backend/.dockerignore backend/Dockerfile backend/package.json backend/package-lock.json backend/src/main.ts backend/src/redis/redis-io.adapter.ts docker-compose.yml frontend/.dockerignore frontend/Dockerfile frontend/next.config.mjs DOCKER.md DEPLOYMENT.md
git commit -m "Prepare Docker production configuration for EC2 deployment"
git push origin main
```

- **Explanation**:
  - `git status` confirms only intended files are staged (never stage `.env`, `.env.local`, or `*.pem`).
  - `git push origin main` uploads your updated Dockerfiles, `docker-compose.yml`, and `next.config.mjs` (`output: 'standalone'`) so EC2 can pull them.
- **Expected output**: `main -> main` push confirmation from `github.com/gandhirushi/KanbanSync.git`.
- **Common errors & solutions**:
  - *Error*: `fatal: pathspec ... did not match any files` → Run `git status` to verify exact modified filenames.

---

## Phase 1: Verify AWS EC2 Instance Requirements

### 1.1 Check EC2 Details in AWS Console

- **Where**: **AWS Console** → **EC2** → **Instances** → Select your instance.
- **What to verify**:
  1. **Instance state**: Must be `Running`.
  2. **Operating system (AMI)**: Recommended **Ubuntu Server 24.04 LTS** or **Ubuntu 22.04 LTS** (`x86_64` or `arm64`; `node:20-alpine`, `postgres:16-alpine`, and `redis:7-alpine` support both).
  3. **Instance type**: Check vCPU and RAM (see sizing guidance below).
  4. **Public IPv4 address**: Note this IP (e.g., `54.x.x.x`). Consider attaching an **Elastic IP** so the IP does not change if you stop and start the instance.
  5. **Security group**: Click the **Security** tab to inspect inbound rules (configured in Phase 8).
  6. **Storage capacity (EBS)**: Click the **Storage** tab. Verify root volume (`/dev/sda1`) is **at least 20–30 GB** (`gp3`). Docker images (`node:20-alpine` multi-stage layers, `postgres:16-alpine`, `redis:7-alpine`), build caches, logs, and PostgreSQL data typically consume 8–15 GB quickly.
  7. **Key pair name**: Note the exact `.pem` key pair name assigned to the instance.

### 1.2 Check RAM, CPU, and Disk on EC2 (After SSH in Phase 2)

- **Where**: EC2 Ubuntu Terminal

```bash
lsb_release -a
nproc
free -h
df -h /
```

- **Explanation**:
  - `lsb_release -a`: Confirms Ubuntu version (needed for Docker apt repository setup).
  - `nproc`: Shows number of vCPUs.
  - `free -h`: Shows total and available RAM and swap.
  - `df -h /`: Shows available root disk space.
- **Expected output**: Ubuntu 22.04/24.04, `2` vCPUs, ~`2.0Gi`–`4.0Gi` RAM, and >`15G` free on `/`.

### 1.3 Suitable EC2 Sizing for KanbanSync (And Why)

Your stack runs **4 Docker containers simultaneously** (`kanban_postgres`, `kanban_redis`, `kanban_backend` with NestJS + BullMQ workers + Socket.IO, and `kanban_frontend` Next.js standalone) **plus** Nginx and Docker builds (`next build` and `tsc` / `nest build`):

| Instance Type | vCPU / RAM | Suitability | Explanation |
| :--- | :--- | :--- | :--- |
| **`t3.micro` / `t2.micro`** | 2 vCPU / 1 GB RAM | **Not suitable without swap (likely OOM)** | Next.js `npm run build` (`next build`) and NestJS `nest build` frequently spike above 1 GB RAM, causing the Linux OOM killer to freeze SSH or abort builds—especially while Postgres + Redis are running. |
| **`t3.small`** | 2 vCPU / 2 GB RAM | **Minimum viable (with 2 GB swap)** | Runs all 4 containers comfortably (~600–900 MB idle RAM). Adding a 2 GB swap file prevents OOM spikes during `docker compose build`. |
| **`t3.medium`** | 2 vCPU / 4 GB RAM | **Recommended for production** | Plenty of headroom for `next build` + `nest build`, PostgreSQL shared buffers, Redis AOF, BullMQ workers, and concurrent WebSocket connections without swapping. |

> **Only upgrade if needed**: If your current instance is `t3.micro` (1 GB RAM), either upgrade to `t3.small`/`t3.medium` **because `next build` + 4 running containers exceed 1 GB RAM**, or add a 2 GB swap file on EC2 and build carefully (though `t3.small` or `t3.medium` is strongly recommended for reliability).

---

## Phase 2: Connect to EC2 via SSH (Windows PowerShell)

### 2.1 Locate Your `.pem` Key

- **Where**: Local Windows File Explorer / PowerShell
- **What to do**: Locate the `.pem` private key you downloaded when creating the EC2 key pair (usually in `C:\Users\<YourWindowsUser>\Downloads\your-key.pem`). Move it to a safe folder such as `C:\Users\<YourWindowsUser>\.ssh\kanbansync-ec2.pem`.

### 2.2 Set Strict Windows Permissions on the `.pem` Key

OpenSSH on Windows refuses to use a private key if other Windows users or groups have read access.

- **Where**: Local Windows PowerShell

```powershell
mkdir "$env:USERPROFILE\.ssh" -Force
Move-Item "$env:USERPROFILE\Downloads\<YOUR_KEY_NAME>.pem" "$env:USERPROFILE\.ssh\kanbansync-ec2.pem"

icacls "$env:USERPROFILE\.ssh\kanbansync-ec2.pem" /inheritance:r
icacls "$env:USERPROFILE\.ssh\kanbansync-ec2.pem" /grant:r "$($env:USERNAME):(R)"
```

- **Explanation**:
  - `mkdir ... -Force`: Ensures the `.ssh` directory exists.
  - `Move-Item`: Moves your `.pem` out of `Downloads` into `.ssh`.
  - `icacls ... /inheritance:r`: Removes inherited permissions from parent folders (equivalent to `chmod 400` on Linux).
  - `icacls ... /grant:r "$($env:USERNAME):(R)"`: Grants read-only permission exclusively to your Windows user.
- **Expected output**: `Successfully processed 1 files; Failed processing 0 files` for both `icacls` commands.

### 2.3 Connect to EC2 Over SSH

- **Where**: Local Windows PowerShell

```powershell
ssh -i "$env:USERPROFILE\.ssh\kanbansync-ec2.pem" ubuntu@<EC2_PUBLIC_IP>
```

*(Note: Standard Ubuntu EC2 AMIs use the username `ubuntu`. If you chose Amazon Linux, the user is `ec2-user`, though this guide assumes Ubuntu.)*

- **Explanation**:
  - `-i`: Points OpenSSH to your private key file.
  - `ubuntu@<EC2_PUBLIC_IP>`: Logs into the `ubuntu` user on your EC2 public IPv4 address.
- **Expected output**: First time, type `yes` to trust the host fingerprint. You will then see the `ubuntu@ip-...:~$` prompt.
- **Common errors & solutions**:
  - *`Permissions for '...pem' are too open`*: Re-run the two `icacls` commands in step 2.2.
  - *`Connection timed out`*: AWS Security Group is blocking port `22` from your current IP (see Phase 8), or you used a private IP instead of the Public IPv4 address.
  - *`Permission denied (publickey)`*: Wrong `.pem` file for that instance, or wrong username (`ubuntu` vs `ec2-user`).

### 2.4 Update Ubuntu Packages & Check Pre-installed Tools

- **Where**: **EC2 Ubuntu Terminal**

```bash
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y ca-certificates curl gnupg git ufw
node -v 2>/dev/null || echo "Node not installed on host (not required when using Docker)"
docker --version 2>/dev/null || echo "Docker not installed yet"
```

- **Explanation**:
  - `apt-get update && apt-get upgrade -y`: Updates package index and applies security patches.
  - `ca-certificates curl gnupg git`: Prerequisites for Docker's official APT repository and cloning GitHub.
  - `node -v` / `docker --version`: Checks if anything is already installed. (Host Node.js is **not** required because `backend` and `frontend` run inside `node:20-alpine` Docker containers.)
- **Expected output**: Clean apt upgrade completion; `git` version installed; Docker status printed.

---

## Phase 3: Install Docker Engine & Docker Compose Plugin on EC2

Install Docker from Docker's official repository (not Ubuntu's outdated `docker.io` package) so you get modern `docker compose` v2 (`docker compose`, without a hyphen).

- **Where**: **EC2 Ubuntu Terminal**

### 3.1 Add Docker's Official GPG Key and Repository

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

- **Explanation**:
  - Creates `/etc/apt/keyrings`, imports Docker's signing key, and registers the official Docker apt source matching your Ubuntu release and CPU architecture (`amd64` or `arm64`).

### 3.2 Install Docker Engine and Compose Plugin

```bash
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

- **Explanation**: Installs Docker Engine (`docker-ce`), CLI, `containerd`, Buildx (used by multi-stage Docker builds), and `docker compose` v2 plugin.

### 3.3 Start, Enable, and Configure Non-Root Docker Permissions

```bash
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
newgrp docker
```

- **Explanation**:
  - `systemctl enable --now docker`: Starts Docker immediately and ensures it auto-starts on EC2 reboot.
  - `usermod -aG docker $USER`: Adds `ubuntu` to the `docker` group so you do not need `sudo` for every `docker` command.
  - `newgrp docker`: Activates the new group in your current SSH session (or you can log out and reconnect via SSH).

### 3.4 Verify Docker & Docker Compose

```bash
docker --version
docker compose version
docker run --rm hello-world
```

- **Expected output**:
  - `Docker version 27.x.x` (or newer)
  - `Docker Compose version v2.x.x`
  - `Hello from Docker!` message.
- **Common errors & solutions**:
  - *`permission denied while trying to connect to the Docker daemon socket`*: Run `newgrp docker` or exit SSH and reconnect so group membership reloads.

---

## Phase 4: Connect GitHub Repository on EC2

Repository URL: `https://github.com/gandhirushi/KanbanSync`

Choose **Option A (SSH Deploy Key — recommended for private repos & cleanest security)** or **Option B (HTTPS — simplest if the repository is public)**.

- **Where**: **EC2 Ubuntu Terminal**

### Option A: SSH Authentication (Recommended)

1. **Generate an ED25519 SSH key on EC2**:
```bash
ssh-keygen -t ed25519 -C "kanbansync-ec2-deploy" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```
   - **Explanation**: Creates a dedicated EC2 SSH keypair (`id_ed25519` private key stays on EC2; `id_ed25519.pub` is safe to add to GitHub).
2. **Add the public key to GitHub**:
   - Copy the single `ssh-ed25519 ...` line printed by `cat`.
   - In GitHub (`https://github.com/gandhirushi/KanbanSync`), go to **Settings → Deploy keys → Add deploy key** (or your GitHub account **Settings → SSH and GPG keys**).
   - Paste the public key, name it `EC2 Production`, and leave **"Allow write access" unchecked** (EC2 only needs read/pull access).
3. **Test SSH connectivity and clone**:
```bash
ssh -T git@github.com
mkdir -p ~/apps && cd ~/apps
git clone git@github.com:gandhirushi/KanbanSync.git
cd ~/apps/KanbanSync
```
   - **Expected output**: `Hi gandhirushi/KanbanSync! You've successfully authenticated...` followed by cloning into `~/apps/KanbanSync`.

### Option B: HTTPS (Public Repo or Fine-Grained PAT)

```bash
mkdir -p ~/apps && cd ~/apps
git clone https://github.com/gandhirushi/KanbanSync.git
cd ~/apps/KanbanSync
```
*(If the repository is private and you use HTTPS, use a read-only GitHub Personal Access Token instead of your password when prompted, or switch to Option A.)*

### Pulling Future Changes

```bash
cd ~/apps/KanbanSync
git pull origin main
```

- **Common errors & solutions**:
  - *`Permission denied (publickey)`*: Confirm the public key added on GitHub matches `cat ~/.ssh/id_ed25519.pub` on EC2, and that you cloned `git@github.com:gandhirushi/KanbanSync.git`.

---

## Phase 5: Configure AWS Security Groups

Configure firewall rules **before** exposing Nginx or starting tests.

- **Where**: **AWS Console** → **EC2** → **Instances** → select your instance → **Security** tab → click your **Security Group** → **Edit inbound rules**.

### Required Inbound Rules

| Type | Protocol | Port Range | Source | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **SSH** | TCP | `22` | **My IP** (e.g. `<YOUR_HOME_OR_OFFICE_IP>/32`) | Restricts SSH access strictly to your IP address. |
| **HTTP** | TCP | `80` | `0.0.0.0/0` (Anywhere IPv4) | Required for Nginx web traffic, initial IP testing, and Let's Encrypt ACME verification. |
| **HTTPS** | TCP | `443` | `0.0.0.0/0` (Anywhere IPv4) | Required for encrypted production traffic (`https://`). |

### Ports You MUST NOT Expose Publicly

- **Do NOT open `5432` (PostgreSQL)**: `docker-compose.yml` uses `expose: "5432"` on the internal `kanban_net` bridge only.
- **Do NOT open `6379` (Redis)**: `docker-compose.yml` uses `expose: "6379"` on `kanban_net` only.
- **Do NOT open `3000` or `4000` in production**: Nginx proxies `/` → `3000` and `/api` + `/socket.io` → `4000` locally on EC2 (`127.0.0.1`), so users never hit backend/frontend container ports directly.

> **Tip**: If your home ISP changes your IP address later and SSH times out, return to **Edit inbound rules** and update the SSH rule's **My IP** value.

---

## Phase 6: Configure Production Environment Variables

### 6.1 Browser URLs vs. Docker Internal Service URLs

Understanding this distinction prevents 90% of Docker deployment bugs:

| Traffic Path | Who Makes the Request? | Hostname Used | Example |
| :--- | :--- | :--- | :--- |
| **Frontend → Backend REST/SSE & Socket.IO** (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`) | **The user's web browser** (running on their laptop/phone) | **Public Domain or EC2 Public IP** (via Nginx on port 80/443) | `https://yourdomain.com/api/v1` and `https://yourdomain.com` |
| **Backend → PostgreSQL & Redis** (`POSTGRES_HOST`, `REDIS_HOST`) | **NestJS inside `kanban_backend` container** | **Docker Compose service names** on `kanban_net` | `postgres:5432` and `redis:6379` |
| **Nginx → Frontend & Backend** | **Nginx on the EC2 host** | **Loopback** (`127.0.0.1`) | `127.0.0.1:3000` and `127.0.0.1:4000` |

> **Why `NEXT_PUBLIC_*` cannot use `http://backend:4000`**: `backend` only resolves inside Docker's internal network. Your users' browsers do not live inside Docker; they must reach the API through Nginx using your public domain or EC2 public IP.

> **Build-time baking warning**: `frontend/Dockerfile` bakes `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` into JavaScript bundles during `npm run build` (`docker compose build`). Never leave `NEXT_PUBLIC_SOCKET_URL` blank (`""`), because `frontend/src/lib/socket.ts` falls back to `'http://localhost:4000'` when empty.

### 6.2 Generate Strong Production Secrets on EC2

- **Where**: **EC2 Ubuntu Terminal** (`~/apps/KanbanSync`)

```bash
cd ~/apps/KanbanSync
echo "JWT_SECRET=$(openssl rand -hex 32)"
echo "JWT_REFRESH_SECRET=$(openssl rand -hex 32)"
echo "POSTGRES_PASSWORD=$(openssl rand -hex 20)"
```

- **Explanation**: Generates 64-character hex JWT secrets (exceeding the 32+ char requirement) and an alphanumeric 40-character PostgreSQL password (safe for `DATABASE_URL` without URL-encoding issues).

### 6.3 Create the Production `.env` File

- **Where**: **EC2 Ubuntu Terminal** (`~/apps/KanbanSync`)

```bash
cp .env.example .env
chmod 600 .env
nano .env
```

- **Explanation**: Copies the template, restricts file permissions so only `ubuntu` can read it (`chmod 600`), and opens `nano` for editing.

Set these values in `.env` (replace placeholders; **never commit `.env` to Git**):

```dotenv
# ==============================================================================
# Production Environment - KanbanSync
# ==============================================================================
NODE_ENV=production
PORT=4000

# PostgreSQL (docker-compose.yml automatically overrides POSTGRES_HOST=postgres and POSTGRES_PORT=5432 inside backend)
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_USER=kanban_user
POSTGRES_PASSWORD=<PASTE_GENERATED_POSTGRES_PASSWORD>
POSTGRES_DB=kanban_db
DATABASE_URL=postgresql://kanban_user:<PASTE_GENERATED_POSTGRES_PASSWORD>@postgres:5432/kanban_db

# Redis (docker-compose.yml automatically overrides REDIS_HOST=redis and REDIS_PORT=6379)
# Leave REDIS_PASSWORD empty unless you also add --requirepass to the redis service in docker-compose.yml
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=

# JWT Secrets (MUST replace defaults!)
JWT_SECRET=<PASTE_GENERATED_JWT_SECRET>
JWT_EXPIRATION=15m
JWT_REFRESH_SECRET=<PASTE_GENERATED_JWT_REFRESH_SECRET>
JWT_REFRESH_EXPIRATION=7d

# CORS & Public Frontend URLs (configured for EC2 Public IP testing)
CORS_ORIGIN=http://<EC2_PUBLIC_IP>
NEXT_PUBLIC_API_URL=http://<EC2_PUBLIC_IP>/api/v1
NEXT_PUBLIC_SOCKET_URL=http://<EC2_PUBLIC_IP>

# --- Later, when you switch to a domain + HTTPS, update these 3 lines and rebuild frontend ---
# CORS_ORIGIN=https://<YOUR_DOMAIN>
# NEXT_PUBLIC_API_URL=https://<YOUR_DOMAIN>/api/v1
# NEXT_PUBLIC_SOCKET_URL=https://<YOUR_DOMAIN>

# Scheduler & Timezone
APP_TIMEZONE=UTC
DUE_DATE_CHECK_CRON=*/15 * * * *
DUE_DATE_SCHEDULER_ENABLED=true

# Optional SMTP (leave blank if not sending report emails yet)
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="KanbanSync Reports <no-reply@yourdomain.com>"

# Optional AI Assistant Keys (backend-only; keep secret)
AI_PROVIDER=auto
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
OPENAI_BASE_URL=https://api.openai.com/v1
AI_TIMEOUT_MS=25000
AI_MAX_TOKENS=3000
TAVILY_API_KEY=
AI_WEB_SEARCH_ENABLED=true
AI_CHAT_MAX_HISTORY=20
AI_DAILY_USER_TOKEN_LIMIT=150000

# Local Codebase Analysis (leave blank in production unless mounting a repo inside container)
CODEBASE_ALLOWED_ROOTS=
CODEBASE_MAX_FILES=4000
CODEBASE_MAX_SNAPSHOT_FILE_BYTES=204800
CODEBASE_MAX_DIFF_BYTES=51200
CODEBASE_GIT_TIMEOUT_MS=10000
CODEBASE_SNAPSHOT_RETENTION_DAYS=60
```

Save in `nano`: press `Ctrl+O`, `Enter`, then `Ctrl+X`.

---

## Phase 7: Deploy Using Docker Compose

- **Where**: **EC2 Ubuntu Terminal** (`~/apps/KanbanSync`)

### 7.1 Create the External Persistent Volumes (First-Time Setup Only)

Because `docker-compose.yml` declares `kanban_postgres_data` and `kanban_redis_data` as `external: true`, create them once before starting Compose:

```bash
cd ~/apps/KanbanSync
docker volume create kanban_postgres_data
docker volume create kanban_redis_data
docker volume ls
```

- **Explanation**: Creates named Docker volumes on `/var/lib/docker/volumes/` so database and Redis data survive container rebuilds and `docker compose down`.
- **Expected output**: Both `kanban_postgres_data` and `kanban_redis_data` listed.

### 7.2 Validate Resolved Docker Compose Configuration

```bash
docker compose config
```

- **Explanation**: Parses `docker-compose.yml` + `.env` and prints the resolved configuration without starting containers. Verify `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, and `CORS_ORIGIN` match your domain/IP (and not `localhost`).
- **Common errors & solutions**:
  - *`variable is not set`*: Ensure `.env` is in `~/apps/KanbanSync/.env`.

### 7.3 Build Images and Start All Containers

```bash
docker compose up -d --build
```

- **Explanation**:
  - Builds `kanbansync-backend:latest` (compiling NestJS `src/` into `dist/main.js`) and `kanbansync-frontend:latest` (compiling Next.js standalone with your production `NEXT_PUBLIC_*` build args).
  - Starts `kanban_postgres` and `kanban_redis` first, waits for their healthchecks, then starts `kanban_backend`, waits for `/health`, and starts `kanban_frontend`.
  - Reuses the single `postgres` and `redis` containers defined in `docker-compose.yml` (no duplicate databases).
- **Expected output**: All 4 containers (`kanban_postgres`, `kanban_redis`, `kanban_backend`, `kanban_frontend`) created and `Started`/`Healthy`.

### 7.4 Check Container Status and Logs

```bash
docker compose ps
docker compose logs -f --tail=100
```

*(Press `Ctrl+C` to exit `logs -f`.)*

- **Expected output**:
  - `kanban_postgres`: `Up ... (healthy)`
  - `kanban_redis`: `Up ... (healthy)`
  - `kanban_backend`: `Up ... (healthy)` with log lines showing `Connected Socket.IO Redis adapter`, `Socket.IO Gateway initialized`, and `Kanban API Server running on: http://localhost:4000/api/v1`.
  - `kanban_frontend`: `Up ... (healthy)` with Next.js `Ready in ...ms`.

### 7.5 Initialize Production Database Schema (First Deployment Only)

Because `NODE_ENV=production` disables `synchronize` and core tables (`users`, `boards`, `tasks`, etc.) do not yet have an initial migration file in `backend/src/database/migrations/`:

```bash
docker compose exec backend npx typeorm -d dist/database/data-source.js schema:sync
```

- **Explanation**: Runs TypeORM `schema:sync` once against the fresh `kanban_db` PostgreSQL database inside `kanban_net` to create all 19 entity tables, indexes, and foreign keys.
- **Optional — Verify tables were created**:

```bash
docker compose exec postgres psql -U kanban_user -d kanban_db -c "\dt"
```

- **Expected output**: Lists tables including `users`, `workspaces`, `workspace_members`, `boards`, `board_members`, `columns`, `tasks`, `task_assignees`, `comments`, `activity_logs`, `notifications`, `automations`, `ai_conversations`, `report_snapshots`, etc.

### 7.6 Verify Local Container Endpoints on EC2

```bash
curl -i http://127.0.0.1:4000/health
curl -I http://127.0.0.1:3000/
```

- **Expected output**:
  - `/health` returns `HTTP/1.1 200 OK` with `"status":"ok"` and both `database` and `redis` `"up"`.
  - `http://127.0.0.1:3000/` returns `HTTP/1.1 200 OK`.

- **Common errors & solutions**:
  - *`kanban_backend` exits with `Cannot find module 'typescript'`*: Phase 0.1 item 1 was not applied (`typescript` must be in `backend/package.json` `dependencies`).
  - *`external volume "kanban_postgres_data" not found`*: Run `docker volume create kanban_postgres_data` and `docker volume create kanban_redis_data`.
  - *`next build` hangs / EC2 freezes*: Out of memory on `t3.micro` (1 GB RAM). Add swap or upgrade to `t3.small`/`t3.medium`.

---

## Phase 8: Configure Nginx Reverse Proxy on EC2

Verified backend route prefixes from `backend/src/main.ts` and `backend/src/websocket/board.gateway.ts`:
- Next.js Frontend: `/` → `http://127.0.0.1:3000`
- NestJS REST & SSE API: `/api/v1/...` (and Swagger at `/api/docs`) → `/api` proxied to `http://127.0.0.1:4000`
- NestJS Health Probe: `/health` → proxied to `http://127.0.0.1:4000`
- NestJS Socket.IO Gateway: `/socket.io/` → proxied to `http://127.0.0.1:4000` with WebSocket upgrade headers

### 8.1 Install Nginx

- **Where**: **EC2 Ubuntu Terminal**

```bash
sudo apt-get install -y nginx
sudo systemctl enable --now nginx
```

### 8.2 Create the KanbanSync Nginx Server Block

```bash
sudo nano /etc/nginx/sites-available/kanbansync
```

Paste the following configuration (replace `<YOUR_DOMAIN_OR_EC2_IP>` with your domain name like `app.example.com`, **or** your EC2 Public IPv4 address if testing without a domain):

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name <YOUR_DOMAIN_OR_EC2_IP>;

    # Increase max body size if needed for JSON/AI payloads
    client_max_body_size 10M;

    # 1. NestJS REST API & SSE AI Streaming (/api/v1/... and /api/docs)
    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Required for AI Assistant SSE streaming (/api/v1/ai-assistant/.../stream)
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }

    # 2. NestJS Health Probe
    location = /health {
        proxy_pass http://127.0.0.1:4000/health;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 3. NestJS Socket.IO Gateway (WebSockets + long-polling fallback)
    location /socket.io/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Prevent idle WebSocket disconnects
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    # 4. Next.js Frontend (all other routes)
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> **Note**: Do **not** put a trailing slash on `proxy_pass http://127.0.0.1:4000;` inside `location /api/` or `location /socket.io/`. Keeping `proxy_pass` without a URI path preserves the full `/api/v1/...` and `/socket.io/...` paths expected by NestJS.

### 8.3 Enable the Site, Test Configuration, and Restart Nginx

```bash
sudo ln -sf /etc/nginx/sites-available/kanbansync /etc/nginx/sites-enabled/kanbansync
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

- **Explanation**:
  - Enables `kanbansync` and removes Nginx's default welcome site.
  - `nginx -t` validates syntax before restarting.
  - `systemctl restart nginx` applies the reverse proxy.
- **Expected output**:
  - `nginx: the configuration file /etc/nginx/nginx.conf syntax is ok`
  - `nginx: configuration file /etc/nginx/nginx.conf test is successful`
- **Common errors & solutions**:
  - *`502 Bad Gateway` when opening browser*: `kanban_frontend` or `kanban_backend` is not running or listening on `3000`/`4000`. Run `docker compose ps` and `docker compose logs -f`.

---

## Phase 9: Configure Domain and HTTPS (Or Test via Public IP)

### Option A: Initial Testing Without a Domain (EC2 Public IP)

If you do not have a domain yet:
1. Ensure `.env` uses `http://<EC2_PUBLIC_IP>` for `CORS_ORIGIN`, `NEXT_PUBLIC_SOCKET_URL`, and `http://<EC2_PUBLIC_IP>/api/v1` for `NEXT_PUBLIC_API_URL` (and rebuild frontend if you changed `.env`: `docker compose build --no-cache frontend && docker compose up -d frontend`).
2. Open `http://<EC2_PUBLIC_IP>` in your browser.
3. **Important limitation**: Let's Encrypt SSL certificates cannot be issued for raw IP addresses. Over plain `http://`, JWT auth works via `localStorage` + `Authorization: Bearer` headers, while `Secure` cookies are skipped by browsers until you switch to `https://`.

### Option B: Production Domain + Free Let's Encrypt HTTPS (Recommended)

#### 9.1 Point Your Domain to EC2

- **Where**: Your DNS provider (Route 53, Cloudflare, Namecheap, GoDaddy, etc.)
- **What to do**: Create an **A record**:
  - **Host / Name**: `@` (for root `yourdomain.com`) or `app` (for `app.yourdomain.com`)
  - **Type**: `A`
  - **Value**: `<EC2_PUBLIC_IP>`
  - **TTL**: `300` (5 minutes)
- Wait until DNS resolves from your local machine or EC2 (`dig +short <YOUR_DOMAIN>` returns `<EC2_PUBLIC_IP>`).

#### 9.2 Install Certbot and Issue SSL Certificate

- **Where**: **EC2 Ubuntu Terminal**

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d <YOUR_DOMAIN>
```

- **Explanation**:
  - Installs Certbot and its Nginx plugin.
  - Validates domain ownership via HTTP port `80`, installs TLS certificates from Let's Encrypt, configures HTTPS on port `443`, and sets up automatic HTTP → HTTPS redirection.
- **Prompts during `certbot`**:
  - Enter your email address for renewal notices.
  - Agree to Terms of Service.
  - When asked about redirecting HTTP to HTTPS, choose **Redirect** (standard option `2`).
- **Expected output**: `Successfully received certificate.` and `Congratulations! You have successfully enabled HTTPS on https://<YOUR_DOMAIN>`.

#### 9.3 Verify Auto-Renewal and SSL

```bash
sudo certbot renew --dry-run
curl -I https://<YOUR_DOMAIN>/health
```

- **Expected output**:
  - `certbot renew --dry-run` reports all simulated renewals succeeded.
  - `curl -I https://<YOUR_DOMAIN>/health` returns `HTTP/2 200` (or `HTTP/1.1 200`).
  - Also confirm `.env` has `https://<YOUR_DOMAIN>` URLs and rebuild `frontend` if you switched from HTTP IP to HTTPS domain:
    ```bash
    cd ~/apps/KanbanSync
    docker compose build --no-cache frontend && docker compose up -d frontend
    ```

---

## Phase 10: Production Verification Checklist

Run these checks manually after completing Phases 7–9:

1. **Frontend loads**: Open `https://<YOUR_DOMAIN>` (or `http://<EC2_PUBLIC_IP>`) → Landing/login page renders cleanly with no mixed-content or JS console errors.
2. **Backend Health & DB + Redis check**:
   ```bash
   curl -s https://<YOUR_DOMAIN>/health
   ```
   Confirm `"status":"ok"` and both `"database":{"status":"up"}` and `"redis":{"status":"up"}`.
3. **Auth (Register / Login / Refresh)**:
   - Register a new user and log in via the UI.
   - Check browser DevTools → **Network**: `/api/v1/auth/login` returns `200`, and `/api/v1/users/me` returns `200`.
   - Over HTTPS, inspect `Application → Cookies` to confirm `access_token` and `refresh_token` cookies are set with `HttpOnly` and `Secure`.
4. **Socket.IO WebSocket Connection**:
   - Open DevTools → **Network → WS** filter.
   - Confirm a `101 Switching Protocols` request to `wss://<YOUR_DOMAIN>/socket.io/?EIO=4&transport=websocket`.
5. **Real-Time Kanban Updates**:
   - Open the same board in two separate browser windows (or normal + incognito with two accounts).
   - Create/move a task in Window A → verify Window B updates immediately without page refresh, and active presence avatars appear.
6. **PostgreSQL Data Persistence Across Restarts**:
   ```bash
   cd ~/apps/KanbanSync
   docker compose restart backend frontend
   ```
   Refresh the browser and confirm your user, workspaces, boards, and tasks still exist.
7. **Auto-Restart Policy Verification**:
   ```bash
   docker compose ps
   ```
   All 4 containers have `restart: unless-stopped` in `docker-compose.yml`, so rebooting EC2 (`sudo reboot`) will automatically bring them back up.
8. **Clean Logs Check**:
   ```bash
   docker compose logs --tail=100 backend
   docker compose logs --tail=100 frontend
   ```
   Confirm there are no unhandled exceptions, Redis `ECONNREFUSED`, or TypeORM connection errors.

---

## Phase 11: Future Updates, Migrations & Maintenance

### 11.1 Deploying Code Updates Safely (Without Losing Data)

- **Where**: **EC2 Ubuntu Terminal** (`~/apps/KanbanSync`)

```bash
cd ~/apps/KanbanSync
git pull origin main
docker compose up -d --build
docker compose ps
docker compose logs -f --tail=50
```

*(If `NEXT_PUBLIC_*` in `.env` changed, run `docker compose build --no-cache frontend && docker compose up -d frontend`.)*

### 11.2 Safe Container Restarts (Never Wipe Volumes)

- **Safe** (preserves `kanban_postgres_data` and `kanban_redis_data`):
  ```bash
  docker compose restart backend frontend
  # OR stop and recreate containers:
  docker compose down
  docker compose up -d
  ```
- **DANGER — NEVER run `docker compose down -v`** in production if volumes are not external, and never run `docker volume rm kanban_postgres_data`.

### 11.3 Database Migration Procedure

When you add new TypeORM migrations in `backend/src/database/migrations/` and push them:

```bash
cd ~/apps/KanbanSync
git pull origin main
docker compose up -d --build backend
docker compose exec backend npx typeorm -d dist/database/data-source.js migration:run
```

*(Note: If you initialized the first DB with `schema:sync` in Phase 7.5, remember to check `migrations` table state before running legacy migrations so old `ALTER TABLE` scripts do not re-run on already-synced tables; for clean ongoing migrations, generate a fresh baseline migration in dev and mark it executed once.)*

### 11.4 Database & Redis Backup Strategy

Create regular PostgreSQL backups before any migration or upgrade:

```bash
mkdir -p ~/backups
docker compose exec -T postgres pg_dump -U kanban_user -d kanban_db | gzip > ~/backups/kanban_db_$(date +%F_%H%M).sql.gz
ls -lh ~/backups/
```

To restore from a backup if ever needed:

```bash
gunzip -c ~/backups/<BACKUP_FILE>.sql.gz | docker compose exec -T postgres psql -U kanban_user -d kanban_db
```

### 11.5 Log Monitoring & Disk Cleanup

```bash
# Live logs
docker compose logs -f backend

# Check Docker disk usage
docker system df

# Safely remove unused dangling images/build cache (NEVER touches running volumes)
docker image prune -f
docker builder prune -f
```
