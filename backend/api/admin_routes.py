import os
import hmac
import logging
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from backend.api.routes import get_current_user_id
from backend.database.db import db
from backend.services.monitoring_service import monitoring_service
from backend.services.vercel_service import vercel_service
from backend.services.uptime_service import uptime_service

logger = logging.getLogger("feedbackiq.admin_routes")

admin_router = APIRouter()


class WebVitalPayload(BaseModel):
    name: str = Field(..., min_length=2, max_length=10)
    value: float = Field(..., ge=0.0)
    rating: Optional[str] = Field(None, max_length=32)
    page: str = Field("/", max_length=120)
    navigation_type: str = Field("navigate", max_length=40)


class PageviewPayload(BaseModel):
    path: str = Field(..., min_length=1, max_length=120)
    referrer: str = Field("", max_length=200)
    session_id: str = Field("", max_length=64)


class SecurityConfigUpdate(BaseModel):
    mode: Optional[str] = Field(None, pattern="^(monitor|enforce)$")
    add_blocked_ip: Optional[str] = Field(None, max_length=64)
    remove_blocked_ip: Optional[str] = Field(None, max_length=64)
    rate_limits: Optional[Dict[str, int]] = None


def require_admin_access(
    authorization: Optional[str] = Header(None),
    x_user_id: Optional[str] = Header(None),
    x_admin_key: Optional[str] = Header(None),
) -> Dict[str, Any]:
    """
    Protects sensitive /admin/* endpoints:
    1. If ADMIN_API_KEY is configured, a matching X-Admin-Key grants access.
    2. If Supabase is configured, requires a valid authenticated user (and matches ADMIN_EMAILS if set).
    3. In local development mode without Supabase/ADMIN_API_KEY, permits local admin access.
    """
    admin_key = os.getenv("ADMIN_API_KEY", "").strip()
    if admin_key and x_admin_key:
        if hmac.compare_digest(x_admin_key.strip(), admin_key):
            return {"authorized": True, "auth_type": "admin_key"}

    user_id = get_current_user_id(authorization=authorization, x_user_id=x_user_id)
    admin_emails_raw = os.getenv("ADMIN_EMAILS", "").strip()
    admin_emails = [e.strip().lower() for e in admin_emails_raw.split(",") if e.strip()]

    if db.use_supabase and db.supabase:
        if not user_id and not admin_key:
            raise HTTPException(status_code=401, detail="Authentication required to access Admin Console.")
        if admin_emails and authorization and authorization.startswith("Bearer "):
            token = authorization.split("Bearer ")[1].strip()
            try:
                res = db.supabase.auth.get_user(token)
                email = (res.user.email or "").lower() if res and res.user else ""
                if email not in admin_emails:
                    raise HTTPException(status_code=403, detail="Admin privileges required.")
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(status_code=401, detail="Invalid or expired authentication token.")
        if user_id:
            return {"authorized": True, "auth_type": "supabase_jwt", "user_id": user_id}

    if admin_key and not x_admin_key:
        raise HTTPException(status_code=401, detail="Admin API key or authenticated session required.")

    return {"authorized": True, "auth_type": "local_dev", "user_id": user_id}


# ==========================================================
# CLIENT TELEMETRY INGESTION (REAL BROWSER DATA ONLY)
# ==========================================================

@admin_router.post("/telemetry/vitals")
def ingest_web_vital(payload: WebVitalPayload):
    accepted = monitoring_service.record_web_vital(
        name=payload.name,
        value=payload.value,
        rating=payload.rating,
        page=payload.page,
        navigation_type=payload.navigation_type,
    )
    if not accepted:
        raise HTTPException(status_code=400, detail="Unsupported Web Vital metric name.")
    return {"recorded": True, "metric": payload.name.upper()}


@admin_router.post("/telemetry/pageview")
def ingest_pageview(payload: PageviewPayload, request: Request):
    ua = request.headers.get("user-agent", "")
    monitoring_service.record_pageview(
        path=payload.path,
        referrer=payload.referrer,
        session_id=payload.session_id,
        user_agent=ua,
    )
    return {"recorded": True}


