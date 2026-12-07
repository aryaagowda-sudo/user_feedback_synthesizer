import { track } from '@vercel/analytics';
import { onLCP, onINP, onCLS, onFCP, onTTFB } from 'web-vitals';
import { api } from './api';

const GA4_ID = (import.meta.env.VITE_GA4_MEASUREMENT_ID || '').trim();
const CLARITY_ID = (import.meta.env.VITE_CLARITY_PROJECT_ID || '').trim();
const CONSENT_STORAGE_KEY = 'feedbackiq_analytics_consent';
const SESSION_STORAGE_KEY = 'feedbackiq_session_id';

let gaInitialized = false;
let clarityInitialized = false;
let vitalsInitialized = false;

function getSessionId() {
  try {
    let sid = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!sid) {
      sid = `sess_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
      sessionStorage.setItem(SESSION_STORAGE_KEY, sid);
    }
    return sid;
  } catch {
    return 'anonymous';
  }
}

export function getAnalyticsConsent() {
  try {
    return localStorage.getItem(CONSENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAnalyticsConsent(status) {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, status);
  } catch {
    // Ignore storage errors
  }

  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: status === 'granted' ? 'granted' : 'denied',
    });
  }

  if (status === 'granted') {
    initExternalAnalytics();
  }
}

export function initExternalAnalytics() {
  if (typeof window === 'undefined') return;
  const consent = getAnalyticsConsent();
  if (consent !== 'granted') return;

  // 1. Google Analytics 4 (GA4)
  if (GA4_ID && !gaInitialized) {
    gaInitialized = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
    });
    window.gtag('js', new Date());
    window.gtag('config', GA4_ID, {
      anonymize_ip: true,
      send_page_view: false,
    });

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_ID)}`;
    document.head.appendChild(script);
  }

  // 2. Microsoft Clarity (with privacy masking enabled)
  if (CLARITY_ID && !clarityInitialized) {
    clarityInitialized = true;
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r);
      t.async = 1;
      t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0];
      y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', CLARITY_ID);

    if (typeof window.clarity === 'function') {
      window.clarity('set', 'masking', 'strict');
    }
  }
}

export function initWebVitalsReporting() {
  if (typeof window === 'undefined' || vitalsInitialized) return;
  vitalsInitialized = true;

  const reportMetric = (metric) => {
    api.reportWebVital({
      name: metric.name,
      value: metric.value,
      rating: metric.rating,
      page: window.location.pathname || '/',
      navigation_type: metric.navigationType || 'navigate',
    }).catch(() => {
      // Silently ignore if backend is offline (e.g. static preview)
    });
  };

  onLCP(reportMetric);
  onINP(reportMetric);
  onCLS(reportMetric);
  onFCP(reportMetric);
  onTTFB(reportMetric);
}

export function trackPageView(tabId) {
  const path = `/${tabId || 'dashboard'}`;

  try {
    track('page_view', { page: path });
  } catch {
    // Ignore in non-Vercel environments
  }

  if (typeof window !== 'undefined' && typeof window.gtag === 'function' && getAnalyticsConsent() === 'granted') {
    window.gtag('event', 'page_view', {
      page_title: `FeedbackIQ - ${tabId}`,
      page_path: path,
    });
  }

  api.reportPageview({
    path,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    session_id: getSessionId(),
  }).catch(() => {
    // Silently ignore if backend is offline
  });
}

export function trackConversionEvent(eventName, params = {}) {
  try {
    track(eventName, params);
  } catch {
    // Ignore
  }

  if (typeof window !== 'undefined' && typeof window.gtag === 'function' && getAnalyticsConsent() === 'granted') {
    window.gtag('event', eventName, params);
  }
}

export function getClientIntegrationsStatus() {
  return {
    vercelAnalytics: true,
    vercelSpeedInsights: true,
    ga4Configured: Boolean(GA4_ID),
    ga4IdPreview: GA4_ID ? `${GA4_ID.slice(0, 4)}...` : null,
    clarityConfigured: Boolean(CLARITY_ID),
    clarityIdPreview: CLARITY_ID ? `${CLARITY_ID.slice(0, 4)}...` : null,
    consent: getAnalyticsConsent(),
  };
}
