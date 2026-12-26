FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=8094 \
    GEMOLOGY_DB_PATH=/tmp/silver-cloud-gemology.sqlite3

WORKDIR /app

RUN groupadd --gid 10001 atelier && \
    useradd --uid 10001 --gid atelier --shell /usr/sbin/nologin --no-create-home atelier

COPY bespoke_gemology ./bespoke_gemology

RUN chown -R atelier:atelier /app

USER atelier

EXPOSE 8094

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8094/healthz', timeout=2)"

ENTRYPOINT ["python3", "-m", "bespoke_gemology"]
