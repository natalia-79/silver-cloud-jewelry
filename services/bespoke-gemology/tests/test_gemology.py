"""Unit and live HTTP integration tests for Silver Cloud Bespoke Gemology Engine."""

from __future__ import annotations

import json
import threading
import unittest
import urllib.error
import urllib.request

from bespoke_gemology.server import create_server
from bespoke_gemology.store import AppraisalStore
from bespoke_gemology.valuation import AppraisalRequest, evaluate_piece


class ValuationUnitTests(unittest.TestCase):
    def test_diamond_4cs_and_carat_step_scaling(self) -> None:
        small = evaluate_piece(
            AppraisalRequest(
                piece_name="Solitaire 0.80ct",
                gemstone_id="diamond",
                metal_id="platinum",
                carat_weight=0.80,
                metal_weight_grams=5.0,
                clarity_grade="VS2",
                color_grade="H",
                cut_grade="VERY_GOOD",
                origin="atelier_select",
                treatment="untreated",
                setting_style="solitaire",
                certification_lab="ATELIER",
            )
        )
        large = evaluate_piece(
            AppraisalRequest(
                piece_name="Solitaire 2.20ct",
                gemstone_id="diamond",
                metal_id="platinum",
                carat_weight=2.20,
                metal_weight_grams=5.0,
                clarity_grade="VVS1",
                color_grade="D",
                cut_grade="IDEAL",
                origin="canada",
                treatment="untreated",
                setting_style="solitaire",
                certification_lab="GIA",
            )
        )
        self.assertGreater(
            large["valuation"]["effective_per_carat_usd"],
            small["valuation"]["effective_per_carat_usd"] * 2.5,
        )
        self.assertTrue(large["valuation"]["sovereign_vault_recommended"])
        self.assertEqual(len(large["fingerprint_sha256"]), 64)

    def test_emerald_and_pearl_ultrasonic_safety_flags(self) -> None:
        emerald = evaluate_piece(
            AppraisalRequest(
                piece_name="Muzo Halo Ring",
                gemstone_id="emerald",
                metal_id="white",
                carat_weight=1.90,
                metal_weight_grams=6.0,
                origin="muzo_colombia",
                treatment="no_oil",
                setting_style="halo",
                certification_lab="GUBELIN",
            )
        )
        self.assertFalse(emerald["care_advisory"]["ultrasonic_safe"])
        self.assertFalse(emerald["care_advisory"]["steam_clean_safe"])
        self.assertTrue(emerald["care_advisory"]["requires_rhodium_replating"])
        self.assertEqual(emerald["care_advisory"]["prong_inspection_interval_months"], 3)

        pearl = evaluate_piece(
            AppraisalRequest(
                piece_name="Ehime Akoya Strand",
                gemstone_id="pearl",
                metal_id="champagne",
                carat_weight=8.50,
                metal_weight_grams=4.2,
                origin="ehime_japan",
                treatment="untreated",
                setting_style="bezel",
                certification_lab="ATELIER",
            )
        )
        self.assertFalse(pearl["care_advisory"]["ultrasonic_safe"])
        self.assertEqual(pearl["care_advisory"]["prong_inspection_interval_months"], 12)

    def test_validation_rejects_invalid_origin_or_weight(self) -> None:
        with self.assertRaises(ValueError):
            evaluate_piece(
                AppraisalRequest(
                    piece_name="Bad Origin",
                    gemstone_id="emerald",
                    metal_id="platinum",
                    carat_weight=1.5,
                    metal_weight_grams=5.0,
                    origin="kashmir",
                )
            )
        with self.assertRaises(ValueError):
            evaluate_piece(
                AppraisalRequest(
                    piece_name="Zero Carat",
                    gemstone_id="diamond",
                    metal_id="platinum",
                    carat_weight=0.0,
                    metal_weight_grams=5.0,
                )
            )

    def test_fingerprint_determinism(self) -> None:
        req = AppraisalRequest(
            piece_name="Ceylon Sapphire Solitaire",
            gemstone_id="sapphire",
            metal_id="platinum",
            carat_weight=1.75,
            metal_weight_grams=5.5,
            origin="ceylon",
            treatment="unheated",
        )
        first = evaluate_piece(req)
        second = evaluate_piece(req)
        self.assertEqual(first["fingerprint_sha256"], second["fingerprint_sha256"])


