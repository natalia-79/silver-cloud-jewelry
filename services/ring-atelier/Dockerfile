# syntax=docker/dockerfile:1
# Multi-stage build for the Silver Cloud Bespoke Ring Sizing, Engraving & Production Scheduler (Kotlin/JVM)
FROM gradle:8.11.1-jdk21 AS build
WORKDIR /src

COPY settings.gradle.kts build.gradle.kts ./
COPY src ./src

RUN gradle installDist --no-daemon && gradle test --no-daemon

FROM eclipse-temurin:21-jre
WORKDIR /app

RUN groupadd --gid 10001 atelier && \
    useradd --uid 10001 --gid atelier --shell /usr/sbin/nologin --no-create-home atelier

COPY --from=build /src/build/install/silver-cloud-ring-atelier/ /app/

ENV HOST=0.0.0.0 \
    PORT=8096

USER atelier
EXPOSE 8096

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8096 && printf 'GET /healthz HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n' >&3 && head -n1 <&3 | grep -q '200 OK'"]

ENTRYPOINT ["/app/bin/silver-cloud-ring-atelier"]
