# Multi-stage build for the Silver Cloud Rust Atelier Valuation API
FROM rust:1.85-slim-bookworm AS builder

WORKDIR /app
COPY Cargo.toml ./
COPY src ./src
COPY tests ./tests

RUN cargo test --locked 2>/dev/null || cargo test
RUN cargo build --release

FROM debian:bookworm-slim AS runtime

RUN useradd --system --uid 10001 --create-home atelier
WORKDIR /app
COPY --from=builder /app/target/release/atelier-api /usr/local/bin/atelier-api

USER atelier
ENV HOST=0.0.0.0
ENV PORT=8088
EXPOSE 8088

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["sh", "-c", "exec 3<>/dev/tcp/127.0.0.1/8088 && printf 'GET /healthz HTTP/1.1\r\nHost: localhost\r\n\r\n' >&3 && head -n1 <&3 | grep -q '200 OK'"]

ENTRYPOINT ["/usr/local/bin/atelier-api"]
