"""CLI entry point for Silver Cloud Bespoke Gemology & Insurance Appraisal Engine."""

from __future__ import annotations

import argparse
import json
import os
import sys

from .server import _parse_appraisal_request, create_server
from .store import AppraisalStore
from .valuation import evaluate_piece


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="bespoke_gemology",
        description="Silver Cloud Bespoke Gemology, Carat Pricing & Insurance Appraisal API",
    )
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8094")))
    parser.add_argument("--db", default=os.environ.get("GEMOLOGY_DB_PATH", ":memory:"))
    parser.add_argument(
        "--check-seed",
        action="store_true",
        help="Initialize an in-memory appraisal store, verify seed certificates, and print summary JSON.",
    )
    parser.add_argument(
        "--valuate-json",
        default=None,
        help="Evaluate a single JSON specification from the command line and exit.",
    )
    args = parser.parse_args(argv)

    if args.check_seed:
        store = AppraisalStore(":memory:")
        summary = store.summary()
        store.close()
        if summary["total_appraisals"] < 3:
            print("Seed verification failed: expected at least 3 appraisals", file=sys.stderr)
            return 1
        print(json.dumps(summary, indent=2))
        return 0

    if args.valuate_json is not None:
        try:
            payload = json.loads(args.valuate_json)
            req = _parse_appraisal_request(payload)
            result = evaluate_piece(req)
        except Exception as exc:  # noqa: BLE001
            print(f"Valuation error: {exc}", file=sys.stderr)
            return 1
        print(json.dumps(result, indent=2))
        return 0

    server = create_server(host=args.host, port=args.port, db_path=args.db)
    print(f"Silver Cloud Bespoke Gemology API listening on http://{args.host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        server.store.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
