import React, { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  Compass,
  ShieldAlert,
  ArrowRight,
  AlertTriangle,
  Clock,
  Link2Off,
  Lock,
  ShieldBan,
  ExternalLink
} from 'lucide-react';
import { LinkRetargetingPixels, LinkSocialPreview, UVLTrackingLink } from '../../types';
import { sanitizePixelIds } from '../../lib/linklyEngine';

interface CampaignClickRedirectProps {
  slug: string;
  incomingQuery?: string;
}

type RedirectStatus =
  | 'routing'
  | 'redirecting'
  | 'cloaked'
  | 'not_found'
  | 'disabled'
  | 'expired'
  | 'loop_detected'
  | 'invalid_scheme'
  | 'no_destination'
  | 'ssrf_blocked'
  | 'password_required';

function applySocialMetaTags(preview?: LinkSocialPreview, fallbackTitle?: string) {
  if (typeof document === 'undefined') return;
  const title = preview?.title?.trim() || fallbackTitle?.trim();
  if (title) {
    document.title = title;
  }

  const upsertMeta = (property: string, content?: string) => {
    if (!content || !content.trim()) return;
    let el = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute('property', property);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content.trim());
  };

  upsertMeta('og:title', preview?.title || fallbackTitle);
  upsertMeta('og:description', preview?.description);
  upsertMeta('og:image', preview?.imageUrl);
}

function injectRetargetingPixels(pixels?: LinkRetargetingPixels) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !pixels) return false;
  const clean = sanitizePixelIds(pixels);
  const w = window as any;
  let injectedAny = false;

  const appendScript = (id: string, src?: string, inlineCode?: string) => {
    if (document.getElementById(id)) return;
    const s = document.createElement('script');
    s.id = id;
    if (src) {
      s.async = true;
      s.src = src;
    } else if (inlineCode) {
      s.textContent = inlineCode;
    }
    document.head.appendChild(s);
  };

  if (clean.metaPixelId) {
    injectedAny = true;
    const idJson = JSON.stringify(clean.metaPixelId);
    appendScript(
      'uvl-pixel-meta',
      undefined,
      `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${idJson});fbq('track','PageView');`
    );
  }

  const googleIds = [clean.ga4MeasurementId, clean.googleAdsId].filter(Boolean) as string[];
  if (googleIds.length > 0) {
    injectedAny = true;
    appendScript(
      'uvl-pixel-gtag-lib',
      `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(googleIds[0])}`
    );
    w.dataLayer = w.dataLayer || [];
    const gtag = function (...args: any[]) {
      w.dataLayer.push(args);
    };
    w.gtag = w.gtag || gtag;
    gtag('js', new Date());
    for (const gid of googleIds) {
      gtag('config', gid);
    }
  }

  if (clean.tiktokPixelId) {
    injectedAny = true;
    const ttId = JSON.stringify(clean.tiktokPixelId);
    appendScript(
      'uvl-pixel-tiktok',
      undefined,
      `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load(${ttId});ttq.page();}(window,document,'ttq');`
    );
  }

  if (clean.linkedinPartnerId) {
    injectedAny = true;
    w._linkedin_partner_id = clean.linkedinPartnerId;
    w._linkedin_data_partner_ids = w._linkedin_data_partner_ids || [];
    w._linkedin_data_partner_ids.push(clean.linkedinPartnerId);
    appendScript('uvl-pixel-linkedin', 'https://snap.licdn.com/li.lms-analytics/insight.min.js');
  }

  if (clean.twitterPixelId) {
    injectedAny = true;
    const twId = JSON.stringify(clean.twitterPixelId);
    appendScript(
      'uvl-pixel-twitter',
      undefined,
      `!function(e,t,n,s,u,a){e.twq||(s=e.twq=function(){s.exe?s.exe.apply(s,arguments):s.queue.push(arguments)},s.version='1.1',s.queue=[],u=t.createElement(n),u.async=!0,u.src='https://static.ads-twitter.com/uwt.js',a=t.getElementsByTagName(n)[0],a.parentNode.insertBefore(u,a))}(window,document,'script');twq('config',${twId});`
    );
  }

  return injectedAny;
}

