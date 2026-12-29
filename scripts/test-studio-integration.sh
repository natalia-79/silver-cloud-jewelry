#!/usr/bin/env bash
# Start previously built backend services and run the studio against them.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$(mktemp -d)"
PIDS=()

cleanup() {
  local status=$?
  trap - EXIT
  if [ "$status" -ne 0 ]; then
    for f in "$LOG_DIR"/*.log; do
      if [ -f "$f" ]; then
        echo "===== $f"
        cat "$f"
      fi
    done
  fi
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait || true
  rm -rf "$LOG_DIR"
  exit "$status"
}
trap cleanup EXIT

cd "$ROOT_DIR"
HOST=127.0.0.1 PORT=8088 services/atelier-api/target/debug/atelier-api >"$LOG_DIR/rust.log" 2>&1 &
PIDS+=("$!")
(cd services/bespoke-gemology && exec python3 -m bespoke_gemology --host 127.0.0.1 --port 8094 --db :memory:) >"$LOG_DIR/gemology.log" 2>&1 &
PIDS+=("$!")
(cd services/ring-atelier && HOST=127.0.0.1 PORT=8096 exec ./build/install/silver-cloud-ring-atelier/bin/silver-cloud-ring-atelier) >"$LOG_DIR/ring.log" 2>&1 &
PIDS+=("$!")
ASPNETCORE_URLS=http://127.0.0.1:8098 dotnet services/aftercare-claims/src/SilverCloud.Aftercare.Api/bin/Release/net8.0/SilverCloud.Aftercare.Api.dll >"$LOG_DIR/aftercare.log" 2>&1 &
PIDS+=("$!")
(cd web/commission-studio && exec ./node_modules/.bin/vite --host 127.0.0.1 --port 5173 --strictPort) >"$LOG_DIR/vite.log" 2>&1 &
PIDS+=("$!")

for url in http://127.0.0.1:8088/healthz http://127.0.0.1:8094/healthz http://127.0.0.1:8096/healthz http://127.0.0.1:8098/health http://127.0.0.1:5173/; do
  ready=0
  for _ in $(seq 1 60); do
    if curl -fsS "$url" >/dev/null 2>&1; then ready=1; break; fi
    sleep 1
  done
  if [ "$ready" != 1 ]; then
    echo "Service did not start: $url" >&2
    exit 1
  fi
done

cd "$ROOT_DIR/web/commission-studio"
STUDIO_INTEGRATION_URL=http://127.0.0.1:5173/studio-api STUDIO_INTEGRATION_AFTERCARE_URL=http://127.0.0.1:8098 npm run test:integration
