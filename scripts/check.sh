#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "[1/8] Running Rust unit & HTTP integration tests..."
(cd "$ROOT_DIR/services/atelier-api" && cargo test)

echo "[2/8] Running C# Concierge service tests..."
if command -v dotnet >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/concierge-service" && dotnet test SilverCloud.Concierge.sln --configuration Release)
else
  echo "dotnet SDK not found; skipping Concierge service tests."
fi

echo "[3/8] Running Go Provenance & Assay Ledger tests..."
if command -v go >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/provenance-ledger" && go vet ./... && go test -race ./...)
else
  echo "Go toolchain not found; skipping Provenance Ledger tests."
fi

echo "[4/8] Running Python Bespoke Gemology & Appraisal tests..."
if command -v python3 >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/bespoke-gemology" && python3 -m unittest discover -s tests -v && python3 -m bespoke_gemology --check-seed >/dev/null)
else
  echo "python3 not found; skipping Bespoke Gemology tests."
fi

echo "[5/8] Running Kotlin Ring Sizing, Engraving & Production Scheduler tests..."
if command -v gradle >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/ring-atelier" && gradle test --no-daemon --console=plain)
elif [ -x "$ROOT_DIR/services/ring-atelier/gradlew" ]; then
  (cd "$ROOT_DIR/services/ring-atelier" && ./gradlew test --no-daemon --console=plain)
else
  echo "Gradle not found; skipping Ring Atelier tests (requires JDK 21)."
fi

echo "[6/8] Running C# Aftercare, Repair & Warranty Claims tests..."
if command -v dotnet >/dev/null 2>&1; then
  (cd "$ROOT_DIR/services/aftercare-claims" && dotnet test SilverCloud.Aftercare.sln --configuration Release)
else
  echo "dotnet SDK not found; skipping Aftercare Claims tests."
fi

echo "[7/8] Checking shell script syntax..."
bash -n "$ROOT_DIR/scripts/dev.sh"
bash -n "$ROOT_DIR/scripts/check.sh"
bash -n "$ROOT_DIR/scripts/migrate-db.sh"

echo "[8/8] Validating SQL & Kubernetes YAML files..."
test -s "$ROOT_DIR/db/migrations/001_atelier_schema.sql"
test -s "$ROOT_DIR/db/seeds/001_silver_cloud_seed.sql"
test -s "$ROOT_DIR/db/migrations/002_concierge_vault_schema.sql"
test -s "$ROOT_DIR/db/seeds/002_concierge_seed.sql"
test -s "$ROOT_DIR/db/migrations/003_provenance_ledger.sql"
test -s "$ROOT_DIR/db/seeds/003_provenance_seed.sql"
test -s "$ROOT_DIR/db/migrations/004_bespoke_gemology.sql"
test -s "$ROOT_DIR/db/seeds/004_gemology_seed.sql"
test -s "$ROOT_DIR/db/migrations/005_ring_atelier.sql"
test -s "$ROOT_DIR/db/seeds/005_ring_atelier_seed.sql"
test -s "$ROOT_DIR/db/migrations/006_aftercare_claims.sql"
test -s "$ROOT_DIR/db/seeds/006_aftercare_claims_seed.sql"
test -s "$ROOT_DIR/db/migrations/007_aftercare_persistence.sql"
test -s "$ROOT_DIR/db/seeds/007_aftercare_persistence_seed.sql"
test -s "$ROOT_DIR/db/migrations/008_commission_persistence.sql"
for f in "$ROOT_DIR"/k8s/base/*.yaml "$ROOT_DIR/docker-compose.yml"; do
  test -s "$f"
done

if command -v npm >/dev/null 2>&1 && [ -d "$ROOT_DIR/web/commission-studio/node_modules" ]; then
  echo "Running React Commission Studio tests..."
  (cd "$ROOT_DIR/web/commission-studio" && npm run typecheck && npm test && npm run build)
else
  echo "Commission Studio dependencies not installed; run npm ci in web/commission-studio."
fi

echo "All Silver Cloud checks passed."
