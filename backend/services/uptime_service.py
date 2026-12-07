import os
import time
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Optional, List
import httpx

logger = logging.getLogger("feedbackiq.uptime")


class UptimeService:
    """
    Website uptime & availability monitoring via UptimeRobot API v2
    plus live HTTP health probes for the public Vercel frontend.
    """

    def __init__(self, cache_ttl_seconds: int = 60):
        self.cache_ttl = cache_ttl_seconds
        self._cache: Dict[str, tuple[float, Any]] = {}

    def is_uptimerobot_configured(self) -> bool:
        return bool(os.getenv("UPTIMEROBOT_API_KEY", "").strip())

    def get_public_site_url(self) -> str:
        return os.getenv("PUBLIC_SITE_URL", "https://feedbackiq-wheat.vercel.app").strip()

    def probe_url(self, url: str) -> Dict[str, Any]:
        start = time.perf_counter()
        try:
            with httpx.Client(timeout=8.0, follow_redirects=True) as client:
                resp = client.get(url)
                elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
                return {
                    "url": url,
                    "reachable": resp.status_code < 500,
                    "status_code": resp.status_code,
                    "response_time_ms": elapsed_ms,
                    "checked_at": datetime.now(timezone.utc).isoformat(),
                    "error": None,
                }
        except Exception as e:
            elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
            return {
                "url": url,
                "reachable": False,
                "status_code": None,
                "response_time_ms": elapsed_ms,
                "checked_at": datetime.now(timezone.utc).isoformat(),
                "error": str(e),
            }

    def get_uptimerobot_monitors(self) -> Dict[str, Any]:
        api_key = os.getenv("UPTIMEROBOT_API_KEY", "").strip()
        if not api_key:
            return {
                "configured": False,
                "required_env": ["UPTIMEROBOT_API_KEY"],
                "monitors": [],
            }

        cached = self._cache.get("uptimerobot")
        if cached and time.time() - cached[0] <= self.cache_ttl:
            return cached[1]

        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(
                    "https://api.uptimerobot.com/v2/getMonitors",
                    data={
                        "api_key": api_key,
                        "format": "json",
                        "custom_uptime_ratios": "1-7-30",
                        "response_times": "1",
                        "logs": "1",
                        "logs_limit": "10",
                    },
                )
                data = resp.json()
                if data.get("stat") != "ok":
                    return {
                        "configured": True,
                        "monitors": [],
                        "error": (data.get("error") or {}).get("message", "UptimeRobot API error"),
                    }

                monitors: List[Dict[str, Any]] = []
                for m in data.get("monitors", []):
                    ratios = str(m.get("custom_uptime_ratio", "")).split("-")
                    monitors.append({
                        "id": m.get("id"),
                        "friendly_name": m.get("friendly_name"),
                        "url": m.get("url"),
                        "status": m.get("status"),  # 2=up, 8=seems down, 9=down, 0=paused
                        "uptime_24h": float(ratios[0]) if len(ratios) > 0 and ratios[0] else None,
                        "uptime_7d": float(ratios[1]) if len(ratios) > 1 and ratios[1] else None,
                        "uptime_30d": float(ratios[2]) if len(ratios) > 2 and ratios[2] else None,
                        "average_response_time": m.get("average_response_time"),
                        "response_times": m.get("response_times", [])[:15],
                        "logs": m.get("logs", [])[:10],
                    })

                result = {"configured": True, "monitors": monitors, "error": None}
                self._cache["uptimerobot"] = (time.time(), result)
                return result
        except Exception as e:
            logger.warning(f"UptimeRobot fetch error: {e}")
            return {"configured": True, "monitors": [], "error": str(e)}

    def get_uptime_overview(self, include_live_probe: bool = True) -> Dict[str, Any]:
        site_url = self.get_public_site_url()
        probe = self.probe_url(site_url) if include_live_probe else None
        ur = self.get_uptimerobot_monitors()
        return {
            "public_site_url": site_url,
            "live_probe": probe,
            "uptimerobot": ur,
        }


uptime_service = UptimeService()
