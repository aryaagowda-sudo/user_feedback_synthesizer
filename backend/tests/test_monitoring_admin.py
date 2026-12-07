"""
FeedbackIQ — Operations, Telemetry, Security & Admin Console Test Suite
"""

import unittest
from fastapi.testclient import TestClient
from backend.main import app


class TestMonitoringAndAdmin(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_01_telemetry_web_vitals_and_validation(self):
        r = self.client.post("/telemetry/vitals", json={
            "name": "LCP",
            "value": 1420.5,
            "page": "/dashboard",
            "navigation_type": "navigate",
        })
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json().get("recorded"))

        bad = self.client.post("/telemetry/vitals", json={
            "name": "BAD",
            "value": 100.0,
        })
        self.assertEqual(bad.status_code, 400)

    def test_02_telemetry_pageview_ingestion(self):
        r = self.client.post("/telemetry/pageview", json={
            "path": "/admin",
            "referrer": "https://github.com",
            "session_id": "test_sess_01",
        })
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json().get("recorded"))

    def test_03_admin_overview_and_analytics(self):
        r_ov = self.client.get("/admin/overview?range_hours=24")
        self.assertEqual(r_ov.status_code, 200)
        data = r_ov.json()
        self.assertIn("integrations", data)
        self.assertIn("api_summary", data)
        self.assertIn("performance_summary", data)

        r_an = self.client.get("/admin/analytics?range_hours=24")
        self.assertEqual(r_an.status_code, 200)
        tel = r_an.json().get("application_telemetry", {})
        self.assertGreaterEqual(tel.get("total_pageviews", 0), 1)

    def test_04_admin_performance_and_api_monitoring(self):
        r_perf = self.client.get("/admin/performance")
        self.assertEqual(r_perf.status_code, 200)
        self.assertIn("LCP", r_perf.json().get("metrics", {}))

        r_api = self.client.get("/admin/api-monitoring?range_hours=24")
        self.assertEqual(r_api.status_code, 200)
        self.assertGreaterEqual(r_api.json().get("total_requests", 0), 1)

    def test_05_security_suspicious_detection_and_config(self):
        # Suspicious path probe should be logged in monitor mode
        _ = self.client.get("/feedback?q=<script>alert(1)</script>")

        r_sec = self.client.get("/admin/security")
        self.assertEqual(r_sec.status_code, 200)
        sec = r_sec.json()["local_protection"]
        self.assertIn(sec["mode"], ("monitor", "enforce"))
        self.assertGreaterEqual(sec["suspicious_requests"], 1)

        # Add & remove test blocked IP cleanly
        r_add = self.client.post("/admin/security/config", json={"add_blocked_ip": "198.51.100.99"})
        self.assertEqual(r_add.status_code, 200)
        self.assertIn("198.51.100.99", r_add.json()["local_protection"]["blocked_ips"])

        r_rem = self.client.post("/admin/security/config", json={"remove_blocked_ip": "198.51.100.99"})
        self.assertEqual(r_rem.status_code, 200)
        self.assertNotIn("198.51.100.99", r_rem.json()["local_protection"]["blocked_ips"])

    def test_06_vercel_and_uptime_honest_unconfigured_state(self):
        r_v = self.client.get("/admin/vercel-resources")
        self.assertEqual(r_v.status_code, 200)
        self.assertIn("configured", r_v.json())

        r_u = self.client.get("/admin/uptime?probe=false")
        self.assertEqual(r_u.status_code, 200)
        self.assertIn("uptimerobot", r_u.json())


if __name__ == "__main__":
    unittest.main()
