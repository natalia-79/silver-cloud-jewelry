"""Zero-dependency HTTP REST server for Silver Cloud Bespoke Gemology & Insurance Appraisals."""

from __future__ import annotations

import json
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from .catalog import (
    CERTIFICATION_MULTIPLIERS,
    CLARITY_MULTIPLIERS,
    COLOR_MULTIPLIERS,
    CUT_MULTIPLIERS,
    GEMSTONE_PROFILES,
    METAL_PROFILES,
    SETTING_PROFILES,
    TERRITORY_INSURANCE_RATES,
)
from .store import AppraisalStore
from .valuation import AppraisalRequest, evaluate_piece

MAX_BODY_BYTES = 65_536


def _parse_appraisal_request(data: dict) -> AppraisalRequest:
    if not isinstance(data, dict):
        raise ValueError("request body must be a JSON object")
    required = ("piece_name", "gemstone_id", "metal_id", "carat_weight", "metal_weight_grams")
    missing = [k for k in required if k not in data]
    if missing:
        raise ValueError(f"missing required fields: {', '.join(missing)}")

    try:
        carat_weight = float(data["carat_weight"])
        metal_weight_grams = float(data["metal_weight_grams"])
        accent_carat_weight = float(data.get("accent_carat_weight", 0.0))
    except (TypeError, ValueError) as exc:
        raise ValueError("numeric weight fields must be valid numbers") from exc

    return AppraisalRequest(
        piece_name=str(data["piece_name"]),
        gemstone_id=str(data["gemstone_id"]).lower(),
        metal_id=str(data["metal_id"]).lower(),
        carat_weight=carat_weight,
        metal_weight_grams=metal_weight_grams,
        clarity_grade=str(data.get("clarity_grade", "VVS1")),
        color_grade=str(data.get("color_grade", "F")),
        cut_grade=str(data.get("cut_grade", "EXCELLENT")),
        origin=str(data.get("origin", "atelier_select")),
        treatment=str(data["treatment"]) if data.get("treatment") is not None else None,
        setting_style=str(data.get("setting_style", "solitaire")).lower(),
        certification_lab=str(data.get("certification_lab", "GIA")),
        territory=str(data.get("territory", "us_general")).lower(),
        accent_carat_weight=accent_carat_weight,
        piece_id=str(data["piece_id"]) if data.get("piece_id") is not None else None,
        client_ref=str(data["client_ref"]) if data.get("client_ref") is not None else None,
    )


class GemologyHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True

    def __init__(self, server_address: tuple[str, int], store: AppraisalStore) -> None:
        self.store = store
        super().__init__(server_address, GemologyRequestHandler)


class GemologyRequestHandler(BaseHTTPRequestHandler):
    server: GemologyHTTPServer

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, indent=2, sort_keys=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        length_header = self.headers.get("Content-Length")
        if not length_header:
            raise ValueError("missing Content-Length header")
        try:
            length = int(length_header)
        except ValueError as exc:
            raise ValueError("invalid Content-Length header") from exc
        if length <= 0 or length > MAX_BODY_BYTES:
            raise ValueError(f"request body must be between 1 and {MAX_BODY_BYTES} bytes")
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError(f"invalid JSON payload: {exc}") from exc

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        query = parse_qs(parsed.query)

        if path in ("/healthz", "/health"):
            summary = self.server.store.summary()
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "service": "bespoke-gemology",
                    "gemstones_cataloged": len(GEMSTONE_PROFILES),
                    "metals_cataloged": len(METAL_PROFILES),
                    "appraisals_stored": summary["total_appraisals"],
                },
            )
            return

        if path == "/api/v1/gemology/stones":
            self._send_json(
                HTTPStatus.OK,
                {
                    "stones": [p.to_dict() for p in GEMSTONE_PROFILES.values()],
                    "grades": {
                        "clarity": CLARITY_MULTIPLIERS,
                        "color": COLOR_MULTIPLIERS,
                        "cut": CUT_MULTIPLIERS,
                        "certification_labs": CERTIFICATION_MULTIPLIERS,
                    },
                },
            )
            return

        if path == "/api/v1/gemology/metals":
            self._send_json(
                HTTPStatus.OK,
                {
                    "metals": [m.to_dict() for m in METAL_PROFILES.values()],
                    "settings": [s.to_dict() for s in SETTING_PROFILES.values()],
                    "insurance_territories": TERRITORY_INSURANCE_RATES,
                },
            )
            return

        if path == "/api/v1/appraisals/summary":
            self._send_json(HTTPStatus.OK, self.server.store.summary())
            return

        if path == "/api/v1/appraisals":
            gemstone_id = query.get("gemstone_id", [None])[0]
            client_ref = query.get("client_ref", [None])[0]
            items = self.server.store.list_appraisals(
                gemstone_id=gemstone_id,
                client_ref=client_ref,
            )
            self._send_json(HTTPStatus.OK, {"count": len(items), "appraisals": items})
            return

        if path.startswith("/api/v1/appraisals/"):
            appraisal_id = path.removeprefix("/api/v1/appraisals/")
            record = self.server.store.get_appraisal(appraisal_id)
            if record is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"appraisal '{appraisal_id}' not found"})
                return
            self._send_json(HTTPStatus.OK, record)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"route '{path}' not found"})

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"

        if path == "/api/v1/gemology/valuate":
            try:
                body = self._read_json_body()
                req = _parse_appraisal_request(body)
                result = evaluate_piece(req)
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return
            self._send_json(HTTPStatus.OK, result)
            return

        if path == "/api/v1/appraisals":
            try:
                body = self._read_json_body()
                req = _parse_appraisal_request(body)
                record = self.server.store.create_appraisal(req)
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return
            self._send_json(HTTPStatus.CREATED, record)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"route '{path}' not found"})


def create_server(host: str = "0.0.0.0", port: int = 8094, db_path: str = ":memory:") -> GemologyHTTPServer:
    store = AppraisalStore(db_path=db_path)
    return GemologyHTTPServer((host, port), store)
