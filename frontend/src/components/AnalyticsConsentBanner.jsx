import React, { useState, useEffect } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import {
  getAnalyticsConsent,
  setAnalyticsConsent,
  getClientIntegrationsStatus,
} from '../services/analyticsIntegrations';

export default function AnalyticsConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const status = getClientIntegrationsStatus();
    const hasThirdParty = status.ga4Configured || status.clarityConfigured;
    const consent = getAnalyticsConsent();
    if (hasThirdParty && consent === null) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const handleChoice = (choice) => {
    setAnalyticsConsent(choice);
    setVisible(false);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm p-4 rounded-xl surface-elevated border border-white/10 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Analytics & Privacy Preferences</span>
        </div>
        <button
          onClick={() => handleChoice('denied')}
          className="text-slate-400 hover:text-white"
          aria-label="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
        FeedbackIQ uses optional Google Analytics 4 and Microsoft Clarity (with strict input masking) to improve performance and UX. Sensitive data is never recorded.
      </p>
      <div className="flex items-center justify-end gap-2 mt-3">
        <button
          onClick={() => handleChoice('denied')}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white bg-white/[0.04] border border-white/[0.06]"
        >
          Decline
        </button>
        <button
          onClick={() => handleChoice('granted')}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white bg-violet-600 hover:bg-violet-500 transition-colors"
        >
          Accept Analytics
        </button>
      </div>
    </div>
  );
}
