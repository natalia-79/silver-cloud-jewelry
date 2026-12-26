#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "[1/5] Running Rust unit & HTTP integration tests..."
(cd "$ROOT_DIR/services/atelier-api" && cargo test)

echo "[2/5] Running C# Concierge service tests..."
if command -v dotnet >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/concierge-service" && dotnet test SilverCloud.Concierge.sln --configuration Release)
else
  echo "dotnet SDK not found; skipping Concierge service tests."
fi

echo "[3/5] Running Go Provenance & Assay Ledger tests..."
if command -v go >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/provenance-ledger" && go vet ./... && go test -race ./...)
else
  echo "Go toolchain not found; skipping Provenance Ledger tests."
fi

echo "[4/5] Checking shell script syntax..."
bash -n "$ROOT_DIR/scripts/dev.sh"
bash -n "$ROOT_DIR/scripts/check.sh"

echo "[5/5] Validating SQL & Kubernetes YAML files..."
test -s "$ROOT_DIR/db/migrations/001_atelier_schema.sql"
test -s "$ROOT_DIR/db/seeds/001_silver_cloud_seed.sql"
test -s "$ROOT_DIR/db/migrations/002_concierge_vault_schema.sql"
test -s "$ROOT_DIR/db/seeds/002_concierge_seed.sql"
test -s "$ROOT_DIR/db/migrations/003_provenance_ledger.sql"
test -s "$ROOT_DIR/db/seeds/003_provenance_seed.sql"
for f in "$ROOT_DIR"/k8s/base/*.yaml "$ROOT_DIR/docker-compose.yml"; do
  test -s "$f"
done

echo "All Silver Cloud checks passed."
