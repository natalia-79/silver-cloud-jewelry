#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_PORT="${PORT:-8088}"
PROVENANCE_PORT="${PROVENANCE_PORT:-8092}"
GEMOLOGY_PORT="${GEMOLOGY_PORT:-8094}"
WEB_PORT="${WEB_PORT:-8000}"
PIDS=()

echo "Building and testing Silver Cloud Atelier API (Rust)..."
(cd "$ROOT_DIR/services/atelier-api" && cargo test --quiet && cargo build --quiet)

echo "Starting atelier-api on http://127.0.0.1:${API_PORT}..."
HOST=127.0.0.1 PORT="$API_PORT" "$ROOT_DIR/services/atelier-api/target/debug/atelier-api" &
PIDS+=($!)

if command -v go >/dev/null 2>&1; then
  echo "Building and starting provenance-ledger (Go) on http://127.0.0.1:${PROVENANCE_PORT}..."
  (cd "$ROOT_DIR/services/provenance-ledger" && go build -o /tmp/silver-cloud-provenance-ledger ./cmd/provenance-ledger)
  HOST=127.0.0.1 PORT="$PROVENANCE_PORT" /tmp/silver-cloud-provenance-ledger &
  PIDS+=($!)
fi

if command -v python3 >/dev/null 2>&1; then
  echo "Starting bespoke-gemology (Python) on http://127.0.0.1:${GEMOLOGY_PORT}..."
  (cd "$ROOT_DIR/services/bespoke-gemology" && HOST=127.0.0.1 PORT="$GEMOLOGY_PORT" python3 -m bespoke_gemology) &
  PIDS+=($!)
fi

cleanup() {
  echo ""
  echo "Stopping local Silver Cloud services..."
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

echo "Starting storefront on http://127.0.0.1:${WEB_PORT}..."
(cd "$ROOT_DIR" && python3 -m http.server "$WEB_PORT")
