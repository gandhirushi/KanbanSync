#!/usr/bin/env bash
set -euo pipefail

# Safe TypeORM migration runner for production deployments.
# - Takes a compressed PostgreSQL backup before touching schema state.
# - Safely baselines existing schema:sync databases once (--fake) so historical
#   migrations do not drop/recreate live tables.
# - Runs only pending incremental migrations using the newly pulled backend image.

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
KEEP_BACKUPS="${KEEP_BACKUPS:-5}"
TIMESTAMP="$(date +%F_%H%M%S)"

if [ ! -f ".env" ]; then
  echo "ERROR: .env file not found in $(pwd). Cannot run migrations safely."
  exit 1
fi

# Read non-secret DB identifiers from .env without echoing .env contents
DB_USER="$(grep -E '^POSTGRES_USER=' .env | tail -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'" || true)"
DB_NAME="$(grep -E '^POSTGRES_DB=' .env | tail -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'" || true)"
DB_USER="${DB_USER:-kanban_user}"
DB_NAME="${DB_NAME:-kanban_db}"

echo "==> [1/4] Ensuring PostgreSQL is running and healthy..."
docker compose -f "$COMPOSE_FILE" up -d --wait postgres

mkdir -p "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/${DB_NAME}_${TIMESTAMP}.sql.gz"

echo "==> [2/4] Backing up PostgreSQL database '$DB_NAME' to $BACKUP_FILE..."
docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "$DB_USER" -d "$DB_NAME" | gzip > "$BACKUP_FILE"

if [ ! -s "$BACKUP_FILE" ]; then
  echo "ERROR: Database backup file $BACKUP_FILE is empty. Aborting migrations."
  exit 1
fi
ls -lh "$BACKUP_FILE"

# Prune older backups, keeping the newest $KEEP_BACKUPS files
ls -1t "$BACKUP_DIR"/${DB_NAME}_*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f

echo "==> [3/4] Inspecting existing schema and TypeORM migrations state..."
HAS_USERS="$(docker compose -f "$COMPOSE_FILE" exec -T postgres \
  psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT to_regclass('public.users') IS NOT NULL;" | tr -d '[:space:]')"
HAS_MIGRATIONS="$(docker compose -f "$COMPOSE_FILE" exec -T postgres \
  psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT to_regclass('public.migrations') IS NOT NULL;" | tr -d '[:space:]')"

MIGRATION_COUNT="0"
if [ "$HAS_MIGRATIONS" = "t" ]; then
  MIGRATION_COUNT="$(docker compose -f "$COMPOSE_FILE" exec -T postgres \
    psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT COUNT(*) FROM migrations;" | tr -d '[:space:]')"
fi

RUN_TYPEORM="docker compose -f $COMPOSE_FILE run --rm --no-deps backend node ./node_modules/typeorm/cli.js -d dist/database/data-source.js"

if [ "$HAS_USERS" = "t" ] && { [ "$HAS_MIGRATIONS" = "f" ] || [ "$MIGRATION_COUNT" = "0" ]; }; then
  echo "ℹ️ Existing schema detected without TypeORM migration history."
  echo "ℹ️ Baselining historical migrations with --fake (no destructive SQL executed)..."
  $RUN_TYPEORM migration:run --fake
elif [ "$HAS_USERS" = "f" ]; then
  echo "ℹ️ Fresh empty database detected. Initializing baseline schema and migration history..."
  $RUN_TYPEORM schema:sync
  $RUN_TYPEORM migration:run --fake
fi

echo "==> [4/4] Checking and applying pending TypeORM migrations..."
$RUN_TYPEORM migration:show
$RUN_TYPEORM migration:run

echo "✅ Database backup and TypeORM migrations completed successfully."
