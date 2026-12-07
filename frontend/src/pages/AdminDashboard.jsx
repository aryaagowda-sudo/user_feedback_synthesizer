import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  BarChart3,
  Globe,
  Users,
  Gauge,
  Shield,
  Server,
  Cpu,
  Radio,
  Rocket,
  Settings as SettingsIcon,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Lock,
  Plus,
  Trash2,
  ExternalLink,
  Sun,
  Moon,
  Clock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { api } from '../services/api';
import {
  getClientIntegrationsStatus,
  setAnalyticsConsent,
} from '../services/analyticsIntegrations';

const ADMIN_SECTIONS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'analytics', label: 'Website Analytics', icon: BarChart3 },
  { id: 'traffic', label: 'Traffic Sources', icon: Globe },
  { id: 'visitors', label: 'Visitor Insights', icon: Users },
  { id: 'performance', label: 'Performance Monitoring', icon: Gauge },
  { id: 'security', label: 'Security & Firewall', icon: Shield },
  { id: 'api', label: 'API Monitoring', icon: Server },
  { id: 'resources', label: 'Resource Usage', icon: Cpu },
  { id: 'uptime', label: 'Uptime Monitoring', icon: Radio },
  { id: 'deployments', label: 'Deployment History', icon: Rocket },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

const RANGE_OPTIONS = [
  { label: '24 Hours', hours: 24 },
  { label: '7 Days', hours: 168 },
  { label: '30 Days', hours: 720 },
];

const CHART_COLORS = ['#7C3AED', '#06B6D4', '#10B981', '#F59E0B', '#F43F5E', '#6366F1'];

function StatusPill({ active, activeText = 'Configured', inactiveText = 'Not Configured' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
        active
          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
          : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-400' : 'bg-slate-500'}`} />
      {active ? activeText : inactiveText}
    </span>
  );
}

