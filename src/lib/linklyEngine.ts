import {
  LinkRetargetingPixels,
  LinkRotatorConfig,
  LinkRotatorVariant,
  LinkUtmParams,
  UVLCampaignApp,
  UVLClickEvent,
  UVLTrackingLink
} from '../types/index.ts';

export interface DetectedDeviceProfile {
  platform: 'android' | 'ios' | 'desktop';
  os: 'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'other';
  browser: 'chrome' | 'safari' | 'firefox' | 'edge' | 'other';
  deviceType: 'desktop' | 'mobile' | 'tablet';
}

export interface ResolvedDestinationResult {
  redirectUrl: string;
  rawTargetUrl: string;
  error?:
    | 'disabled'
    | 'expired'
    | 'loop_detected'
    | 'invalid_scheme'
    | 'no_destination'
    | 'ssrf_blocked'
    | 'password_required';
  isExpiredFallback?: boolean;
  expiredReason?: 'date_expired' | 'max_clicks_reached';
  requiresPassword?: boolean;
  rotatorVariantId?: string;
  rotatorVariantLabel?: string;
  matchedCountry?: string;
  matchedDeviceRule?: string;
  deepLinkUrl?: string;
}

const TIMEZONE_TO_COUNTRY: Record<string, { country: string; name: string }> = {
  'Asia/Kolkata': { country: 'IN', name: 'India' },
  'Asia/Calcutta': { country: 'IN', name: 'India' },
  'America/New_York': { country: 'US', name: 'United States' },
  'America/Chicago': { country: 'US', name: 'United States' },
  'America/Denver': { country: 'US', name: 'United States' },
  'America/Los_Angeles': { country: 'US', name: 'United States' },
  'America/Phoenix': { country: 'US', name: 'United States' },
  'America/Toronto': { country: 'CA', name: 'Canada' },
  'America/Vancouver': { country: 'CA', name: 'Canada' },
  'America/Sao_Paulo': { country: 'BR', name: 'Brazil' },
  'America/Mexico_City': { country: 'MX', name: 'Mexico' },
  'Europe/London': { country: 'GB', name: 'United Kingdom' },
  'Europe/Berlin': { country: 'DE', name: 'Germany' },
  'Europe/Paris': { country: 'FR', name: 'France' },
  'Europe/Amsterdam': { country: 'NL', name: 'Netherlands' },
  'Europe/Madrid': { country: 'ES', name: 'Spain' },
  'Europe/Rome': { country: 'IT', name: 'Italy' },
  'Europe/Zurich': { country: 'CH', name: 'Switzerland' },
  'Europe/Stockholm': { country: 'SE', name: 'Sweden' },
  'Asia/Dubai': { country: 'AE', name: 'United Arab Emirates' },
  'Asia/Riyadh': { country: 'SA', name: 'Saudi Arabia' },
  'Asia/Singapore': { country: 'SG', name: 'Singapore' },
  'Asia/Tokyo': { country: 'JP', name: 'Japan' },
  'Asia/Seoul': { country: 'KR', name: 'South Korea' },
  'Asia/Shanghai': { country: 'CN', name: 'China' },
  'Asia/Hong_Kong': { country: 'HK', name: 'Hong Kong' },
  'Asia/Jakarta': { country: 'ID', name: 'Indonesia' },
  'Australia/Sydney': { country: 'AU', name: 'Australia' },
  'Australia/Melbourne': { country: 'AU', name: 'Australia' },
  'Pacific/Auckland': { country: 'NZ', name: 'New Zealand' }
};

export const COMMON_COUNTRY_OPTIONS: Array<{ code: string; name: string }> = [
  { code: 'IN', name: 'India' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'JP', name: 'Japan' },
  { code: 'BR', name: 'Brazil' },
  { code: 'NL', name: 'Netherlands' }
];

/**
 * Checks whether a hostname targets localhost, loopback, RFC1918 private ranges, or cloud metadata.
 */
export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0') {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (h === 'metadata.google.internal' || h.endsWith('.internal') || h.endsWith('.local')) {
    return true;
  }
  return false;
}

/**
 * Rejects dangerous URI schemes and validates http(s) public destination URLs.
 */
export function hasDangerousScheme(rawUrl: string): boolean {
  return /^(javascript|data|vbscript|file):/i.test(rawUrl.trim());
}

