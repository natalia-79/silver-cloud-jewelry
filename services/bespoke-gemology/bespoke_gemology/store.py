"""Thread-safe SQLite persistence for Silver Cloud formal insurance appraisals."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone

from .valuation import AppraisalRequest, evaluate_piece

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS insurance_appraisals (
    appraisal_id TEXT PRIMARY KEY,
    piece_id TEXT,
    piece_name TEXT NOT NULL,
    client_ref TEXT,
    gemstone_id TEXT NOT NULL,
    metal_id TEXT NOT NULL,
    carat_weight REAL NOT NULL,
    metal_weight_grams REAL NOT NULL,
    fair_market_value_usd REAL NOT NULL,
    retail_replacement_value_usd REAL NOT NULL,
    annual_insurance_estimate_usd REAL NOT NULL,
    ultrasonic_safe INTEGER NOT NULL,
    sovereign_vault_recommended INTEGER NOT NULL,
    fingerprint_sha256 TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    issued_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appraisals_gemstone ON insurance_appraisals(gemstone_id);
CREATE INDEX IF NOT EXISTS idx_appraisals_client ON insurance_appraisals(client_ref);
"""

SEED_APPRAISALS: list[tuple[str, AppraisalRequest]] = [
    (
        "SC-APP-2026-0001",
        AppraisalRequest(
            piece_id="lunaria-solitaire",
            piece_name="Lunaria Solitaire Ring",
            client_ref="CL-1042",
            gemstone_id="diamond",
            metal_id="platinum",
            carat_weight=2.15,
            metal_weight_grams=6.4,
            clarity_grade="VVS1",
            color_grade="D",
            cut_grade="IDEAL",
            origin="canada",
            treatment="untreated",
            setting_style="solitaire",
            certification_lab="GIA",
            territory="us_northeast",
        ),
    ),
    (
        "SC-APP-2026-0002",
        AppraisalRequest(
            piece_id="eclipse-halo-ring",
            piece_name="Eclipse Halo Ring",
            client_ref="CL-1088",
            gemstone_id="sapphire",
            metal_id="white",
            carat_weight=2.80,
            accent_carat_weight=0.45,
            metal_weight_grams=5.8,
            clarity_grade="VVS2",
            color_grade="ROYAL",
            cut_grade="EXCELLENT",
            origin="ceylon",
            treatment="unheated",
            setting_style="halo",
            certification_lab="SSEF",
            territory="uk_london",
        ),
    ),
    (
        "SC-APP-2026-0003",
        AppraisalRequest(
            piece_id="constellation-chandelier",
            piece_name="Muzo Jardin Emerald Pendant",
            client_ref="CL-1105",
            gemstone_id="emerald",
            metal_id="champagne",
            carat_weight=3.25,
            accent_carat_weight=0.60,
            metal_weight_grams=9.8,
            clarity_grade="VS1",
            color_grade="VIVID",
            cut_grade="EXCELLENT",
            origin="muzo_colombia",
            treatment="minor_oil",
            setting_style="high_jewelry",
            certification_lab="GUBELIN",
            territory="eu_zurich",
        ),
    ),
]