# ==========================================================
# PROTECTED ADMIN & MONITORING ENDPOINTS
# ==========================================================

@admin_router.get("/admin/overview")
def get_admin_overview(
    range_hours: int = Query(24, ge=1, le=720),
    _admin: Dict[str, Any] = Depends(require_admin_access),
):
    api_metrics = monitoring_service.get_api_metrics(range_hours=range_hours)
    perf = monitoring_service.get_performance_summary()
    security = monitoring_service.get_security_summary()
    analytics = monitoring_service.get_local_web_analytics(range_hours=range_hours)
    vercel_data = vercel_service.get_project_and_resources()
    uptime_data = uptime_service.get_uptime_overview(include_live_probe=False)

    return {
        "range_hours": range_hours,
        "auth_mode": _admin.get("auth_type"),
        "integrations": {
            "vercel_api": vercel_data.get("configured", False),
            "uptimerobot": uptime_data["uptimerobot"].get("configured", False),
            "supabase": db.use_supabase,
            "rate_limit_mode": security["mode"],
        },
        "api_summary": {
            "total_requests": api_metrics["total_requests"],
            "error_rate_pct": api_metrics["error_rate_pct"],
            "avg_latency_ms": api_metrics["avg_latency_ms"],
            "p95_latency_ms": api_metrics["p95_latency_ms"],
        },
        "analytics_summary": {
            "total_pageviews": analytics["total_pageviews"],
            "unique_visitors": analytics["unique_visitors"],
        },
        "performance_summary": perf,
        "security_summary": {
            "mode": security["mode"],
            "total_events": security["total_events"],
            "blocked_ips_count": len(security["blocked_ips"]),
            "rate_limit_hits": security["rate_limit_hits"],
        },
        "vercel": vercel_data,
        "uptimerobot_configured": uptime_data["uptimerobot"].get("configured", False),
    }


@admin_router.get("/admin/analytics")
def get_admin_analytics(
    range_hours: int = Query(24, ge=1, le=720),
    _admin: Dict[str, Any] = Depends(require_admin_access),
):
    local_analytics = monitoring_service.get_local_web_analytics(range_hours=range_hours)
    return {
        "range_hours": range_hours,
        "application_telemetry": local_analytics,
        "vercel_api_configured": vercel_service.is_configured(),
    }


@admin_router.get("/admin/performance")
def get_admin_performance(_admin: Dict[str, Any] = Depends(require_admin_access)):
    return monitoring_service.get_performance_summary()


@admin_router.get("/admin/security")
def get_admin_security(_admin: Dict[str, Any] = Depends(require_admin_access)):
    local_sec = monitoring_service.get_security_summary()
    vercel_fw = vercel_service.get_firewall_status()
    return {
        "local_protection": local_sec,
        "vercel_firewall": vercel_fw,
    }


@admin_router.post("/admin/security/config")
def update_admin_security(
    payload: SecurityConfigUpdate,
    _admin: Dict[str, Any] = Depends(require_admin_access),
):
    updated = monitoring_service.update_security_config(
        mode=payload.mode,
        add_blocked_ip=payload.add_blocked_ip,
        remove_blocked_ip=payload.remove_blocked_ip,
        rate_limits=payload.rate_limits,
    )
    return {"updated": True, "local_protection": updated}


@admin_router.get("/admin/api-monitoring")
def get_admin_api_monitoring(
    range_hours: int = Query(24, ge=1, le=720),
    _admin: Dict[str, Any] = Depends(require_admin_access),
):
    return monitoring_service.get_api_metrics(range_hours=range_hours)


@admin_router.get("/admin/vercel-resources")
def get_admin_vercel_resources(_admin: Dict[str, Any] = Depends(require_admin_access)):
    return vercel_service.get_project_and_resources()


@admin_router.get("/admin/uptime")
def get_admin_uptime(
    probe: bool = Query(True),
    _admin: Dict[str, Any] = Depends(require_admin_access),
):
    return uptime_service.get_uptime_overview(include_live_probe=probe)