export function normalizeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || hasDangerousScheme(rawUrl)) return false;
  try {
    const normalized = normalizeHttpUrl(rawUrl);
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return !isPrivateOrLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function detectDeviceProfile(userAgent: string = ''): DetectedDeviceProfile {
  const ua = userAgent || '';
  let platform: DetectedDeviceProfile['platform'] = 'desktop';
  let os: DetectedDeviceProfile['os'] = 'other';

  if (/Android/i.test(ua)) {
    platform = 'android';
    os = 'android';
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    platform = 'ios';
    os = 'ios';
  } else if (/Macintosh|Mac OS/i.test(ua)) {
    os = 'macos';
  } else if (/Windows/i.test(ua)) {
    os = 'windows';
  } else if (/Linux/i.test(ua)) {
    os = 'linux';
  }

  let browser: DetectedDeviceProfile['browser'] = 'other';
  if (/Chrome|CriOS/i.test(ua) && !/Edge|Edg|OPR|Opera/i.test(ua)) browser = 'chrome';
  else if (/Safari|FxiOS/i.test(ua) && !/Chrome|CriOS/i.test(ua)) browser = 'safari';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox';
  else if (/Edge|Edg/i.test(ua)) browser = 'edge';

  let deviceType: DetectedDeviceProfile['deviceType'] = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) {
    deviceType = 'mobile';
  }

  return { platform, os, browser, deviceType };
}

export function inferCountryFromTimezoneAndLocale(
  timezone?: string,
  locale?: string
): { country: string; countryName: string; coarseGeo: string } {
  const tz = timezone?.trim();
  if (tz && TIMEZONE_TO_COUNTRY[tz]) {
    const match = TIMEZONE_TO_COUNTRY[tz];
    return { country: match.country, countryName: match.name, coarseGeo: match.country };
  }

  if (locale) {
    const parts = locale.split(/[-_]/);
    if (parts.length >= 2) {
      const region = parts[1].toUpperCase();
      if (/^[A-Z]{2}$/.test(region)) {
        const known = COMMON_COUNTRY_OPTIONS.find(c => c.code === region);
        return {
          country: region,
          countryName: known?.name || region,
          coarseGeo: region
        };
      }
    }
  }

  if (tz) {
    if (tz.startsWith('America/')) return { country: 'US', countryName: 'United States', coarseGeo: 'US' };
    if (tz.startsWith('Europe/')) return { country: 'GB', countryName: 'Europe', coarseGeo: 'EU' };
    if (tz.startsWith('Asia/')) return { country: 'IN', countryName: 'Asia', coarseGeo: 'APAC' };
    if (tz.startsWith('Australia/')) return { country: 'AU', countryName: 'Australia', coarseGeo: 'AU' };
  }

  return { country: 'UNKNOWN', countryName: 'Global / Unknown', coarseGeo: 'GLOBAL' };
}

export function isSelfRedirectLoop(
  destination: string,
  slug: string,
  currentOrigin?: string,
  currentHref?: string
): boolean {
  const d = destination.trim();
  if (!d) return false;
  return (
    d.includes(`/r/${slug}`) ||
    d.includes(`/c/${slug}`) ||
    d.includes(`?c=${slug}`) ||
    d.includes(`&c=${slug}`) ||
    (Boolean(currentHref) && d === currentHref) ||
    (Boolean(currentOrigin) &&
      (d === `${currentOrigin}/r/${slug}` || d === `${currentOrigin}/?c=${slug}`))
  );
}

/**
 * Formats a clean WhatsApp Click-to-Chat URL (https://wa.me/<digits>?text=...).
 */
export function buildWhatsAppUrl(phoneNumber: string, prefilledMessage?: string): string {
  const digits = phoneNumber.replace(/[^\d]/g, '');
  if (!digits) return '';
  const base = `https://wa.me/${digits}`;
  if (prefilledMessage && prefilledMessage.trim().length > 0) {
    return `${base}?text=${encodeURIComponent(prefilledMessage.trim())}`;
  }
  return base;
}

/**
 * Selects a destination variant from a Linkly rotator using weighted probability or sequential round-robin.
 */
