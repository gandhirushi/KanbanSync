# KanbanSync — Production AWS EC2 Deployment & Maintenance Guide

This document reflects the production deployment of **KanbanSync** on AWS EC2 (**Amazon Linux 2023**).

---

## 1. Deployed Architecture & Server Details

- **Public IPv4**: `<EC2_PUBLIC_IP>`
- **OS**: Amazon Linux 2023 (`x86_64`)
- **Hardware**: 2 vCPUs, 913 MiB RAM + 1.5 GiB `/swapfile`, 8.0 GiB EBS root volume
- **SSH User & Key**: `ec2-user` using `<PATH_TO_KEY_PAIR>\<KEY_NAME>.pem`
- **Repository**: `https://github.com/gandhirushi/KanbanSync.git`
- **EC2 Deployment Directory**: `/home/ec2-user/apps/KanbanSync`
- **Runtime Versions**:
  - Docker Engine `25.0.14`
  - Docker Compose `v5.8.1` (`/usr/local/lib/docker/cli-plugins/docker-compose`)
  - Docker Buildx (`/usr/local/lib/docker/cli-plugins/docker-buildx`)
  - Git `2.50.1`
  - Nginx `1.30.8`

### Service & Port Routing

```text
Browser
  ├── http://<EC2_PUBLIC_IP>/           ──▶ Nginx (:80) ──▶ kanban_frontend (127.0.0.1:3000)
  ├── http://<EC2_PUBLIC_IP>/api/v1/... ──▶ Nginx (:80) ──▶ kanban_backend  (127.0.0.1:4000)
  ├── http://<EC2_PUBLIC_IP>/api/docs   ──▶ Nginx (:80) ──▶ kanban_backend  (127.0.0.1:4000)
  ├── http://<EC2_PUBLIC_IP>/health     ──▶ Nginx (:80) ──▶ kanban_backend  (127.0.0.1:4000/health)
  └── ws://<EC2_PUBLIC_IP>/socket.io/   ──▶ Nginx (:80) ──▶ kanban_backend  (127.0.0.1:4000)
                                                               │
                                                      [kanban_net bridge]
                                                       ├──▶ kanban_postgres:5432 (volume: kanban_postgres_data)
                                                       └──▶ kanban_redis:6379    (volume: kanban_redis_data)
```

---

## 2. Production Configuration Files on EC2