class AppraisalStore:
    def __init__(self, db_path: str = ":memory:") -> None:
        self._db_path = db_path
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.executescript(SCHEMA_SQL)
            self._conn.commit()
        self.seed_defaults()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def seed_defaults(self) -> int:
        inserted = 0
        for appraisal_id, req in SEED_APPRAISALS:
            if self.get_appraisal(appraisal_id) is None:
                self.create_appraisal(req, fixed_id=appraisal_id)
                inserted += 1
        return inserted

    def _next_id(self) -> str:
        row = self._conn.execute("SELECT COUNT(*) AS cnt FROM insurance_appraisals").fetchone()
        seq = int(row["cnt"]) + 1
        year = datetime.now(timezone.utc).year
        while True:
            candidate = f"SC-APP-{year}-{seq:04d}"
            exists = self._conn.execute(
                "SELECT 1 FROM insurance_appraisals WHERE appraisal_id = ?",
                (candidate,),
            ).fetchone()
            if exists is None:
                return candidate
            seq += 1

    def create_appraisal(self, req: AppraisalRequest, fixed_id: str | None = None) -> dict:
        result = evaluate_piece(req)
        issued_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        spec = result["specification"]
        val = result["valuation"]
        care = result["care_advisory"]

        with self._lock:
            appraisal_id = fixed_id or self._next_id()
            record = {
                "appraisal_id": appraisal_id,
                "issued_at": issued_at,
                **result,
            }
            self._conn.execute(
                """
                INSERT INTO insurance_appraisals (
                    appraisal_id, piece_id, piece_name, client_ref, gemstone_id, metal_id,
                    carat_weight, metal_weight_grams, fair_market_value_usd,
                    retail_replacement_value_usd, annual_insurance_estimate_usd,
                    ultrasonic_safe, sovereign_vault_recommended, fingerprint_sha256,
                    payload_json, issued_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    appraisal_id,
                    spec["piece_id"],
                    spec["piece_name"],
                    spec["client_ref"],
                    spec["gemstone_id"],
                    spec["metal_id"],
                    spec["carat_weight"],
                    spec["metal_weight_grams"],
                    val["fair_market_value_usd"],
                    val["retail_replacement_value_usd"],
                    val["annual_insurance_estimate_usd"],
                    1 if care["ultrasonic_safe"] else 0,
                    1 if val["sovereign_vault_recommended"] else 0,
                    result["fingerprint_sha256"],
                    json.dumps(record, sort_keys=True),
                    issued_at,
                ),
            )
            self._conn.commit()
            return record

    def get_appraisal(self, appraisal_id: str) -> dict | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT payload_json FROM insurance_appraisals WHERE appraisal_id = ?",
                (appraisal_id,),
            ).fetchone()
        if row is None:
            return None
        return json.loads(row["payload_json"])

    def list_appraisals(
        self,
        gemstone_id: str | None = None,
        client_ref: str | None = None,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list[str] = []
        if gemstone_id:
            clauses.append("gemstone_id = ?")
            params.append(gemstone_id.lower())
        if client_ref:
            clauses.append("client_ref = ?")
            params.append(client_ref)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        query = f"SELECT payload_json FROM insurance_appraisals {where_sql} ORDER BY appraisal_id ASC"
        with self._lock:
            rows = self._conn.execute(query, params).fetchall()
        return [json.loads(r["payload_json"]) for r in rows]

    def summary(self) -> dict:
        with self._lock:
            agg = self._conn.execute(
                """
                SELECT
                    COUNT(*) AS total_appraisals,
                    COALESCE(SUM(fair_market_value_usd), 0.0) AS total_fair_market_usd,
                    COALESCE(SUM(retail_replacement_value_usd), 0.0) AS total_replacement_usd,
                    COALESCE(SUM(annual_insurance_estimate_usd), 0.0) AS total_annual_premium_usd,
                    COALESCE(SUM(CASE WHEN ultrasonic_safe = 0 THEN 1 ELSE 0 END), 0) AS ultrasonic_restricted_count,
                    COALESCE(SUM(sovereign_vault_recommended), 0) AS sovereign_vault_count
                FROM insurance_appraisals
                """
            ).fetchone()
            by_stone_rows = self._conn.execute(
                """
                SELECT
                    gemstone_id,
                    COUNT(*) AS piece_count,
                    ROUND(SUM(retail_replacement_value_usd), 2) AS replacement_value_usd
                FROM insurance_appraisals
                GROUP BY gemstone_id
                ORDER BY replacement_value_usd DESC
                """
            ).fetchall()

        return {
            "total_appraisals": int(agg["total_appraisals"]),
            "total_fair_market_usd": round(float(agg["total_fair_market_usd"]), 2),
            "total_replacement_usd": round(float(agg["total_replacement_usd"]), 2),
            "total_annual_premium_usd": round(float(agg["total_annual_premium_usd"]), 2),
            "ultrasonic_restricted_count": int(agg["ultrasonic_restricted_count"]),
            "sovereign_vault_count": int(agg["sovereign_vault_count"]),
            "by_gemstone": [
                {
                    "gemstone_id": r["gemstone_id"],
                    "piece_count": int(r["piece_count"]),
                    "replacement_value_usd": round(float(r["replacement_value_usd"]), 2),
                }
                for r in by_stone_rows
            ],
        }