export function selectRotatorVariant(
  rotator: LinkRotatorConfig | undefined,
  sequentialIndex: number = 0,
  randomRoll?: number
): LinkRotatorVariant | null {
  if (!rotator || !rotator.enabled || !rotator.variants || rotator.variants.length === 0) {
    return null;
  }

  const validVariants = rotator.variants.filter(v => v.url && v.url.trim().length > 0);
  if (validVariants.length === 0) return null;

  if (rotator.mode === 'sequential') {
    const idx = Math.abs(Math.floor(sequentialIndex)) % validVariants.length;
    return validVariants[idx];
  }

  // Weighted random selection
  const positiveWeights = validVariants.map(v => Math.max(1, Number(v.weight) || 1));
  const totalWeight = positiveWeights.reduce((sum, w) => sum + w, 0);
  const roll = (randomRoll !== undefined ? Math.min(Math.max(randomRoll, 0), 0.999999) : Math.random()) * totalWeight;

  let cumulative = 0;
  for (let i = 0; i < validVariants.length; i++) {
    cumulative += positiveWeights[i];
    if (roll < cumulative) {
      return validVariants[i];
    }
  }
  return validVariants[validVariants.length - 1];
}

/**
 * Merges configured Linkly UTM tags and safe incoming query params without creating loops.
 */
export function buildDestinationUrlWithUtms(
  rawDestination: string,
  utmParams?: LinkUtmParams,
  incomingQuery?: string,
  slug?: string
): string {
  const normalized = normalizeHttpUrl(rawDestination);
  if (!normalized) return '';

  try {
    const destUrl = new URL(normalized);

    if (slug && destUrl.searchParams.get('c') === slug) {
      destUrl.searchParams.delete('c');
    }

    // Inject structured UTM parameters if configured and not already hardcoded in destination
    if (utmParams) {
      if (utmParams.source && !destUrl.searchParams.has('utm_source')) {
        destUrl.searchParams.set('utm_source', utmParams.source.trim());
      }
      if (utmParams.medium && !destUrl.searchParams.has('utm_medium')) {
        destUrl.searchParams.set('utm_medium', utmParams.medium.trim());
      }
      if (utmParams.campaign && !destUrl.searchParams.has('utm_campaign')) {
        destUrl.searchParams.set('utm_campaign', utmParams.campaign.trim());
      }
      if (utmParams.term && !destUrl.searchParams.has('utm_term')) {
        destUrl.searchParams.set('utm_term', utmParams.term.trim());
      }
      if (utmParams.content && !destUrl.searchParams.has('utm_content')) {
        destUrl.searchParams.set('utm_content', utmParams.content.trim());
      }
    }

    // Merge incoming visitor query params (stripping internal UVL routing keys)
    if (incomingQuery) {
      const incomingParams = new URLSearchParams(incomingQuery);
      for (const [key, value] of incomingParams.entries()) {
        if (!['cSlug', 'docToken', 'r', 'c'].includes(key) && !destUrl.searchParams.has(key)) {
          destUrl.searchParams.set(key, value);
        }
      }
    }

    return destUrl.toString();
  } catch {
    return normalized;
  }
}

/**
 * Resolves a tracking link click using full Linkly precedence:
 * Active status -> Expiry / Max Clicks -> Password Gate -> Country -> Device/OS -> Rotator -> Explicit Route -> Fallback -> App Store/Web Fallback
 */
