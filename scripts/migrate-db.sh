#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

usage() {
    cat <<'USAGE'
Usage: scripts/migrate-db.sh [--compose]

Apply the commission persistence migration (008) to an existing database
that already contains the atelier schema (migration 001).

  --compose   Run inside the running Docker Compose postgres service.

Without --compose, DATABASE_URL may contain a PostgreSQL connection URL.
Otherwise the standard libpq variables PGHOST, PGPORT, PGUSER, PGPASSWORD,
and PGDATABASE are used.
USAGE
}

compose=false
case "${1:-}" in
    "") ;;
    --compose) compose=true ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
esac
if [ "$#" -gt 1 ]; then
    usage >&2
    exit 2
fi

MIGRATION="$ROOT_DIR/db/migrations/008_commission_persistence.sql"
if [ "$compose" = true ]; then
    docker compose --project-directory "$ROOT_DIR" -f "$ROOT_DIR/docker-compose.yml" \
        exec -T postgres psql -X -U atelier -d silver_cloud -v ON_ERROR_STOP=1 -q < "$MIGRATION"
elif [ -n "${DATABASE_URL:-}" ]; then
    psql -X "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$MIGRATION"
else
    psql -X -v ON_ERROR_STOP=1 -q -f "$MIGRATION"
fi

echo "Commission persistence migration completed."
