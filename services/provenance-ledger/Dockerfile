# syntax=docker/dockerfile:1
FROM golang:1.22-alpine AS builder
WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/provenance-ledger ./cmd/provenance-ledger

FROM alpine:3.20
RUN adduser -D -u 10001 ledger
WORKDIR /app
COPY --from=builder /out/provenance-ledger /app/provenance-ledger
USER ledger
ENV HOST=0.0.0.0 PORT=8092
EXPOSE 8092
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8092/healthz >/dev/null || exit 1
ENTRYPOINT ["/app/provenance-ledger"]
