#!/usr/bin/env python3
"""End-to-end restart check. Requires a disposable migrated PostgreSQL database in DATABASE_URL."""

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parent.parent


def main():
    database = os.environ.get("DATABASE_URL")
    if not database:
        raise SystemExit("DATABASE_URL must point to a disposable migrated PostgreSQL database")
    binary = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (
        ROOT / "services" / "atelier-api" / "target" / "release" / "atelier-api"
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]

    env = os.environ.copy()
    for name in ("ATELIER_DB_PASSWORD",):
        env.pop(name, None)
    env.update({
        "HOST": "127.0.0.1",
        "PORT": str(port),
        "ATELIER_DB": "postgres",
        "ATELIER_DATABASE_URL": database,
        "ATELIER_DB_AUTO_MIGRATE": "false",
    })
    process = None

    def request(path, body=None, key=None):
        headers = {"Content-Type": "application/json"}
        if key:
            headers["Idempotency-Key"] = key
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}{path}", data=data, headers=headers
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    def stop():
        nonlocal process
        if process is not None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            process = None

    with tempfile.TemporaryFile(mode="w+") as log:
        def start():
            nonlocal process
            process = subprocess.Popen([str(binary)], env=env, stdout=log, stderr=log)
            deadline = time.monotonic() + 15
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("atelier-api exited during startup")
                try:
                    if request("/readyz")[0] == 200:
                        return
                except (urllib.error.URLError, ConnectionError):
                    pass
                time.sleep(0.1)
            raise RuntimeError("atelier-api did not become ready")

        try:
            key = "restart-" + uuid.uuid4().hex
            body = {
                "client_name": "Mira Laurent",
                "client_email": "mira@example.com",
                "piece_type": "ring",
                "metal": "platinum",
                "gemstone": "moonstone",
                "carat_weight": 1.5,
                "engraving": "Always",
            }
            start()
            status, created = request("/api/v1/commissions", body, key)
            assert status == 201, (status, created)
            stop()

            start()
            assert request("/api/v1/commissions/" + created["reference"]) == (200, created)
            assert request("/api/v1/commissions", body, key) == (201, created)
            changed = dict(body, client_name="Another Client")
            assert request("/api/v1/commissions", changed, key)[0] == 409
            status, listing = request("/api/v1/commissions")
            assert status == 200 and created in listing["commissions"]
            stop()

            invalid = dict(env)
            invalid.pop("ATELIER_DATABASE_URL")
            result = subprocess.run(
                [str(binary)], env=invalid, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                timeout=10, text=True
            )
            assert result.returncode != 0, "service started without its required database URL"
            assert "ATELIER_DATABASE_URL" in result.stderr

            invalid_mode = dict(env, ATELIER_DB="unknown")
            result = subprocess.run(
                [str(binary)], env=invalid_mode, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                timeout=10, text=True
            )
            assert result.returncode != 0
            print("Commission persistence across service restarts verified.")
        except BaseException:
            log.flush()
            log.seek(0)
            sys.stderr.write(log.read())
            raise
        finally:
            stop()


if __name__ == "__main__":
    main()
