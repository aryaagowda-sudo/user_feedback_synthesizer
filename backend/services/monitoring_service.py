import os
import re
import json
import time
import threading
import logging
from collections import deque, defaultdict
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional, Tuple
from urllib.parse import unquote

logger = logging.getLogger("feedbackiq.monitoring")

STATE_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "monitoring_state.json")

SUSPICIOUS_PATTERNS = [
    (re.compile(r"(\.\./|\.\.\\|%2e%2e)", re.IGNORECASE), "Path Traversal Attempt"),
    (re.compile(r"(<script|javascript:|onerror=|onload=)", re.IGNORECASE), "XSS Payload Signature"),
    (re.compile(r"(union\s+select|drop\s+table|;--|'\s+or\s+'1'='1)", re.IGNORECASE), "SQL Injection Signature"),
    (re.compile(r"(/\.env|/\.git|/wp-login\.php|/wp-admin|/phpmyadmin)", re.IGNORECASE), "Sensitive Path Probe"),
]

BOT_UA_PATTERN = re.compile(
    r"(sqlmap|nikto|nmap|masscan|zgrab|gobuster|dirbuster|python-requests|curl/|wget/|scrapy|headless)",
    re.IGNORECASE,
)

# Official Google Core Web Vitals thresholds
CWV_THRESHOLDS = {
    "LCP": (2500.0, 4000.0),   # ms
    "INP": (200.0, 500.0),     # ms
    "CLS": (0.1, 0.25),        # unitless
    "FCP": (1800.0, 3000.0),   # ms
    "TTFB": (800.0, 1800.0),   # ms
}


def mask_ip(ip: str) -> str:
    """Partially masks an IP address for privacy-safe logging."""
    if not ip:
        return "unknown"
    if "." in ip:
        parts = ip.split(".")
        if len(parts) == 4:
            return f"{parts[0]}.{parts[1]}.{parts[2]}.xxx"
    if ":" in ip:
        parts = ip.split(":")
        return ":".join(parts[:3]) + "::xxxx"
    return ip


def parse_user_agent(ua: str) -> Tuple[str, str]:
    """Extracts coarse browser and device category from User-Agent."""
    if not ua:
        return "Unknown", "Unknown"
    ua_lower = ua.lower()
    device = "Mobile" if any(k in ua_lower for k in ["iphone", "android", "mobile"]) else "Desktop"
    if "edg/" in ua_lower:
        browser = "Edge"
    elif "chrome/" in ua_lower and "edg/" not in ua_lower:
        browser = "Chrome"
    elif "firefox/" in ua_lower:
        browser = "Firefox"
    elif "safari/" in ua_lower and "chrome/" not in ua_lower:
        browser = "Safari"
    elif BOT_UA_PATTERN.search(ua):
        browser = "Automated/Bot"
        device = "Bot"
    else:
        browser = "Other"
    return browser, device