export const CampaignClickRedirect: React.FC<CampaignClickRedirectProps> = ({ slug, incomingQuery }) => {
  const { ingestClick } = useWorkspace();
  const [status, setStatus] = useState<RedirectStatus>('routing');
  const [targetUrl, setTargetUrl] = useState<string>('');
  const [resolvedLink, setResolvedLink] = useState<UVLTrackingLink | undefined>(undefined);
  const [expiredReason, setExpiredReason] = useState<'date_expired' | 'max_clicks_reached' | undefined>(undefined);
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [passcodeLoading, setPasscodeLoading] = useState<boolean>(false);

  const routedKeyRef = useRef<string>('');
  const mountedRef = useRef<boolean>(true);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runResolution = async (passcodeAttempt?: string) => {
    try {
      const tz = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();

      const result = await ingestClick(
        slug,
        {
          userAgent: navigator.userAgent,
          referrer: document.referrer,
          timezone: tz,
          language: typeof navigator !== 'undefined' ? navigator.language : undefined,
          passcode: passcodeAttempt
        },
        incomingQuery || window.location.search
      );

      if (!mountedRef.current) return;

      if (result.trackingLink) {
        setResolvedLink(result.trackingLink);
      }

      if (result.expiredReason) {
        setExpiredReason(result.expiredReason);
      }

      applySocialMetaTags(result.socialPreview, result.trackingLink?.title);

      if (result.error) {
        if (result.error === 'password_required' && passcodeAttempt !== undefined) {
          setPasscodeError('Incorrect passcode. Please check and try again.');
        } else {
          setPasscodeError(null);
        }
        setStatus(result.error);
        return;
      }

      if (!result.redirectUrl) {
        setStatus('no_destination');
        return;
      }

      if (result.attributionToken) {
        try {
          localStorage.setItem('UVL_ATTRIBUTION_TOKEN', result.attributionToken);
          sessionStorage.setItem('UVL_ATTRIBUTION_TOKEN', result.attributionToken);
          if (result.trackingLink?.campaignId) {
            localStorage.setItem('UVL_ATTRIBUTED_CAMPAIGN_ID', result.trackingLink.campaignId);
            sessionStorage.setItem('UVL_ATTRIBUTED_CAMPAIGN_ID', result.trackingLink.campaignId);
          }
        } catch {}
      }

      const firedPixels = injectRetargetingPixels(result.retargetingPixels);
      setTargetUrl(result.redirectUrl);

      // Cloak mode renders full-viewport iframe keeping short URL in browser bar
      if (result.cloakingEnabled) {
        setStatus('cloaked');
        return;
      }

      setStatus('redirecting');
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      const webDelayMs = isMobile && result.deepLinkUrl ? 1200 : firedPixels ? 320 : 150;

      if (isMobile && result.deepLinkUrl) {
        window.location.href = result.deepLinkUrl;
      }

      redirectTimerRef.current = setTimeout(() => {
        if (mountedRef.current && result.redirectUrl) {
          window.location.replace(result.redirectUrl);
        }
      }, webDelayMs);
    } catch (err) {
      console.error('Click routing error:', err);
      if (mountedRef.current) {
        setStatus('not_found');
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    const key = `${slug}::${incomingQuery || window.location.search}`;
    if (routedKeyRef.current === key) {
      return () => {
        mountedRef.current = false;
      };
    }
    routedKeyRef.current = key;
    runResolution(undefined);

    return () => {
      mountedRef.current = false;
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, [slug, incomingQuery]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim() || passcodeLoading) return;
    setPasscodeLoading(true);
    setPasscodeError(null);
    try {
      await runResolution(passcodeInput.trim());
    } finally {
      if (mountedRef.current) {
        setPasscodeLoading(false);
      }
    }
  };

  // ----------------------------------------------------
  // CLOAKED IFRAME VIEW
  // ----------------------------------------------------
  if (status === 'cloaked' && targetUrl) {
    return (
      <div className="fixed inset-0 flex flex-col bg-white">
        <div
          className="h-9 px-3 flex items-center justify-between text-[11px] border-b border-neutral-800 shrink-0"
          style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
        >
          <div className="flex items-center gap-2 truncate">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="font-medium truncate">
              {resolvedLink?.socialPreview?.title || resolvedLink?.title || slug}
            </span>
          </div>
          <a
            href={targetUrl}
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0"
            style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
          >
            <span>Open Directly</span>
            <ExternalLink size={11} />
          </a>
        </div>
        <iframe
          src={targetUrl}
          title={resolvedLink?.title || 'Cloaked Destination'}
          className="flex-1 w-full border-0 bg-white"
        />
      </div>
    );
  }

  // ----------------------------------------------------
  // PASSWORD GATE SCREEN
  // ----------------------------------------------------
  if (status === 'password_required') {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-[#E5E5E7] shadow-lg space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
              <Lock size={22} />
            </div>
            <h2 className="text-xl font-bold text-[#000000]">Passcode Required</h2>
            <p className="text-xs text-[#6E6E73]">
              {resolvedLink?.title
                ? `"${resolvedLink.title}" is protected. Enter the link passcode to continue.`
                : 'This link is protected. Enter the passcode to continue.'}
            </p>
          </div>

          <form onSubmit={handlePasscodeSubmit} className="space-y-3">
            <input
              type="password"
              required
              autoFocus
              placeholder="Enter passcode..."
              value={passcodeInput}
              onChange={e => setPasscodeInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 bg-neutral-50 text-sm text-neutral-900 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
            />
            {passcodeError && (
              <p className="text-xs text-red-600 font-medium">{passcodeError}</p>
            )}
            <button
              type="submit"
              disabled={passcodeLoading || !passcodeInput.trim()}
              className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
            >
              {passcodeLoading ? 'Verifying...' : 'Unlock Destination'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // PUBLIC ERROR SCREENS (NO SILENT UVL FALLBACK / NO LOGIN TRAP)
  // ----------------------------------------------------
  if (status === 'not_found') {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-[#E5E5E7] text-center shadow-lg">
          <div className="w-12 h-12 rounded-full bg-neutral-100 text-[#6E6E73] flex items-center justify-center mx-auto mb-4">
            <Link2Off size={22} />
          </div>
          <h2 className="text-xl font-bold text-[#000000] mb-2">Tracking Link Not Found</h2>
          <p className="text-sm text-[#6E6E73] mb-4">
            The tracking link code <code className="font-mono bg-neutral-100 px-1.5 py-0.5 rounded text-[#000000] text-xs">?c={slug}</code> does not exist or has been removed.
          </p>
          <span className="text-xs text-[#8E8E93] font-mono block">Status: 404 Not Found</span>
        </div>
      </div>
    );
  }

  if (status === 'disabled') {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-[#E5E5E7] text-center shadow-lg">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert size={22} />
          </div>
          <h2 className="text-xl font-bold text-[#000000] mb-2">Campaign Link Inactive</h2>
          <p className="text-sm text-[#6E6E73] mb-4">
            This campaign tracking link has been paused or disabled by its administrator.
          </p>
          {resolvedLink && (
            <span className="text-xs text-[#8E8E93] font-mono block">Link: {resolvedLink.title}</span>
          )}
        </div>
      </div>
    );
  }

  if (status === 'expired') {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-[#E5E5E7] text-center shadow-lg">
          <div className="w-12 h-12 rounded-full bg-neutral-100 text-[#6E6E73] flex items-center justify-center mx-auto mb-4">
            <Clock size={22} />
          </div>
          <h2 className="text-xl font-bold text-[#000000] mb-2">
            {expiredReason === 'max_clicks_reached' ? 'Click Limit Reached' : 'Campaign Link Expired'}
          </h2>
          <p className="text-sm text-[#6E6E73] mb-4">
            {expiredReason === 'max_clicks_reached'
              ? 'This tracking link has reached its maximum click allowance and is no longer accepting traffic.'
              : 'This tracking link has expired and is no longer accepting visitor traffic.'}
          </p>
          {resolvedLink?.expiresAt && (
            <span className="text-xs text-[#8E8E93] font-mono block">
              Expired: {new Date(resolvedLink.expiresAt).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (status === 'loop_detected' || status === 'ssrf_blocked') {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-red-200 text-center shadow-lg">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
            {status === 'ssrf_blocked' ? <ShieldBan size={22} /> : <AlertTriangle size={22} />}
          </div>
          <h2 className="text-xl font-bold text-[#000000] mb-2">
            {status === 'ssrf_blocked' ? 'Destination Blocked by Security Policy' : 'Redirect Loop Detected'}
          </h2>
          <p className="text-sm text-[#6E6E73] mb-4">
            {status === 'ssrf_blocked'
              ? 'This link targets a restricted private, loopback, or internal network host and has been safely halted.'
              : 'The configured destination for this link points back to itself. Redirection was halted to prevent an infinite loop.'}
          </p>
          <span className="text-xs text-red-600 font-mono block">
            {status === 'ssrf_blocked' ? 'Error: ERR_SSRF_BLOCKED' : 'Error: ERR_TOO_MANY_REDIRECTS'}
          </span>
        </div>
      </div>
    );
  }

  if (status === 'invalid_scheme' || status === 'no_destination') {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-amber-200 text-center shadow-lg">
          <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle size={22} />
          </div>
          <h2 className="text-xl font-bold text-[#000000] mb-2">Invalid Destination URL</h2>
          <p className="text-sm text-[#6E6E73] mb-4">
            {status === 'invalid_scheme'
              ? 'This link specifies an unsafe or unsupported URL scheme.'
              : 'No destination website or mobile app route was configured for this tracking link.'}
          </p>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // INTERSTITIAL REDIRECTING SCREEN
  // ----------------------------------------------------
  return (
    <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center space-y-4">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto shadow-md animate-pulse"
          style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
        >
          <Compass size={22} />
        </div>
        <h2 className="text-lg font-semibold text-[#000000]">Redirecting you securely...</h2>
        <p className="text-xs text-[#6E6E73]">
          Connecting through campaign attribution router.
        </p>

        {targetUrl && (
          <div className="pt-2">
            <a
              href={targetUrl}
              className="inline-flex items-center gap-1.5 text-xs text-blue-600 font-medium hover:underline"
            >
              <span>Click here if not redirected automatically</span>
              <ArrowRight size={12} />
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