export function resolveLinkDestination(params: {
  link: UVLTrackingLink;
  app?: UVLCampaignApp;
  userAgent?: string;
  country?: string;
  timezone?: string;
  language?: string;
  existingClickCount?: number;
  incomingQuery?: string;
  sequentialIndex?: number;
  randomRoll?: number;
  currentOrigin?: string;
  currentHref?: string;
  passwordVerified?: boolean;
}): ResolvedDestinationResult {
  const { link, app, userAgent = '', existingClickCount = 0 } = params;

  if (!link.isActive) {
    return { redirectUrl: '', rawTargetUrl: '', error: 'disabled' };
  }

  // Expiry or Click Cap checks
  const dateExpired = Boolean(link.expiresAt && new Date(link.expiresAt).getTime() < Date.now());
  const clicksExceeded = Boolean(
    typeof link.maxClicks === 'number' && link.maxClicks > 0 && existingClickCount >= link.maxClicks
  );

  if (dateExpired || clicksExceeded) {
    const expiredReason = dateExpired ? 'date_expired' : 'max_clicks_reached';
    if (link.expiredRedirectUrl && link.expiredRedirectUrl.trim().length > 0) {
      const expRaw = link.expiredRedirectUrl.trim();
      if (hasDangerousScheme(expRaw)) {
        return { redirectUrl: '', rawTargetUrl: expRaw, error: 'invalid_scheme', expiredReason };
      }
      if (isSelfRedirectLoop(expRaw, link.slug, params.currentOrigin, params.currentHref)) {
        return { redirectUrl: '', rawTargetUrl: expRaw, error: 'loop_detected', expiredReason };
      }
      const expFinal = buildDestinationUrlWithUtms(expRaw, link.utmParams, params.incomingQuery, link.slug);
      try {
        const parsedExp = new URL(expFinal);
        if (isPrivateOrLoopbackHost(parsedExp.hostname)) {
          return { redirectUrl: '', rawTargetUrl: expRaw, error: 'ssrf_blocked', expiredReason };
        }
      } catch {
        // Ignore unparseable deep links cleanly
      }
      return {
        redirectUrl: expFinal,
        rawTargetUrl: expRaw,
        isExpiredFallback: true,
        expiredReason
      };
    }

    return {
      redirectUrl: '',
      rawTargetUrl: '',
      error: 'expired',
      expiredReason
    };
  }

  // Password gate: never expose resolved destination until verified by caller
  if (!params.passwordVerified && link.passwordProtected && link.passwordHash) {
    return {
      redirectUrl: '',
      rawTargetUrl: '',
      error: 'password_required',
      requiresPassword: true
    };
  }

  const device = detectDeviceProfile(userAgent);
  const geo = params.country
    ? { country: params.country.trim().toUpperCase(), countryName: params.country.trim().toUpperCase(), coarseGeo: params.country.trim().toUpperCase() }
    : inferCountryFromTimezoneAndLocale(params.timezone, params.language);

  let rawTarget = '';
  let matchedCountry: string | undefined;
  let matchedDeviceRule: string | undefined;
  let rotatorVariantId: string | undefined;
  let rotatorVariantLabel: string | undefined;

  // 1. Geo / Country Routing
  if (link.countryRedirects && link.countryRedirects.length > 0 && geo.country !== 'UNKNOWN') {
    const geoMatch = link.countryRedirects.find(
      cr => cr.country.trim().toUpperCase() === geo.country && cr.url.trim().length > 0
    );
    if (geoMatch) {
      rawTarget = geoMatch.url.trim();
      matchedCountry = geo.country;
    }
  }

  // 2. Device / OS Targeting
  if (!rawTarget && link.deviceRedirects) {
    const dr = link.deviceRedirects;
    if (device.os === 'ios' && dr.ios?.trim()) {
      rawTarget = dr.ios.trim();
      matchedDeviceRule = 'ios';
    } else if (device.os === 'android' && dr.android?.trim()) {
      rawTarget = dr.android.trim();
      matchedDeviceRule = 'android';
    } else if (device.os === 'macos' && dr.macos?.trim()) {
      rawTarget = dr.macos.trim();
      matchedDeviceRule = 'macos';
    } else if (device.os === 'windows' && dr.windows?.trim()) {
      rawTarget = dr.windows.trim();
      matchedDeviceRule = 'windows';
    } else if (device.os === 'linux' && dr.linux?.trim()) {
      rawTarget = dr.linux.trim();
      matchedDeviceRule = 'linux';
    } else if (device.platform === 'desktop' && dr.desktop?.trim()) {
      rawTarget = dr.desktop.trim();
      matchedDeviceRule = 'desktop';
    }
  }

  // 3. Link Rotator / A-B Split Testing
  if (!rawTarget && link.rotatorRules?.enabled) {
    const chosen = selectRotatorVariant(
      link.rotatorRules,
      params.sequentialIndex ?? existingClickCount,
      params.randomRoll
    );
    if (chosen) {
      rawTarget = chosen.url.trim();
      rotatorVariantId = chosen.id;
      rotatorVariantLabel = chosen.label;
    }
  }

  // 4. Primary Link Explicit URL & Fallbacks (preserving Test 19 precedence)
  if (!rawTarget) {
    if (link.destinationRoute && /^https?:\/\//i.test(link.destinationRoute.trim())) {
      rawTarget = link.destinationRoute.trim();
    } else if (link.webFallbackUrl && link.webFallbackUrl.trim().length > 0) {
      rawTarget = link.webFallbackUrl.trim();
    } else if (app?.playStoreUrl && device.os === 'android') {
      rawTarget = app.playStoreUrl.trim();
    } else if (app?.appStoreUrl && device.os === 'ios') {
      rawTarget = app.appStoreUrl.trim();
    } else if (app?.webFallbackUrl && app.webFallbackUrl.trim().length > 0) {
      rawTarget = app.webFallbackUrl.trim();
    }
  }

  if (!rawTarget) {
    return { redirectUrl: '', rawTargetUrl: '', error: 'no_destination' };
  }

  if (hasDangerousScheme(rawTarget)) {
    return { redirectUrl: '', rawTargetUrl: rawTarget, error: 'invalid_scheme' };
  }

  if (isSelfRedirectLoop(rawTarget, link.slug, params.currentOrigin, params.currentHref)) {
    return { redirectUrl: '', rawTargetUrl: rawTarget, error: 'loop_detected' };
  }

  const finalRedirectUrl = buildDestinationUrlWithUtms(
    rawTarget,
    link.utmParams,
    params.incomingQuery,
    link.slug
  );

  try {
    const parsed = new URL(finalRedirectUrl);
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return { redirectUrl: '', rawTargetUrl: rawTarget, error: 'ssrf_blocked' };
    }
  } catch {
    // Allow deep links or normalized URLs cleanly
  }

  return {
    redirectUrl: finalRedirectUrl,
    rawTargetUrl: rawTarget,
    rotatorVariantId,
    rotatorVariantLabel,
    matchedCountry,
    matchedDeviceRule
  };
}