class MonitoringService:
    """
    Real-time API telemetry, sliding-window rate limiting, suspicious request detection,
    Core Web Vitals storage, and lightweight application pageview tracking.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self.request_logs: deque = deque(maxlen=1000)
        self.security_events: deque = deque(maxlen=500)
        self.web_vitals: deque = deque(maxlen=500)
        self.pageviews: deque = deque(maxlen=1000)
        self._rate_buckets: Dict[str, deque] = defaultdict(deque)

        self.mode: str = os.getenv("RATE_LIMIT_MODE", "monitor").strip().lower()
        if self.mode not in ("monitor", "enforce"):
            self.mode = "monitor"

        self.rate_limits: Dict[str, int] = {
            "ingestion": int(os.getenv("RATE_LIMIT_INGESTION_RPM", "20")),
            "ai": int(os.getenv("RATE_LIMIT_AI_RPM", "30")),
            "ml": int(os.getenv("RATE_LIMIT_ML_RPM", "20")),
            "admin": int(os.getenv("RATE_LIMIT_ADMIN_RPM", "60")),
            "general": int(os.getenv("RATE_LIMIT_GENERAL_RPM", "120")),
        }

        env_blocked = os.getenv("BLOCKED_IPS", "")
        self.blocked_ips: List[str] = [
            ip.strip() for ip in env_blocked.split(",") if ip.strip()
        ]
        self._load_state()

    def _load_state(self):
        try:
            if os.path.exists(STATE_PATH):
                with open(STATE_PATH, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data.get("mode"), str) and data["mode"] in ("monitor", "enforce"):
                    self.mode = data["mode"]
                if isinstance(data.get("blocked_ips"), list):
                    for ip in data["blocked_ips"]:
                        if ip and ip not in self.blocked_ips:
                            self.blocked_ips.append(ip)
                if isinstance(data.get("rate_limits"), dict):
                    for k, v in data["rate_limits"].items():
                        if k in self.rate_limits and isinstance(v, int) and v > 0:
                            self.rate_limits[k] = v
        except (OSError, json.JSONDecodeError) as e:
            logger.debug(f"Monitoring state load skipped: {e}")

    def _save_state(self):
        try:
            os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
            with open(STATE_PATH, "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "mode": self.mode,
                        "blocked_ips": self.blocked_ips,
                        "rate_limits": self.rate_limits,
                    },
                    f,
                    indent=2,
                )
        except OSError as e:
            logger.debug(f"Monitoring state save skipped: {e}")

    def classify_endpoint(self, path: str) -> str:
        if any(p in path for p in ("/upload", "/analyze")):
            return "ingestion"
        if any(p in path for p in ("/chat", "/summarize", "/historical-intelligence")):
            return "ai"
        if "/ml/" in path:
            return "ml"
        if "/admin/" in path:
            return "admin"
        return "general"

    def inspect_request(self, client_ip: str, method: str, path: str, query: str, user_agent: str) -> Dict[str, Any]:
        """
        Evaluates IP blocklist, suspicious signatures, bot traffic, and sliding-window rate limits.
        Returns action ('allow' | 'block' | 'rate_limit') and security metadata.
        """
        now = time.time()
        now_iso = datetime.now(timezone.utc).isoformat()
        masked = mask_ip(client_ip)
        flagged_reasons: List[str] = []

        with self._lock:
            # 1. IP Blocklist check
            if client_ip in self.blocked_ips:
                event = {
                    "timestamp": now_iso,
                    "type": "blocked_ip",
                    "severity": "high",
                    "ip": masked,
                    "method": method,
                    "path": path,
                    "reason": "IP matches configured blocklist",
                    "action_taken": "blocked" if self.mode == "enforce" else "monitored",
                }
                self.security_events.appendleft(event)
                if self.mode == "enforce":
                    return {"action": "block", "status_code": 403, "reason": "IP address blocked by security policy"}

            # 2. Suspicious payload / path probe detection (decode URL encoding first)
            raw_target = f"{path}?{query}" if query else path
            target_str = unquote(raw_target)
            for pattern, label in SUSPICIOUS_PATTERNS:
                if pattern.search(target_str):
                    flagged_reasons.append(label)

            # 3. Automated bot User-Agent detection (exclude legitimate health/test clients)
            if user_agent and BOT_UA_PATTERN.search(user_agent) and path not in ("/health", "/"):
                flagged_reasons.append("Automated/Scraper User-Agent")

            if flagged_reasons:
                event = {
                    "timestamp": now_iso,
                    "type": "suspicious_request",
                    "severity": "medium",
                    "ip": masked,
                    "method": method,
                    "path": path,
                    "reason": "; ".join(flagged_reasons),
                    "action_taken": "blocked" if (self.mode == "enforce" and "Attempt" in flagged_reasons[0]) else "flagged",
                }
                self.security_events.appendleft(event)

            # 4. Sliding-window rate limiting (60s window)
            group = self.classify_endpoint(path)
            limit = self.rate_limits.get(group, 120)
            bucket_key = f"{client_ip}:{group}"
            bucket = self._rate_buckets[bucket_key]
            cutoff = now - 60.0
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            bucket.append(now)

            if len(bucket) > limit:
                event = {
                    "timestamp": now_iso,
                    "type": "rate_limit_exceeded",
                    "severity": "medium",
                    "ip": masked,
                    "method": method,
                    "path": path,
                    "reason": f"Exceeded {limit} req/min for '{group}' endpoints ({len(bucket)} req/min)",
                    "action_taken": "rate_limited" if self.mode == "enforce" else "monitored",
                }
                self.security_events.appendleft(event)
                if self.mode == "enforce":
                    return {
                        "action": "rate_limit",
                        "status_code": 429,
                        "reason": f"Rate limit exceeded ({limit} requests/min for {group}).",
                    }

        return {"action": "allow", "flagged": bool(flagged_reasons), "reasons": flagged_reasons}

    def record_request(self, method: str, path: str, status_code: int, latency_ms: float, client_ip: str, user_agent: str):
        browser, device = parse_user_agent(user_agent)
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "epoch": time.time(),
            "method": method,
            "path": path,
            "status_code": status_code,
            "latency_ms": round(latency_ms, 2),
            "ip": mask_ip(client_ip),
            "browser": browser,
            "device": device,
        }
        with self._lock:
            self.request_logs.appendleft(entry)

    def record_web_vital(self, name: str, value: float, rating: Optional[str] = None, page: str = "/", navigation_type: str = "navigate"):
        metric_name = name.upper().strip()
        if metric_name not in CWV_THRESHOLDS:
            return False
        good_max, poor_min = CWV_THRESHOLDS[metric_name]
        computed_rating = rating
        if not computed_rating:
            if value <= good_max:
                computed_rating = "good"
            elif value <= poor_min:
                computed_rating = "needs-improvement"
            else:
                computed_rating = "poor"

        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "epoch": time.time(),
            "name": metric_name,
            "value": round(float(value), 4),
            "rating": computed_rating,
            "page": page[:120],
            "navigation_type": navigation_type,
        }
        with self._lock:
            self.web_vitals.appendleft(entry)
        return True

    def record_pageview(self, path: str, referrer: str = "", session_id: str = "", user_agent: str = ""):
        browser, device = parse_user_agent(user_agent)
        ref_clean = referrer.strip()[:200] if referrer else "Direct / None"
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "epoch": time.time(),
            "path": path[:120] or "/",
            "referrer": ref_clean,
            "session_id": session_id[:64] if session_id else "anonymous",
            "browser": browser,
            "device": device,
        }
        with self._lock:
            self.pageviews.appendleft(entry)

    def get_api_metrics(self, range_hours: int = 24) -> Dict[str, Any]:
        cutoff = time.time() - (range_hours * 3600)
        with self._lock:
            logs = [r for r in self.request_logs if r["epoch"] >= cutoff]

        total = len(logs)
        if total == 0:
            return {
                "total_requests": 0,
                "error_count": 0,
                "error_rate_pct": 0.0,
                "avg_latency_ms": 0.0,
                "p95_latency_ms": 0.0,
                "status_breakdown": [],
                "top_endpoints": [],
                "recent_requests": [],
                "time_series": [],
            }

        latencies = sorted(r["latency_ms"] for r in logs)
        p95_idx = min(len(latencies) - 1, int(len(latencies) * 0.95))
        errors = sum(1 for r in logs if r["status_code"] >= 400)

        status_counts: Dict[str, int] = defaultdict(int)
        endpoint_stats: Dict[str, Dict[str, Any]] = {}
        hour_buckets: Dict[str, Dict[str, Any]] = {}

        for r in logs:
            bucket_label = f"{r['status_code'] // 100}xx"
            status_counts[bucket_label] += 1

            ep = r["path"]
            if ep not in endpoint_stats:
                endpoint_stats[ep] = {"path": ep, "count": 0, "errors": 0, "total_ms": 0.0}
            endpoint_stats[ep]["count"] += 1
            endpoint_stats[ep]["total_ms"] += r["latency_ms"]
            if r["status_code"] >= 400:
                endpoint_stats[ep]["errors"] += 1

            dt = datetime.fromtimestamp(r["epoch"], tz=timezone.utc)
            h_key = dt.strftime("%Y-%m-%d %H:00")
            if h_key not in hour_buckets:
                hour_buckets[h_key] = {"time": dt.strftime("%H:%M"), "sort_key": h_key, "requests": 0, "errors": 0}
            hour_buckets[h_key]["requests"] += 1
            if r["status_code"] >= 400:
                hour_buckets[h_key]["errors"] += 1

        top_endpoints = sorted(
            [
                {
                    "path": v["path"],
                    "requests": v["count"],
                    "errors": v["errors"],
                    "avg_latency_ms": round(v["total_ms"] / v["count"], 2),
                }
                for v in endpoint_stats.values()
            ],
            key=lambda x: x["requests"],
            reverse=True,
        )[:15]

        time_series = sorted(hour_buckets.values(), key=lambda x: x["sort_key"])

        return {
            "total_requests": total,
            "error_count": errors,
            "error_rate_pct": round((errors / total) * 100, 2),
            "avg_latency_ms": round(sum(latencies) / total, 2),
            "p95_latency_ms": round(latencies[p95_idx], 2),
            "status_breakdown": [{"status": k, "count": v} for k, v in sorted(status_counts.items())],
            "top_endpoints": top_endpoints,
            "recent_requests": logs[:30],
            "time_series": time_series,
        }

    def get_performance_summary(self) -> Dict[str, Any]:
        with self._lock:
            vitals = list(self.web_vitals)

        grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for v in vitals:
            grouped[v["name"]].append(v)

        metrics = {}
        recommendations = []
        for name, (good_max, poor_min) in CWV_THRESHOLDS.items():
            samples = grouped.get(name, [])
            if not samples:
                metrics[name] = {
                    "name": name,
                    "samples": 0,
                    "p75": None,
                    "latest": None,
                    "rating": "no-data",
                    "good_threshold": good_max,
                    "poor_threshold": poor_min,
                }
                continue

            vals = sorted(s["value"] for s in samples)
            p75_val = vals[min(len(vals) - 1, int(len(vals) * 0.75))]
            latest = samples[0]
            rating = "good" if p75_val <= good_max else ("needs-improvement" if p75_val <= poor_min else "poor")
            metrics[name] = {
                "name": name,
                "samples": len(samples),
                "p75": round(p75_val, 3 if name == "CLS" else 1),
                "latest": latest["value"],
                "rating": rating,
                "good_threshold": good_max,
                "poor_threshold": poor_min,
            }
            if rating != "good":
                recommendations.append(
                    f"{name} p75 is {metrics[name]['p75']} ({rating}). Target <= {good_max}."
                )

        return {
            "has_data": len(vitals) > 0,
            "total_samples": len(vitals),
            "metrics": metrics,
            "recent_samples": vitals[:25],
            "recommendations": recommendations,
        }

    def get_security_summary(self) -> Dict[str, Any]:
        with self._lock:
            events = list(self.security_events)
            mode = self.mode
            blocked = list(self.blocked_ips)
            limits = dict(self.rate_limits)

        bot_count = sum(1 for e in events if "Bot" in e.get("reason", "") or "Automated" in e.get("reason", ""))
        rate_limit_hits = sum(1 for e in events if e.get("type") == "rate_limit_exceeded")
        suspicious_count = sum(1 for e in events if e.get("type") == "suspicious_request")

        return {
            "mode": mode,
            "blocked_ips": blocked,
            "rate_limits": limits,
            "total_events": len(events),
            "bot_detections": bot_count,
            "rate_limit_hits": rate_limit_hits,
            "suspicious_requests": suspicious_count,
            "recent_events": events[:40],
        }

    def get_local_web_analytics(self, range_hours: int = 24) -> Dict[str, Any]:
        cutoff = time.time() - (range_hours * 3600)
        with self._lock:
            views = [v for v in self.pageviews if v["epoch"] >= cutoff]

        unique_sessions = len({v["session_id"] for v in views})
        page_counts: Dict[str, int] = defaultdict(int)
        ref_counts: Dict[str, int] = defaultdict(int)
        browser_counts: Dict[str, int] = defaultdict(int)
        device_counts: Dict[str, int] = defaultdict(int)
        bucket_counts: Dict[str, Dict[str, Any]] = {}

        for v in views:
            page_counts[v["path"]] += 1
            ref_counts[v["referrer"]] += 1
            browser_counts[v["browser"]] += 1
            device_counts[v["device"]] += 1

            dt = datetime.fromtimestamp(v["epoch"], tz=timezone.utc)
            b_key = dt.strftime("%Y-%m-%d %H:00") if range_hours <= 48 else dt.strftime("%Y-%m-%d")
            b_label = dt.strftime("%H:%M") if range_hours <= 48 else dt.strftime("%b %d")
            if b_key not in bucket_counts:
                bucket_counts[b_key] = {"label": b_label, "sort_key": b_key, "pageviews": 0, "sessions": set()}
            bucket_counts[b_key]["pageviews"] += 1
            bucket_counts[b_key]["sessions"].add(v["session_id"])

        trend = [
            {"label": b["label"], "pageviews": b["pageviews"], "visitors": len(b["sessions"])}
            for b in sorted(bucket_counts.values(), key=lambda x: x["sort_key"])
        ]

        return {
            "source": "application_telemetry",
            "total_pageviews": len(views),
            "unique_visitors": unique_sessions,
            "top_pages": [{"path": k, "views": v} for k, v in sorted(page_counts.items(), key=lambda x: x[1], reverse=True)[:10]],
            "referrers": [{"source": k, "visits": v} for k, v in sorted(ref_counts.items(), key=lambda x: x[1], reverse=True)[:10]],
            "browsers": [{"name": k, "count": v} for k, v in sorted(browser_counts.items(), key=lambda x: x[1], reverse=True)],
            "devices": [{"name": k, "count": v} for k, v in sorted(device_counts.items(), key=lambda x: x[1], reverse=True)],
            "trend": trend,
        }

    def update_security_config(
        self,
        mode: Optional[str] = None,
        add_blocked_ip: Optional[str] = None,
        remove_blocked_ip: Optional[str] = None,
        rate_limits: Optional[Dict[str, int]] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            if mode in ("monitor", "enforce"):
                self.mode = mode
            if add_blocked_ip:
                ip = add_blocked_ip.strip()
                if ip and ip not in self.blocked_ips:
                    self.blocked_ips.append(ip)
            if remove_blocked_ip:
                ip = remove_blocked_ip.strip()
                self.blocked_ips = [x for x in self.blocked_ips if x != ip]
            if rate_limits:
                for k, v in rate_limits.items():
                    if k in self.rate_limits and isinstance(v, int) and 1 <= v <= 10000:
                        self.rate_limits[k] = v
            self._save_state()
        return self.get_security_summary()


monitoring_service = MonitoringService()