class StoreTests(unittest.TestCase):
    def test_seed_persistence_and_filtering(self) -> None:
        store = AppraisalStore(":memory:")
        try:
            all_items = store.list_appraisals()
            self.assertEqual(len(all_items), 3)
            emeralds = store.list_appraisals(gemstone_id="emerald")
            self.assertEqual(len(emeralds), 1)
            self.assertEqual(emeralds[0]["appraisal_id"], "SC-APP-2026-0003")

            summary = store.summary()
            self.assertEqual(summary["total_appraisals"], 3)
            self.assertEqual(summary["ultrasonic_restricted_count"], 1)
            self.assertGreater(summary["total_replacement_usd"], 40000.0)
        finally:
            store.close()


class HttpIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = create_server(host="127.0.0.1", port=0, db_path=":memory:")
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.server.store.close()

    def _request(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if data is not None else {}
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def test_health_and_catalog_endpoints(self) -> None:
        status, health = self._request("GET", "/healthz")
        self.assertEqual(status, 200)
        self.assertEqual(health["service"], "bespoke-gemology")
        self.assertEqual(health["gemstones_cataloged"], 5)

        status, stones = self._request("GET", "/api/v1/gemology/stones")
        self.assertEqual(status, 200)
        self.assertEqual(len(stones["stones"]), 5)

        status, metals = self._request("GET", "/api/v1/gemology/metals")
        self.assertEqual(status, 200)
        self.assertEqual(len(metals["metals"]), 4)

    def test_valuate_create_and_fetch_appraisal(self) -> None:
        payload = {
            "piece_id": "crescent-whisper-ring",
            "piece_name": "Crescent Moonstone Bezel Ring",
            "client_ref": "CL-2099",
            "gemstone_id": "moonstone",
            "metal_id": "sterling",
            "carat_weight": 3.4,
            "metal_weight_grams": 7.1,
            "clarity_grade": "ATELIER_SELECT",
            "color_grade": "PASTEL",
            "cut_grade": "CABOCHON",
            "origin": "sri_lanka",
            "treatment": "untreated",
            "setting_style": "bezel",
            "certification_lab": "ATELIER",
            "territory": "caribbean_insured",
        }
        status, val = self._request("POST", "/api/v1/gemology/valuate", payload)
        self.assertEqual(status, 200)
        self.assertFalse(val["care_advisory"]["ultrasonic_safe"])
        self.assertGreater(val["valuation"]["retail_replacement_value_usd"], 2000.0)

        status, created = self._request("POST", "/api/v1/appraisals", payload)
        self.assertEqual(status, 201)
        appraisal_id = created["appraisal_id"]
        self.assertTrue(appraisal_id.startswith("SC-APP-"))

        status, fetched = self._request("GET", f"/api/v1/appraisals/{appraisal_id}")
        self.assertEqual(status, 200)
        self.assertEqual(fetched["fingerprint_sha256"], val["fingerprint_sha256"])

        status, filtered = self._request("GET", "/api/v1/appraisals?client_ref=CL-2099")
        self.assertEqual(status, 200)
        self.assertEqual(filtered["count"], 1)

        status, summary = self._request("GET", "/api/v1/appraisals/summary")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(summary["total_appraisals"], 4)

    def test_error_handling_for_bad_requests_and_missing_records(self) -> None:
        status, err = self._request("POST", "/api/v1/gemology/valuate", {"piece_name": "Incomplete"})
        self.assertEqual(status, 400)
        self.assertIn("missing required fields", err["error"])

        status, err = self._request("GET", "/api/v1/appraisals/SC-APP-9999-9999")
        self.assertEqual(status, 404)
        self.assertIn("not found", err["error"])


if __name__ == "__main__":
    unittest.main()