/**
 * Strictly validates retargeting pixel / measurement IDs to block script injection.
 */
export function sanitizePixelIds(pixels?: LinkRetargetingPixels): LinkRetargetingPixels {
  if (!pixels) return {};
  const validId = (val?: string) => {
    const cleaned = (val || '').trim();
    return /^[A-Za-z0-9_-]{3,40}$/.test(cleaned) ? cleaned : undefined;
  };
  return {
    metaPixelId: validId(pixels.metaPixelId),
    googleAdsId: validId(pixels.googleAdsId),
    ga4MeasurementId: validId(pixels.ga4MeasurementId),
    tiktokPixelId: validId(pixels.tiktokPixelId),
    linkedinPartnerId: validId(pixels.linkedinPartnerId),
    twitterPixelId: validId(pixels.twitterPixelId)
  };
}

export interface BulkLinkCsvRow {
  title: string;
  destinationUrl: string;
  customSlug?: string;
  folder?: string;
  tags?: string[];
  utmParams?: LinkUtmParams;
  valid: boolean;
  error?: string;
}

/**
 * Parses CSV or newline-delimited bulk links into validated Linkly records.
 */
export function parseBulkLinksCsv(csvText: string): BulkLinkCsvRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitRow = (line: string) =>
    line.split(',').map(cell => cell.trim().replace(/^"|"$/g, ''));

  const firstCells = splitRow(lines[0]).map(h => h.toLowerCase());
  const hasHeader =
    firstCells.includes('destination') ||
    firstCells.includes('url') ||
    firstCells.includes('title');

  const colIndex = (names: string[], fallbackIdx: number) => {
    if (!hasHeader) return fallbackIdx;
    for (const n of names) {
      const idx = firstCells.indexOf(n);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const titleIdx = colIndex(['title', 'name', 'label'], 0);
  const destIdx = colIndex(['destination', 'url', 'target'], 1);
  const slugIdx = colIndex(['slug', 'code'], 2);
  const folderIdx = colIndex(['folder', 'group'], 3);
  const sourceIdx = colIndex(['utm_source', 'source'], 4);
  const mediumIdx = colIndex(['utm_medium', 'medium'], 5);
  const campIdx = colIndex(['utm_campaign', 'campaign'], 6);

  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines.map((line, i) => {
    const cells = splitRow(line);
    // Support simple 1-column URL paste list seamlessly
    const rawDest =
      cells.length === 1
        ? cells[0]
        : (destIdx >= 0 ? cells[destIdx] : '') || cells[0] || '';
    const rawTitle =
      cells.length === 1
        ? `Bulk Link ${i + 1}`
        : (titleIdx >= 0 ? cells[titleIdx] : '') || `Bulk Link ${i + 1}`;
    const rawSlug = slugIdx >= 0 ? cells[slugIdx] : '';
    const rawFolder = folderIdx >= 0 ? cells[folderIdx] : '';
    const source = sourceIdx >= 0 ? cells[sourceIdx] : '';
    const medium = mediumIdx >= 0 ? cells[mediumIdx] : '';
    const campaign = campIdx >= 0 ? cells[campIdx] : '';

    if (!rawDest) {
      return {
        title: rawTitle,
        destinationUrl: '',
        valid: false,
        error: 'Missing destination URL'
      };
    }

    if (hasDangerousScheme(rawDest) || !isSafePublicHttpUrl(rawDest)) {
      return {
        title: rawTitle,
        destinationUrl: rawDest,
        customSlug: rawSlug || undefined,
        valid: false,
        error: 'Unsafe URL scheme or private/loopback host rejected'
      };
    }

    return {
      title: rawTitle,
      destinationUrl: normalizeHttpUrl(rawDest),
      customSlug: rawSlug ? rawSlug.replace(/[^a-zA-Z0-9_-]/g, '') : undefined,
      folder: rawFolder || 'General',
      utmParams:
        source || medium || campaign
          ? {
              source: source || undefined,
              medium: medium || undefined,
              campaign: campaign || undefined
            }
          : undefined,
      valid: true
    };
  });
}

export interface LinkBreakdownSummary {
  totalClicks: number;
  humanClicks: number;
  botClicks: number;
  uniqueVisitors: number;
  byCountry: Array<{ label: string; count: number; percent: number }>;
  byDevice: Array<{ label: string; count: number; percent: number }>;
  byOs: Array<{ label: string; count: number; percent: number }>;
  byBrowser: Array<{ label: string; count: number; percent: number }>;
  byReferrer: Array<{ label: string; count: number; percent: number }>;
  byRotatorVariant: Array<{ label: string; count: number; percent: number }>;
  dailySeries: Array<{ date: string; total: number; human: number }>;
}

function toSortedDistribution(counts: Record<string, number>, total: number) {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, count]) => ({
      label,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0
    }));
}

