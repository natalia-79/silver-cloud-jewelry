# Multi-stage build for the Silver Cloud Rust Atelier Valuation API
# Build from the repository root:
#   docker build -f services/atelier-api/Dockerfile -t silver-cloud-atelier-api .
FROM rust:1.85-slim-bookworm AS builder

WORKDIR /build/services/atelier-api
COPY services/atelier-api/Cargo.toml services/atelier-api/Cargo.lock ./
COPY services/atelier-api/src ./src
COPY services/atelier-api/tests ./tests
COPY db/migrations /build/db/migrations
COPY db/seeds/001_silver_cloud_seed.sql /build/db/seeds/001_silver_cloud_seed.sql

RUN cargo test --locked
RUN cargo build --locked --release

FROM debian:bookworm-slim AS runtime

RUN useradd --system --uid 10001 --create-home atelier
WORKDIR /app
COPY --from=builder /build/services/atelier-api/target/release/atelier-api /usr/local/bin/atelier-api

USER atelier
ENV HOST=0.0.0.0
ENV PORT=8088
EXPOSE 8088

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["sh", "-c", "exec 3<>/dev/tcp/127.0.0.1/8088 && printf 'GET /healthz HTTP/1.1\r\nHost: localhost\r\n\r\n' >&3 && head -n1 <&3 | grep -q '200 OK'"]

ENTRYPOINT ["/usr/local/bin/atelier-api"]
