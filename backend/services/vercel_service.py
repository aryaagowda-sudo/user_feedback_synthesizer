import os
import time
import logging
from typing import Dict, Any, Optional, List
import httpx

logger = logging.getLogger("feedbackiq.vercel")

VERCEL_API_BASE = "https://api.vercel.com"


class VercelService:
    """
    Secure server-side integration with Vercel REST APIs.
    Never exposes VERCEL_TOKEN to clients. Uses in-memory TTL caching to avoid rate limits.
    """

    def __init__(self, cache_ttl_seconds: int = 60):
        self.cache_ttl = cache_ttl_seconds
        self._cache: Dict[str, tuple[float, Any]] = {}

    def _get_config(self) -> Dict[str, str]:
        return {
            "token": os.getenv("VERCEL_TOKEN", "").strip(),
            "project_id": os.getenv("VERCEL_PROJECT_ID", "").strip(),
            "team_id": os.getenv("VERCEL_TEAM_ID", "").strip(),
        }

    def is_configured(self) -> bool:
        cfg = self._get_config()
        return bool(cfg["token"] and cfg["project_id"])

    def _get_cached(self, key: str) -> Optional[Any]:
        entry = self._cache.get(key)
        if not entry:
            return None
        ts, val = entry
        if time.time() - ts <= self.cache_ttl:
            return val
        return None

    def _set_cached(self, key: str, val: Any):
        self._cache[key] = (time.time(), val)

    def _request(self, method: str, path: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        cfg = self._get_config()
        if not cfg["token"]:
            return {"ok": False, "error": "VERCEL_TOKEN not configured"}

        req_params = dict(params or {})
        if cfg["team_id"] and "teamId" not in req_params:
            req_params["teamId"] = cfg["team_id"]

        headers = {
            "Authorization": f"Bearer {cfg['token']}",
            "Content-Type": "application/json",
        }
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.request(method, f"{VERCEL_API_BASE}{path}", params=req_params, headers=headers)
                if resp.status_code >= 400:
                    return {
                        "ok": False,
                        "status_code": resp.status_code,
                        "error": f"Vercel API returned {resp.status_code}",
                    }
                return {"ok": True, "data": resp.json()}
        except Exception as e:
            logger.warning(f"Vercel API request error ({path}): {e}")
            return {"ok": False, "error": str(e)}

    def get_project_and_resources(self) -> Dict[str, Any]:
        cfg = self._get_config()
        if not self.is_configured():
            return {
                "configured": False,
                "required_env": ["VERCEL_TOKEN", "VERCEL_PROJECT_ID", "VERCEL_TEAM_ID (optional)"],
                "project": None,
                "deployments": [],
            }

        cached = self._get_cached("project_resources")
        if cached:
            return cached

        proj_res = self._request("GET", f"/v9/projects/{cfg['project_id']}")
        dep_res = self._request("GET", "/v6/deployments", {"projectId": cfg["project_id"], "limit": 15})

        deployments: List[Dict[str, Any]] = []
        if dep_res.get("ok"):
            for d in dep_res["data"].get("deployments", []):
                meta = d.get("meta", {}) or {}
                deployments.append({
                    "id": d.get("uid") or d.get("id"),
                    "name": d.get("name"),
                    "url": d.get("url"),
                    "state": d.get("state") or d.get("readyState"),
                    "target": d.get("target") or "preview",
                    "created_at": d.get("created") or d.get("createdAt"),
                    "ready_at": d.get("ready"),
                    "commit_sha": meta.get("githubCommitSha", "")[:7],
                    "commit_message": meta.get("githubCommitMessage", ""),
                    "branch": meta.get("githubCommitRef", ""),
                    "creator": (d.get("creator") or {}).get("username", ""),
                })

        project_info = None
        if proj_res.get("ok"):
            p = proj_res["data"]
            project_info = {
                "id": p.get("id"),
                "name": p.get("name"),
                "framework": p.get("framework"),
                "node_version": p.get("nodeVersion"),
                "updated_at": p.get("updatedAt"),
                "sso_protection": (p.get("ssoProtection") or {}).get("enabled", False),
                "password_protection": (p.get("passwordProtection") or {}).get("enabled", False),
            }

        result = {
            "configured": True,
            "project": project_info,
            "deployments": deployments,
            "error": proj_res.get("error") if not proj_res.get("ok") else None,
        }
        self._set_cached("project_resources", result)
        return result

    def get_firewall_status(self) -> Dict[str, Any]:
        cfg = self._get_config()
        if not self.is_configured():
            return {
                "configured": False,
                "required_env": ["VERCEL_TOKEN", "VERCEL_PROJECT_ID"],
            }

        cached = self._get_cached("firewall_status")
        if cached:
            return cached

        fw_res = self._request("GET", "/v1/security/firewall/config", {"projectId": cfg["project_id"]})
        atk_res = self._request("GET", "/v1/security/attack-status", {"projectId": cfg["project_id"]})

        result = {
            "configured": True,
            "firewall_available": fw_res.get("ok", False),
            "firewall": fw_res.get("data") if fw_res.get("ok") else None,
            "attack_status": atk_res.get("data") if atk_res.get("ok") else None,
            "error": fw_res.get("error") if not fw_res.get("ok") else None,
        }
        self._set_cached("firewall_status", result)
        return result


vercel_service = VercelService()