export function computeLinkBreakdownAnalytics(
  clicks: UVLClickEvent[],
  daysWindow: number = 14
): LinkBreakdownSummary {
  const totalClicks = clicks.length;
  const botClicks = clicks.filter(c => c.isSuspectedBot).length;
  const humanClicks = totalClicks - botClicks;
  const uniqueVisitors = new Set(clicks.filter(c => !c.isSuspectedBot).map(c => c.ipHash)).size;

  const countryCounts: Record<string, number> = {};
  const deviceCounts: Record<string, number> = {};
  const osCounts: Record<string, number> = {};
  const browserCounts: Record<string, number> = {};
  const referrerCounts: Record<string, number> = {};
  const rotatorCounts: Record<string, number> = {};

  for (const c of clicks) {
    const country = c.country || c.coarseGeo || 'Global / Unknown';
    countryCounts[country] = (countryCounts[country] || 0) + 1;

    const dev = c.deviceType || (c.platform === 'android' || c.platform === 'ios' ? 'mobile' : 'desktop');
    deviceCounts[dev] = (deviceCounts[dev] || 0) + 1;

    const os = c.os || c.platform || 'other';
    osCounts[os] = (osCounts[os] || 0) + 1;

    const browser = c.browser || 'other';
    browserCounts[browser] = (browserCounts[browser] || 0) + 1;

    let ref = 'Direct / None';
    if (c.referrer && c.referrer.trim().length > 0) {
      try {
        ref = new URL(c.referrer).hostname || c.referrer;
      } catch {
        ref = c.referrer;
      }
    }
    referrerCounts[ref] = (referrerCounts[ref] || 0) + 1;

    if (c.rotatorVariantLabel) {
      rotatorCounts[c.rotatorVariantLabel] = (rotatorCounts[c.rotatorVariantLabel] || 0) + 1;
    }
  }

  // Last N days bucketed daily series
  const dailyMap = new Map<string, { total: number; human: number }>();
  const now = new Date();
  for (let i = daysWindow - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { total: 0, human: 0 });
  }
  for (const c of clicks) {
    const key = (c.timestamp || '').slice(0, 10);
    if (dailyMap.has(key)) {
      const bucket = dailyMap.get(key)!;
      bucket.total += 1;
      if (!c.isSuspectedBot) bucket.human += 1;
    }
  }

  return {
    totalClicks,
    humanClicks,
    botClicks,
    uniqueVisitors,
    byCountry: toSortedDistribution(countryCounts, totalClicks),
    byDevice: toSortedDistribution(deviceCounts, totalClicks),
    byOs: toSortedDistribution(osCounts, totalClicks),
    byBrowser: toSortedDistribution(browserCounts, totalClicks),
    byReferrer: toSortedDistribution(referrerCounts, totalClicks),
    byRotatorVariant: toSortedDistribution(rotatorCounts, Math.max(1, Object.values(rotatorCounts).reduce((a, b) => a + b, 0))),
    dailySeries: Array.from(dailyMap.entries()).map(([date, stats]) => ({
      date,
      total: stats.total,
      human: stats.human
    }))
  };
}