function MetricCard({ title, value, subtitle, badge }) {
  return (
    <div className="p-4 rounded-xl surface-card space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-400">{title}</span>
        {badge}
      </div>
      <div className="text-2xl font-bold tracking-tight text-white">{value}</div>
      {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
    </div>
  );
}

function EmptyState({ title, description }) {
  return (
    <div className="p-8 rounded-xl border border-dashed border-white/10 text-center space-y-2 bg-white/[0.01]">
      <p className="text-xs font-semibold text-slate-300">{title}</p>
      <p className="text-[11px] text-slate-500 max-w-md mx-auto">{description}</p>
    </div>
  );
}

export default function AdminDashboard({ theme = 'dark', onToggleTheme }) {
  const [section, setSection] = useState('overview');
  const [rangeHours, setRangeHours] = useState(24);
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem('feedbackiq_admin_key') || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [overview, setOverview] = useState(null);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [perfData, setPerfData] = useState(null);
  const [securityData, setSecurityData] = useState(null);
  const [apiData, setApiData] = useState(null);
  const [vercelData, setVercelData] = useState(null);
  const [uptimeData, setUptimeData] = useState(null);

  const [newIp, setNewIp] = useState('');
  const [secSaving, setSecSaving] = useState(false);
  const [clientIntegrations, setClientIntegrations] = useState(() => getClientIntegrationsStatus());

  const loadSectionData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === 'overview') {
        const res = await api.getAdminOverview(rangeHours, adminKey);
        setOverview(res);
      } else if (section === 'analytics' || section === 'traffic' || section === 'visitors') {
        const res = await api.getAdminAnalytics(rangeHours, adminKey);
        setAnalyticsData(res);
      } else if (section === 'performance') {
        const res = await api.getAdminPerformance(adminKey);
        setPerfData(res);
      } else if (section === 'security') {
        const res = await api.getAdminSecurity(adminKey);
        setSecurityData(res);
      } else if (section === 'api') {
        const res = await api.getAdminApiMonitoring(rangeHours, adminKey);
        setApiData(res);
      } else if (section === 'resources' || section === 'deployments') {
        const res = await api.getAdminVercelResources(adminKey);
        setVercelData(res);
      } else if (section === 'uptime') {
        const res = await api.getAdminUptime(true, adminKey);
        setUptimeData(res);
      } else if (section === 'settings') {
        const res = await api.getAdminOverview(rangeHours, adminKey);
        setOverview(res);
        setClientIntegrations(getClientIntegrationsStatus());
      }
    } catch (err) {
      setError(err.message || 'Failed to load monitoring data.');
    } finally {
      setLoading(false);
    }
  }, [section, rangeHours, adminKey]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData]);

  const handleSaveAdminKey = (val) => {
    setAdminKey(val);
    sessionStorage.setItem('feedbackiq_admin_key', val);
  };

  const handleSecurityUpdate = async (payload) => {
    setSecSaving(true);
    try {
      const res = await api.updateAdminSecurity(payload, adminKey);
      setSecurityData((prev) => ({
        ...(prev || {}),
        local_protection: res.local_protection,
      }));
    } catch (err) {
      setError(err.message || 'Failed to update security configuration.');
    } finally {
      setSecSaving(false);
    }
  };

  const renderOverview = () => {
    if (!overview) return null;
    const { integrations, api_summary, analytics_summary, performance_summary, security_summary } = overview;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard
            title="API Requests"
            value={api_summary.total_requests}
            subtitle={`Avg ${api_summary.avg_latency_ms} ms | p95 ${api_summary.p95_latency_ms} ms`}
            badge={<StatusPill active activeText="Live" />}
          />
          <MetricCard
            title="Error Rate (4xx/5xx)"
            value={`${api_summary.error_rate_pct}%`}
            subtitle={`Last ${rangeHours}h observed`}
            badge={
              <StatusPill
                active={api_summary.error_rate_pct < 5}
                activeText="Healthy"
                inactiveText="Elevated"
              />
            }
          />
          <MetricCard
            title="App Page Views"
            value={analytics_summary.total_pageviews}
            subtitle={`${analytics_summary.unique_visitors} unique session(s)`}
            badge={<StatusPill active activeText="Telemetry" />}
          />
          <MetricCard
            title="Security Mode"
            value={security_summary.mode === 'enforce' ? 'Enforce' : 'Monitor'}
            subtitle={`${security_summary.total_events} security event(s) | ${security_summary.blocked_ips_count} blocked IPs`}
            badge={<StatusPill active={security_summary.mode === 'enforce'} activeText="Blocking" inactiveText="Logging Only" />}
          />
        </div>

        <div className="p-5 rounded-xl surface-card space-y-4">
          <h3 className="text-sm font-semibold text-white">Integration Connectivity Matrix</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { name: 'Vercel Web Analytics', ok: clientIntegrations.vercelAnalytics, detail: '@vercel/analytics/react active' },
              { name: 'Vercel Speed Insights', ok: clientIntegrations.vercelSpeedInsights, detail: '@vercel/speed-insights/react active' },
              { name: 'Vercel REST & Firewall API', ok: integrations.vercel_api, detail: integrations.vercel_api ? 'Connected via VERCEL_TOKEN' : 'Set VERCEL_TOKEN & VERCEL_PROJECT_ID' },
              { name: 'Google Analytics 4', ok: clientIntegrations.ga4Configured, detail: clientIntegrations.ga4Configured ? `ID ${clientIntegrations.ga4IdPreview}` : 'Set VITE_GA4_MEASUREMENT_ID' },
              { name: 'Microsoft Clarity', ok: clientIntegrations.clarityConfigured, detail: clientIntegrations.clarityConfigured ? `ID ${clientIntegrations.clarityIdPreview}` : 'Set VITE_CLARITY_PROJECT_ID' },
              { name: 'UptimeRobot API', ok: integrations.uptimerobot, detail: integrations.uptimerobot ? 'Connected' : 'Set UPTIMEROBOT_API_KEY (Live probe active)' },
            ].map((item) => (
              <div key={item.name} className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.05] flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-200">{item.name}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{item.detail}</p>
                </div>
                <StatusPill active={item.ok} />
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-xl surface-card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Core Web Vitals Snapshot</h3>
            <span className="text-[11px] font-mono text-slate-400">
              {performance_summary.total_samples} real browser sample(s)
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.values(performance_summary.metrics || {}).map((m) => (
              <div key={m.name} className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.05]">
                <div className="text-[10px] font-mono text-slate-400">{m.name}</div>
                <div className="text-lg font-bold text-white mt-1">
                  {m.p75 !== null ? (m.name === 'CLS' ? m.p75 : `${m.p75}ms`) : '—'}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 capitalize">{m.rating.replace('-', ' ')}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderAnalytics = () => {
    const tel = analyticsData?.application_telemetry;
    if (!tel) return null;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <MetricCard title="Total Page Views" value={tel.total_pageviews} subtitle="Real observed app views" />
          <MetricCard title="Unique Sessions" value={tel.unique_visitors} subtitle="Session-scoped visitors" />
          <MetricCard
            title="Vercel Web Analytics"
            value="Active"
            subtitle="Page views & custom events sent to Vercel Edge"
            badge={<StatusPill active activeText="SDK Installed" />}
          />
        </div>

        <div className="p-5 rounded-xl surface-card space-y-4">
          <h3 className="text-sm font-semibold text-white">Traffic Trend Over Time</h3>
          {tel.trend.length === 0 ? (
            <EmptyState
              title="No pageview telemetry recorded yet"
              description="Navigate between views in FeedbackIQ to record real pageview trends in this window."
            />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={tel.trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0E131F', borderColor: '#1E2638', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="pageviews" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.2} />
                  <Area type="monotone" dataKey="visitors" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.15} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl surface-card space-y-3">
          <h3 className="text-sm font-semibold text-white">Most Visited Pages</h3>
          {tel.top_pages.length === 0 ? (
            <EmptyState title="No page breakdown yet" description="Page visits will appear here as users browse the app." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 hairline-b">
                  <tr>
                    <th className="py-2 font-medium">Route / View</th>
                    <th className="py-2 font-medium text-right">Page Views</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {tel.top_pages.map((p) => (
                    <tr key={p.path}>
                      <td className="py-2 font-mono text-slate-200">{p.path}</td>
                      <td className="py-2 text-right font-semibold text-white">{p.views}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderTrafficSources = () => {
    const tel = analyticsData?.application_telemetry;
    return (
      <div className="space-y-6">
        <div className="p-5 rounded-xl surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Google Analytics 4 Acquisition</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {clientIntegrations.ga4Configured
                ? `GA4 Measurement ID (${clientIntegrations.ga4IdPreview}) is active. Consent: ${clientIntegrations.consent || 'pending'}.`
                : 'Set VITE_GA4_MEASUREMENT_ID in Vercel to enable GA4 traffic acquisition & conversion tracking.'}
            </p>
          </div>
          <StatusPill active={clientIntegrations.ga4Configured} />
        </div>

        <div className="p-5 rounded-xl surface-card space-y-4">
          <h3 className="text-sm font-semibold text-white">Observed Referrers</h3>
          {!tel || tel.referrers.length === 0 ? (
            <EmptyState
              title="No referrer data recorded in this window"
              description="Referrer headers are captured automatically on page visits."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tel.referrers}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="source" stroke="#64748B" fontSize={11} />
                    <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#0E131F', borderColor: '#1E2638', fontSize: '12px' }} />
                    <Bar dataKey="visits" fill="#06B6D4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 hairline-b">
                  <tr>
                    <th className="py-2 font-medium">Referrer / Source</th>
                    <th className="py-2 font-medium text-right">Visits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {tel.referrers.map((r) => (
                    <tr key={r.source}>
                      <td className="py-2 text-slate-200">{r.source}</td>
                      <td className="py-2 text-right font-semibold text-white">{r.visits}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderVisitorInsights = () => {
    const tel = analyticsData?.application_telemetry;
    return (
      <div className="space-y-6">
        <div className="p-5 rounded-xl surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Microsoft Clarity Heatmaps & Session Replay</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {clientIntegrations.clarityConfigured
                ? `Clarity Project (${clientIntegrations.clarityIdPreview}) active with strict input masking.`
                : 'Set VITE_CLARITY_PROJECT_ID in Vercel to enable heatmaps, scroll depth, and masked session recordings.'}
            </p>
          </div>
          <StatusPill active={clientIntegrations.clarityConfigured} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl surface-card space-y-4">
            <h3 className="text-sm font-semibold text-white">Browser Breakdown</h3>
            {!tel || tel.browsers.length === 0 ? (
              <EmptyState title="No browser data yet" description="Browser families are parsed from real visitor sessions." />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={tel.browsers} dataKey="count" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={75}>
                      {tel.browsers.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#0E131F', borderColor: '#1E2638', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl surface-card space-y-4">
            <h3 className="text-sm font-semibold text-white">Device Distribution</h3>
            {!tel || tel.devices.length === 0 ? (
              <EmptyState title="No device data yet" description="Desktop vs Mobile distribution appears here as sessions are recorded." />
            ) : (
              <div className="space-y-2">
                {tel.devices.map((d) => (
                  <div key={d.name} className="flex items-center justify-between p-3 rounded-lg bg-white/[0.02] border border-white/[0.05] text-xs">
                    <span className="text-slate-200 font-medium">{d.name}</span>
                    <span className="font-mono font-semibold text-cyan-400">{d.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderPerformance = () => {
    if (!perfData) return null;
    const metrics = Object.values(perfData.metrics || {});
    return (
      <div className="space-y-6">
        <div className="p-5 rounded-xl surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Vercel Speed Insights & Real Web Vitals</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Measuring real LCP, INP, CLS, FCP, and TTFB directly from active browser sessions.
            </p>
          </div>
          <StatusPill active activeText="Speed Insights Active" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {metrics.map((m) => (
            <div key={m.name} className="p-4 rounded-xl surface-card space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-white">{m.name}</span>
                <StatusPill
                  active={m.rating === 'good'}
                  activeText="Good"
                  inactiveText={m.rating === 'no-data' ? 'No Data' : m.rating}
                />
              </div>
              <div className="text-2xl font-bold text-white">
                {m.p75 !== null ? (m.name === 'CLS' ? m.p75 : `${m.p75} ms`) : '—'}
              </div>
              <p className="text-[11px] text-slate-500">
                Target &le; {m.name === 'CLS' ? m.good_threshold : `${m.good_threshold} ms`} ({m.samples} samples)
              </p>
            </div>
          ))}
        </div>

        {perfData.recommendations?.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
            <h4 className="text-xs font-semibold text-amber-300">Optimization Opportunities</h4>
            {perfData.recommendations.map((rec, i) => (
              <p key={i} className="text-xs text-amber-200/90">• {rec}</p>
            ))}
          </div>
        )}

        <div className="p-5 rounded-xl surface-card space-y-3">
          <h3 className="text-sm font-semibold text-white">Recent Web Vital Measurements</h3>
          {perfData.recent_samples.length === 0 ? (
            <EmptyState
              title="Waiting for browser Web Vitals"
              description="Interact with the application and reload to capture real LCP, INP, CLS, FCP, and TTFB samples."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 hairline-b">
                  <tr>
                    <th className="py-2 font-medium">Metric</th>
                    <th className="py-2 font-medium">Value</th>
                    <th className="py-2 font-medium">Rating</th>
                    <th className="py-2 font-medium">Page</th>
                    <th className="py-2 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {perfData.recent_samples.map((s, idx) => (
                    <tr key={idx}>
                      <td className="py-2 font-mono font-semibold text-white">{s.name}</td>
                      <td className="py-2 font-mono text-slate-200">{s.name === 'CLS' ? s.value : `${s.value} ms`}</td>
                      <td className="py-2 capitalize text-slate-300">{s.rating}</td>
                      <td className="py-2 font-mono text-slate-400">{s.page}</td>
                      <td className="py-2 text-slate-500">{new Date(s.timestamp).toLocaleTimeString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderSecurity = () => {
    const local = securityData?.local_protection;
    const vfw = securityData?.vercel_firewall;
    if (!local) return null;

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard title="Protection Mode" value={local.mode.toUpperCase()} subtitle="Monitor logs only; Enforce blocks" />
          <MetricCard title="Security Events" value={local.total_events} subtitle="Flagged & rate-limited requests" />
          <MetricCard title="Bot Detections" value={local.bot_detections} subtitle="Automated scraper signatures" />
          <MetricCard title="Blocked IPs" value={local.blocked_ips.length} subtitle="Active IP blocklist entries" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl surface-card space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Rate Limiting & Enforcement Mode</h3>
                <p className="text-xs text-slate-400 mt-0.5">Start in Monitor mode to avoid blocking legitimate traffic.</p>
              </div>
              <div className="flex items-center gap-1.5 bg-white/[0.04] p-1 rounded-lg border border-white/[0.06]">
                {['monitor', 'enforce'].map((m) => (
                  <button
                    key={m}
                    disabled={secSaving}
                    onClick={() => handleSecurityUpdate({ mode: m })}
                    className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition-colors ${
                      local.mode === m ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-xs font-medium text-slate-300">Configured Limits (Requests / Minute)</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(local.rate_limits).map(([group, rpm]) => (
                  <div key={group} className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-xs">
                    <span className="text-slate-400 capitalize">{group}</span>
                    <div className="font-mono font-bold text-white mt-0.5">{rpm} req/min</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl surface-card space-y-4">
            <h3 className="text-sm font-semibold text-white">IP Blocklist Management</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newIp}
                onChange={(e) => setNewIp(e.target.value)}
                placeholder="Enter IP address (e.g. 203.0.113.42)"
                className="flex-1 px-3 py-2 rounded-lg bg-[#080B11] border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
              />
              <button
                disabled={!newIp.trim() || secSaving}
                onClick={() => {
                  handleSecurityUpdate({ add_blocked_ip: newIp.trim() });
                  setNewIp('');
                }}
                className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Block IP
              </button>
            </div>
            {local.blocked_ips.length === 0 ? (
              <p className="text-xs text-slate-500">No IPs currently blocked.</p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {local.blocked_ips.map((ip) => (
                  <div key={ip} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-xs">
                    <span className="font-mono text-slate-200">{ip}</span>
                    <button
                      onClick={() => handleSecurityUpdate({ remove_blocked_ip: ip })}
                      className="text-slate-400 hover:text-rose-400"
                      title="Unblock IP"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="p-5 rounded-xl surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Vercel Edge Firewall Status</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {vfw?.configured
                ? (vfw.firewall_available ? 'Vercel Firewall configuration synced.' : (vfw.error || 'Vercel Firewall endpoint unavailable for current plan.'))
                : 'Configure VERCEL_TOKEN and VERCEL_PROJECT_ID on the backend to inspect Vercel Edge Firewall rules.'}
            </p>
          </div>
          <StatusPill active={Boolean(vfw?.configured && vfw?.firewall_available)} />
        </div>

        <div className="p-5 rounded-xl surface-card space-y-3">
          <h3 className="text-sm font-semibold text-white">Security & Suspicious Request Log</h3>
          {local.recent_events.length === 0 ? (
            <EmptyState
              title="No suspicious traffic or rate-limit events detected"
              description="Path traversal probes, XSS/SQLi signatures, scraper bots, and rate-limit breaches are logged here automatically."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 hairline-b">
                  <tr>
                    <th className="py-2 font-medium">Type</th>
                    <th className="py-2 font-medium">IP (Masked)</th>
                    <th className="py-2 font-medium">Endpoint</th>
                    <th className="py-2 font-medium">Reason</th>
                    <th className="py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {local.recent_events.map((ev, i) => (
                    <tr key={i}>
                      <td className="py-2 font-mono text-amber-400">{ev.type}</td>
                      <td className="py-2 font-mono text-slate-300">{ev.ip}</td>
                      <td className="py-2 font-mono text-slate-300">{ev.method} {ev.path}</td>
                      <td className="py-2 text-slate-300">{ev.reason}</td>
                      <td className="py-2 uppercase font-mono text-[10px] text-slate-400">{ev.action_taken}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderApiMonitoring = () => {
    if (!apiData) return null;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard title="Total API Requests" value={apiData.total_requests} subtitle={`Window: ${rangeHours}h`} />
          <MetricCard title="Error Count (4xx/5xx)" value={apiData.error_count} subtitle={`${apiData.error_rate_pct}% error rate`} />
          <MetricCard title="Avg Latency" value={`${apiData.avg_latency_ms} ms`} subtitle="Server processing time" />
          <MetricCard title="p95 Latency" value={`${apiData.p95_latency_ms} ms`} subtitle="95th percentile" />
        </div>

        <div className="p-5 rounded-xl surface-card space-y-4">
          <h3 className="text-sm font-semibold text-white">API Request Volume & Errors</h3>
          {apiData.time_series.length === 0 ? (
            <EmptyState title="No API traffic recorded yet" description="API calls will populate this chart automatically." />
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={apiData.time_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0E131F', borderColor: '#1E2638', fontSize: '12px' }} />
                  <Bar dataKey="requests" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="errors" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl surface-card space-y-3">
          <h3 className="text-sm font-semibold text-white">Top Endpoints</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 hairline-b">
                <tr>
                  <th className="py-2 font-medium">Path</th>
                  <th className="py-2 font-medium text-right">Requests</th>
                  <th className="py-2 font-medium text-right">Errors</th>
                  <th className="py-2 font-medium text-right">Avg Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {apiData.top_endpoints.map((ep) => (
                  <tr key={ep.path}>
                    <td className="py-2 font-mono text-slate-200">{ep.path}</td>
                    <td className="py-2 text-right font-semibold text-white">{ep.requests}</td>
                    <td className="py-2 text-right text-rose-400">{ep.errors}</td>
                    <td className="py-2 text-right font-mono text-cyan-400">{ep.avg_latency_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderResources = () => {
    if (!vercelData) return null;
    if (!vercelData.configured) {
      return (
        <EmptyState
          title="Vercel API Credentials Not Configured"
          description="Set VERCEL_TOKEN and VERCEL_PROJECT_ID (plus optional VERCEL_TEAM_ID) on the backend to stream live Vercel project configuration, deployment counts, and resource metadata without fabricated values."
        />
      );
    }

    const p = vercelData.project;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard title="Vercel Project" value={p?.name || '—'} subtitle={`Framework: ${p?.framework || 'vite'}`} />
          <MetricCard title="Node.js Runtime" value={p?.node_version || '—'} subtitle="Configured build runtime" />
          <MetricCard title="Recent Deployments" value={vercelData.deployments?.length || 0} subtitle="Latest 15 fetched" />
          <MetricCard
            title="SSO Protection"
            value={p?.sso_protection ? 'Enabled' : 'Disabled'}
            subtitle={`Password: ${p?.password_protection ? 'On' : 'Off'}`}
          />
        </div>
        <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] text-xs text-slate-400">
          Bandwidth, Edge Request, and Function Invocation billing meters are available in your Vercel Team Usage dashboard when using a Pro/Enterprise billing API scope.
        </div>
      </div>
    );
  };

  const renderDeployments = () => {
    if (!vercelData) return null;
    if (!vercelData.configured) {
      return (
        <EmptyState
          title="Vercel Deployment History Unavailable"
          description="Add VERCEL_TOKEN and VERCEL_PROJECT_ID to your backend environment variables to view live deployment history."
        />
      );
    }

    return (
      <div className="p-5 rounded-xl surface-card space-y-3">
        <h3 className="text-sm font-semibold text-white">Vercel Deployment History</h3>
        {vercelData.deployments.length === 0 ? (
          <EmptyState title="No deployments found" description="No deployments were returned for this project ID." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 hairline-b">
                <tr>
                  <th className="py-2 font-medium">State</th>
                  <th className="py-2 font-medium">Target</th>
                  <th className="py-2 font-medium">Commit / Branch</th>
                  <th className="py-2 font-medium">URL</th>
                  <th className="py-2 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {vercelData.deployments.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2">
                      <StatusPill active={d.state === 'READY'} activeText="READY" inactiveText={d.state || 'UNKNOWN'} />
                    </td>
                    <td className="py-2 capitalize text-slate-300">{d.target}</td>
                    <td className="py-2 text-slate-300">
                      <span className="font-mono text-cyan-400">{d.commit_sha || '—'}</span>{' '}
                      <span className="text-slate-400">({d.branch || 'main'})</span>
                      {d.commit_message && <p className="text-[11px] text-slate-500 truncate max-w-xs">{d.commit_message}</p>}
                    </td>
                    <td className="py-2 font-mono">
                      {d.url ? (
                        <a href={`https://${d.url}`} target="_blank" rel="noreferrer" className="text-violet-400 hover:underline inline-flex items-center gap-1">
                          {d.url} <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : '—'}
                    </td>
                    <td className="py-2 text-right text-slate-500">
                      {d.created_at ? new Date(d.created_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderUptime = () => {
    if (!uptimeData) return null;
    const probe = uptimeData.live_probe;
    const ur = uptimeData.uptimerobot;

    return (
      <div className="space-y-6">
        {probe && (
          <div className="p-5 rounded-xl surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">Live Endpoint Probe</h3>
                <StatusPill active={probe.reachable} activeText={`HTTP ${probe.status_code}`} inactiveText="Unreachable" />
              </div>
              <p className="text-xs font-mono text-slate-400">{probe.url}</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-lg font-bold text-white">{probe.response_time_ms} ms</div>
                <div className="text-[10px] text-slate-500">Response Latency</div>
              </div>
              <button
                onClick={loadSectionData}
                className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-white flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Probe Now
              </button>
            </div>
          </div>
        )}

        <div className="p-5 rounded-xl surface-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">UptimeRobot Monitors</h3>
            <StatusPill active={ur.configured} />
          </div>
          {!ur.configured ? (
            <EmptyState
              title="UptimeRobot Not Configured"
              description="Add UPTIMEROBOT_API_KEY (Read-Only API Key) to your backend environment variables to display 24h/7d/30d uptime ratios and outage logs."
            />
          ) : ur.monitors.length === 0 ? (
            <EmptyState title="No monitors found" description={ur.error || 'Create an HTTP(s) monitor in your UptimeRobot dashboard.'} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 hairline-b">
                  <tr>
                    <th className="py-2 font-medium">Monitor</th>
                    <th className="py-2 font-medium">Status</th>
                    <th className="py-2 font-medium text-right">24h</th>
                    <th className="py-2 font-medium text-right">7d</th>
                    <th className="py-2 font-medium text-right">30d</th>
                    <th className="py-2 font-medium text-right">Avg Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {ur.monitors.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2">
                        <div className="font-semibold text-white">{m.friendly_name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{m.url}</div>
                      </td>
                      <td className="py-2">
                        <StatusPill active={m.status === 2} activeText="Up" inactiveText="Down / Paused" />
                      </td>
                      <td className="py-2 text-right font-mono text-slate-200">{m.uptime_24h ?? '—'}%</td>
                      <td className="py-2 text-right font-mono text-slate-200">{m.uptime_7d ?? '—'}%</td>
                      <td className="py-2 text-right font-mono text-slate-200">{m.uptime_30d ?? '—'}%</td>
                      <td className="py-2 text-right font-mono text-cyan-400">{m.average_response_time ?? '—'} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderSettings = () => (
    <div className="space-y-6">
      <div className="p-5 rounded-xl surface-card space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Appearance (Dark / Light Mode)</h3>
            <p className="text-xs text-slate-400 mt-0.5">Switch between dark operations theme and high-contrast light mode.</p>
          </div>
          <button
            onClick={onToggleTheme}
            className="px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-white flex items-center gap-2"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-400" />}
            <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          </button>
        </div>
      </div>

      <div className="p-5 rounded-xl surface-card space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Admin Access Key (Optional)</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              If ADMIN_API_KEY is configured on the backend, enter it here to authorize admin endpoints. Auth mode: <span className="font-mono text-cyan-400">{overview?.auth_mode || 'local_dev'}</span>
            </p>
          </div>
          <Lock className="w-4 h-4 text-slate-400" />
        </div>
        <input
          type="password"
          value={adminKey}
          onChange={(e) => handleSaveAdminKey(e.target.value)}
          placeholder="Enter X-Admin-Key (stored in sessionStorage only)"
          className="w-full max-w-md px-3 py-2 rounded-lg bg-[#080B11] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
        />
      </div>

      <div className="p-5 rounded-xl surface-card space-y-4">
        <h3 className="text-sm font-semibold text-white">Analytics & Privacy Consent</h3>
        <p className="text-xs text-slate-400">
          Current consent status: <span className="font-mono text-cyan-400">{clientIntegrations.consent || 'not set'}</span>
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setAnalyticsConsent('granted');
              setClientIntegrations(getClientIntegrationsStatus());
            }}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
          >
            Grant Consent
          </button>
          <button
            onClick={() => {
              setAnalyticsConsent('denied');
              setClientIntegrations(getClientIntegrationsStatus());
            }}
            className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-slate-300"
          >
            Revoke Consent
          </button>
        </div>
      </div>
    </div>
  );

  const renderBody = () => {
    if (loading) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[40vh] space-y-3">
          <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
          <p className="text-xs font-mono text-slate-400">Loading telemetry & monitoring data...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="p-6 rounded-xl surface-card border border-rose-500/20 text-center space-y-3 max-w-lg mx-auto my-8">
          <AlertTriangle className="w-7 h-7 text-rose-400 mx-auto" />
          <h3 className="text-sm font-bold text-white">Monitoring Endpoint Notice</h3>
          <p className="text-xs text-slate-400">{error}</p>
          <button
            onClick={loadSectionData}
            className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      );
    }

    switch (section) {
      case 'overview':
        return renderOverview();
      case 'analytics':
        return renderAnalytics();
      case 'traffic':
        return renderTrafficSources();
      case 'visitors':
        return renderVisitorInsights();
      case 'performance':
        return renderPerformance();
      case 'security':
        return renderSecurity();
      case 'api':
        return renderApiMonitoring();
      case 'resources':
        return renderResources();
      case 'uptime':
        return renderUptime();
      case 'deployments':
        return renderDeployments();
      case 'settings':
        return renderSettings();
      default:
        return renderOverview();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 hairline-b">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Operations & Analytics Console</h1>
            <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Production Ops
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time web analytics, Core Web Vitals, API telemetry, security firewall, and Vercel deployment monitoring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E131F] border border-white/[0.06] text-xs">
            <Clock className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.hours}
                onClick={() => setRangeHours(opt.hours)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  rangeHours === opt.hours ? 'bg-violet-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={loadSectionData}
            className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.06] text-xs font-medium text-white flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 11-Section Sub-Navigation + Content */}
      <div className="flex flex-col lg:flex-row gap-6">
        <nav className="lg:w-56 shrink-0 flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
          {ADMIN_SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-violet-600/15 text-violet-300 border border-violet-500/30 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-violet-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0">{renderBody()}</div>
      </div>
    </div>
  );
}