- **Environment File**: `/home/ec2-user/apps/KanbanSync/.env` (`chmod 600`, untracked, contains generated `POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `http://<EC2_PUBLIC_IP>` public URLs).
- **Nginx Main Config**: `/etc/nginx/nginx.conf` (default server block removed; backup saved at `/etc/nginx/nginx.conf.bak`).
- **Nginx Site Config**: `/etc/nginx/conf.d/kanbansync.conf` (listens on `:80`, proxies `/api/`, `/health`, `/socket.io/` with WebSocket upgrade + 3600s timeouts, and `/` to Next.js).
- **Swap Persistence**: `/swapfile` (1.5 GiB) registered in `/etc/fstab`.
- **Docker Volumes** (`external: true` in `docker-compose.yml`):
  - `kanban_postgres_data` (PostgreSQL 16 data)
  - `kanban_redis_data` (Redis 7 AOF data)

---

## 3. Daily Operations Commands

Connect to EC2 from Windows PowerShell:

```powershell
ssh -i "$env:USERPROFILE\.ssh\<KEY_NAME>.pem" ec2-user@<EC2_PUBLIC_IP>
```

Run these inside `/home/ec2-user/apps/KanbanSync` on EC2:

```bash
cd /home/ec2-user/apps/KanbanSync

# Check container status & health
docker compose ps

# Start all containers
docker compose up -d

# Stop containers (preserves volumes & database data)
docker compose stop

# Restart application containers
docker compose restart backend frontend

# View live logs
docker compose logs -f --tail=100
docker compose logs -f backend
docker compose logs -f frontend
```

> **Warning**: Never run `docker volume rm kanban_postgres_data` or delete `/var/lib/docker/volumes/kanban_postgres_data`.

---

## 4. Future Updates & Redeployment Procedure

Because the instance has **913 MiB RAM + 1.5 GiB swap** and an **8.0 GiB disk**, follow this memory- and disk-safe sequence when pulling new code from GitHub:

### Step 1: Push Changes from Local Windows Machine

```powershell
cd d:\Office\kanban
git status
git add <changed-files>
git commit -m "Describe your change"
git push origin main
```

### Step 2: Pull & Rebuild Safely on EC2

```bash
cd /home/ec2-user/apps/KanbanSync
git pull origin main

# Optional: free ~100 MB RAM during build (volumes stay intact)
docker compose stop postgres redis

# Build one image at a time and prune intermediate cache to preserve the 8 GB disk
docker compose build backend
docker builder prune -af
docker compose build frontend
docker builder prune -af

# Start all containers
docker compose up -d
docker compose ps
```

*(If you changed `NEXT_PUBLIC_API_URL` or `NEXT_PUBLIC_SOCKET_URL` in `.env`, rebuild frontend with `--no-cache`: `docker compose build --no-cache frontend && docker compose up -d frontend`.)*

---

## 5. Database Migrations & Backups

### Back Up PostgreSQL (Always Run Before Schema Changes)

```bash
mkdir -p /home/ec2-user/backups
cd /home/ec2-user/apps/KanbanSync
docker compose exec -T postgres pg_dump -U kanban_user -d kanban_db | gzip > /home/ec2-user/backups/kanban_db_$(date +%F_%H%M).sql.gz
ls -lh /home/ec2-user/backups/
```

### Restore PostgreSQL Backup

```bash
gunzip -c /home/ec2-user/backups/<BACKUP_FILE>.sql.gz | docker compose exec -T postgres psql -U kanban_user -d kanban_db
```

### Run TypeORM Migrations

```bash
cd /home/ec2-user/apps/KanbanSync
docker compose exec backend npx typeorm -d dist/database/data-source.js migration:run
```

*(Note: Initial tables were synchronized using `schema:sync` because `backend/src/database/migrations/` did not contain a baseline `CREATE TABLE` migration for core tables. Before introducing future incremental migrations, verify `migrations` table state on a staging DB or generate a fresh baseline migration.)*

---

## 6. Nginx & HTTPS (When You Add a Domain)

### Test and Restart Nginx

```bash
sudo nginx -t
sudo systemctl restart nginx
sudo systemctl status nginx
```

### Enable HTTPS Later with a Domain Name

Right now the app runs over `http://<EC2_PUBLIC_IP>` (Let's Encrypt certificates cannot be issued for raw IP addresses). Once you have a domain:
1. Create an **A record** pointing `<YOUR_DOMAIN>` → `<EC2_PUBLIC_IP>`.
2. Update `server_name` in `/etc/nginx/conf.d/kanbansync.conf` to `<YOUR_DOMAIN>`, then test and reload Nginx (`sudo nginx -t && sudo systemctl reload nginx`).
3. Install Certbot on Amazon Linux 2023 and issue an SSL certificate:
   ```bash
   sudo dnf install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d <YOUR_DOMAIN>
   ```
4. Update `CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`, and `NEXT_PUBLIC_SOCKET_URL` in `/home/ec2-user/apps/KanbanSync/.env` to `https://<YOUR_DOMAIN>` and rebuild/restart:
   ```bash
   cd /home/ec2-user/apps/KanbanSync
   docker compose build --no-cache frontend
   docker builder prune -af
   docker compose up -d
   ```

---

## 7. Troubleshooting & Recovery

- **502 Bad Gateway**: Check `docker compose ps` and `docker compose logs --tail=50 backend frontend`; confirm `sudo nginx -t` passes and SELinux allows proxy (`sudo setsebool -P httpd_can_network_connect 1`).
- **Disk full on 8 GB EBS**: Check `df -h /` and `docker system df`; run `docker image prune -f && docker builder prune -af` (never prune volumes).
- **Failed deployment rollback**:
  ```bash
  cd /home/ec2-user/apps/KanbanSync
  git log -n 5 --oneline
  git checkout <previous-good-commit>
  docker compose up -d --build
  ```
- **Enable optional AI Assistant / SMTP email**: Edit `/home/ec2-user/apps/KanbanSync/.env` (`nano .env`) to add `GEMINI_API_KEY` / `OPENAI_API_KEY` / `SMTP_*`, then run `docker compose up -d backend`.
