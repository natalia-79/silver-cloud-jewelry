#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_PORT="${PORT:-8088}"
PROVENANCE_PORT="${PROVENANCE_PORT:-8092}"
GEMOLOGY_PORT="${GEMOLOGY_PORT:-8094}"
RING_ATELIER_PORT="${RING_ATELIER_PORT:-8096}"
AFTERCARE_PORT="${AFTERCARE_PORT:-8098}"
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

RING_ATELIER_DIR="$ROOT_DIR/services/ring-atelier"
if command -v gradle >/dev/null 2>&1; then
  echo "Building and starting ring-atelier (Kotlin) on http://127.0.0.1:${RING_ATELIER_PORT}..."
  (cd "$RING_ATELIER_DIR" && gradle installDist --no-daemon --console=plain --quiet)
  HOST=127.0.0.1 PORT="$RING_ATELIER_PORT" "$RING_ATELIER_DIR/build/install/silver-cloud-ring-atelier/bin/silver-cloud-ring-atelier" &
  PIDS+=($!)
elif [ -x "$RING_ATELIER_DIR/build/install/silver-cloud-ring-atelier/bin/silver-cloud-ring-atelier" ]; then
  echo "Starting prebuilt ring-atelier (Kotlin) on http://127.0.0.1:${RING_ATELIER_PORT}..."
  HOST=127.0.0.1 PORT="$RING_ATELIER_PORT" "$RING_ATELIER_DIR/build/install/silver-cloud-ring-atelier/bin/silver-cloud-ring-atelier" &
  PIDS+=($!)
else
  echo "Gradle not found; skipping ring-atelier (requires JDK 21)."
fi

if command -v dotnet >/dev/null 2>&1; then
  echo "Building and starting aftercare-claims (C# .NET 8) on http://127.0.0.1:${AFTERCARE_PORT}..."
  (cd "$ROOT_DIR/services/aftercare-claims" && dotnet build SilverCloud.Aftercare.sln --configuration Release --nologo --verbosity quiet)
  ASPNETCORE_URLS="http://127.0.0.1:${AFTERCARE_PORT}" PROVENANCE_LEDGER_URL="http://127.0.0.1:${PROVENANCE_PORT}" \
    dotnet "$ROOT_DIR/services/aftercare-claims/src/SilverCloud.Aftercare.Api/bin/Release/net8.0/SilverCloud.Aftercare.Api.dll" &
  PIDS+=($!)
else
  echo "dotnet SDK not found; skipping aftercare-claims (requires .NET 8)."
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
