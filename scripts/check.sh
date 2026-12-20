#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "[1/3] Running Rust unit & HTTP integration tests..."
(cd "$ROOT_DIR/services/atelier-api" && cargo test)

echo "[2/3] Checking shell script syntax..."
bash -n "$ROOT_DIR/scripts/dev.sh"
bash -n "$ROOT_DIR/scripts/check.sh"

echo "[3/3] Validating SQL & Kubernetes YAML files..."
test -s "$ROOT_DIR/db/migrations/001_atelier_schema.sql"
test -s "$ROOT_DIR/db/seeds/001_silver_cloud_seed.sql"
for f in "$ROOT_DIR"/k8s/base/*.yaml "$ROOT_DIR/docker-compose.yml"; do
  test -s "$f"
done

echo "All Silver Cloud checks passed."
