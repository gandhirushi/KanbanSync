#!/usr/bin/env bash
set -euo pipefail

# Production deployment & automatic rollback script for AWS EC2.
# Expected environment variables:
#   IMAGE_TAG                 - Immutable GHCR tag to deploy (e.g. sha-a1b2c3d)
#   GITHUB_REPOSITORY_OWNER   - GitHub owner/org (lowercased automatically)
# Optional environment variables:
#   APP_DIR                   - Deployment directory on EC2 (default: /home/ec2-user/apps/KanbanSync)
#   COMPOSE_FILE              - Compose file to use (default: docker-compose.prod.yml)

APP_DIR="${APP_DIR:-/home/ec2-user/apps/KanbanSync}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
IMAGE_TAG="${IMAGE_TAG:?IMAGE_TAG must be provided}"
OWNER_LOWER="$(echo "${GITHUB_REPOSITORY_OWNER:-gandhirushi}" | tr '[:upper:]' '[:lower:]')"
export GITHUB_REPOSITORY_OWNER="$OWNER_LOWER"
export IMAGE_TAG

cd "$APP_DIR"

if [ ! -f ".env" ]; then
  echo "ERROR: .env file not found in $APP_DIR. Aborting deployment."
  exit 1
fi

echo "==> [1/6] Checking production environment and persistent volumes..."
# Ensure external Docker volumes exist (never deletes existing volumes)
docker volume inspect kanban_postgres_data >/dev/null 2>&1 || docker volume create kanban_postgres_data
docker volume inspect kanban_redis_data >/dev/null 2>&1 || docker volume create kanban_redis_data

# Capture previous deployed tag for automatic rollback
mkdir -p .deploy_state
PREVIOUS_TAG=""
if [ -f ".deploy_state/current_tag" ]; then
  PREVIOUS_TAG="$(tr -d '[:space:]' < .deploy_state/current_tag || true)"
fi
if [ -z "$PREVIOUS_TAG" ]; then
  CURRENT_IMG="$(docker inspect --format '{{.Config.Image}}' kanban_backend 2>/dev/null || true)"
  if echo "$CURRENT_IMG" | grep -q '^ghcr\.io/'; then
    PREVIOUS_TAG="${CURRENT_IMG##*:}"
  fi
fi
echo "Deploying IMAGE_TAG=$IMAGE_TAG (previous GHCR tag: ${PREVIOUS_TAG:-none})"

rollback() {
  echo "ERROR: Deployment failed or health checks did not pass!"
  echo "==> Recent container logs (backend & frontend):"
  docker compose -f "$COMPOSE_FILE" logs --tail=40 backend frontend || true

  if [ -n "$PREVIOUS_TAG" ] && [ "$PREVIOUS_TAG" != "$IMAGE_TAG" ]; then
    echo "==> Rolling back to previous GHCR tag: $PREVIOUS_TAG..."
    export IMAGE_TAG="$PREVIOUS_TAG"
    docker compose -f "$COMPOSE_FILE" pull backend frontend || true
    docker compose -f "$COMPOSE_FILE" up -d --remove-orphans --wait --wait-timeout 120 backend frontend || true
    docker compose -f "$COMPOSE_FILE" ps || true
  else
    echo "WARNING: No previous GHCR tag available for automatic rollback."
  fi
  exit 1
}

echo "==> [2/6] Pulling GHCR images ($IMAGE_TAG)..."
docker compose -f "$COMPOSE_FILE" pull backend frontend

echo "==> [3/6] Ensuring PostgreSQL & Redis are running and healthy..."
docker compose -f "$COMPOSE_FILE" up -d --wait --wait-timeout 90 postgres redis

echo "==> [4/6] Running backup and safe TypeORM migrations..."
bash scripts/safe-migrate.sh

echo "==> [5/6] Updating backend & frontend containers..."
if ! docker compose -f "$COMPOSE_FILE" up -d --remove-orphans --wait --wait-timeout 120 backend frontend; then
  rollback
fi

echo "==> [6/6] Running post-deployment HTTP verification..."
if ! curl -fsS --max-time 10 http://127.0.0.1:4000/health >/dev/null; then
  echo "ERROR: Backend /health endpoint check failed."
  rollback
fi
if ! curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:3000/; then
  echo "ERROR: Frontend / endpoint check failed."
  rollback
fi
if systemctl is-active --quiet nginx 2>/dev/null; then
  if ! curl -fsS --max-time 10 http://127.0.0.1/health >/dev/null; then
    echo "ERROR: Nginx reverse proxy /health check failed."
    rollback
  fi
fi

# Persist successful tag for future rollbacks
echo "$IMAGE_TAG" > .deploy_state/current_tag

# Clean up older unused images (>24h) to protect the 8 GB disk while keeping recent rollback images
docker image prune -af --filter "until=24h" >/dev/null 2>&1 || true

echo "==> Deployment succeeded! Current service status:"
docker compose -f "$COMPOSE_FILE" ps
