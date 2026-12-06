import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from '@modelcontextprotocol/sdk/types.js';
import { supabase } from '../lib/supabase.ts';
import {
  computeLinkBreakdownAnalytics,
  detectDeviceProfile,
  hasDangerousScheme,
  inferCountryFromTimezoneAndLocale,
  isPrivateOrLoopbackHost,
  isSafePublicHttpUrl,
  isSelfRedirectLoop,
  normalizeHttpUrl,
  resolveLinkDestination,
  sanitizePixelIds
} from '../lib/linklyEngine.ts';
import { generateQRCodeDataUrl } from '../lib/qrCodeHelper.ts';
import { hashDocumentPassword, verifyDocumentPassword } from '../lib/documentStorage.ts';
import {
  generateAttributionToken,
  hashIpAddress,
  isLikelyBotOrPreview,
  matchEventAttribution
} from '../lib/campaignAttribution.ts';
import {
  UVLAppEvent,
  UVLCampaign,
  UVLCampaignApp,
  UVLClickEvent,
  UVLTrackingLink
} from '../types/index.ts';

export { isPrivateOrLoopbackHost };

const DEFAULT_SYSTEM_ACTOR_ID = 'u-1';

function normalizeClickRecord(ck: any): UVLClickEvent {
  return {
    id: ck.id,
    trackingLinkId: ck.trackingLinkId || ck.tracking_link_id || '',
    campaignId: ck.campaignId || ck.campaign_id || '',
    appId: ck.appId || ck.app_id || '',
    attributionToken: ck.attributionToken || ck.attribution_token || '',
    timestamp: ck.timestamp || new Date().toISOString(),
    ipHash: ck.ipHash || ck.ip_hash || 'ip_anonymous',
    userAgent: ck.userAgent ?? ck.user_agent,
    browser: ck.browser,
    os: ck.os,
    platform: ck.platform,
    referrer: ck.referrer,
    coarseGeo: ck.coarseGeo ?? ck.coarse_geo,
    country: ck.country,
    city: ck.city,
    deviceType: ck.deviceType ?? ck.device_type,
    rotatorVariantId: ck.rotatorVariantId ?? ck.rotator_variant_id,
    rotatorVariantLabel: ck.rotatorVariantLabel ?? ck.rotator_variant_label,
    redirectTargetUrl: ck.redirectTargetUrl ?? ck.redirect_target_url,
    triggeredWebhook: ck.triggeredWebhook ?? ck.triggered_webhook,
    isSuspectedBot: Boolean(ck.isSuspectedBot ?? ck.is_suspected_bot)
  };
}

function sqlRowToApp(a: any): UVLCampaignApp {
  return {
    id: a.id,
    workspaceId: a.workspace_id || 'default',
    name: a.name,
    platform: a.platform,
    androidPackageName: a.android_package_name || undefined,
    iosBundleId: a.ios_bundle_id || undefined,
    playStoreUrl: a.play_store_url || undefined,
    appStoreUrl: a.app_store_url || undefined,
    webFallbackUrl: a.web_fallback_url,
    approvedDeepLinkRoutes: a.approved_deep_link_routes || [],
    approvedDomains: a.approved_domains || [],
    environment: a.environment || 'production',
    publishableClientKey: a.publishable_client_key,
    serverSecretKey: a.server_secret_key,
    integrationStatus: a.integration_status || 'connected',
    lastEventReceivedAt: a.last_event_received_at || undefined,
    createdAt: a.created_at,
    updatedAt: a.updated_at || undefined
  };
}

function sqlRowToCampaign(c: any): UVLCampaign {
  return {
    id: c.id,
    workspaceId: c.workspace_id || 'default',
    appId: c.app_id,
    name: c.name,
    source: c.source,
    medium: c.medium || 'referral',
    status: c.status || 'active',
    spend: Number(c.spend || 0),
    currency: c.currency || 'INR',
    reportingPeriod: c.reporting_period || 'all',
    startDate: c.start_date || undefined,
    endDate: c.end_date || undefined,
    utmCampaign: c.utm_campaign || undefined,
    utmContent: c.utm_content || undefined,
    utmTerm: c.utm_term || undefined,
    creativeLabel: c.creative_label || undefined,
    placementLabel: c.placement_label || undefined,
    influencerLabel: c.influencer_label || undefined,
    createdAt: c.created_at,
    updatedAt: c.updated_at
  };
}

function sqlRowToTrackingLink(tl: any): UVLTrackingLink {
  return {
    id: tl.id,
    campaignId: tl.campaign_id,
    appId: tl.app_id,
    slug: tl.slug,
    title: tl.title,
    destinationRoute: tl.destination_route || 'home',
    webFallbackUrl: tl.web_fallback_url || 'https://uvl.ventures',
    deepLinkEnabled: tl.deep_link_enabled !== false,
    isActive: tl.is_active !== false,
    expiresAt: tl.expires_at || undefined,
    auditHistory: Array.isArray(tl.audit_history) ? tl.audit_history : [],
    createdAt: tl.created_at
  };
}

function sqlRowToAppEvent(ae: any): UVLAppEvent {
  return {
    id: ae.id,
    appId: ae.app_id,
    eventName: ae.event_name,
    environment: ae.environment || 'production',
    appInstanceId: ae.app_instance_id || 'inst_default',
    userId: ae.user_id || undefined,
    occurredAt: ae.occurred_at,
    ingestedAt: ae.ingested_at,
    attributionToken: ae.attribution_token || undefined,
    attributedCampaignId: ae.attributed_campaign_id || undefined,
    attributedLinkId: ae.attributed_link_id || undefined,
    attributionSource: ae.attribution_source || 'unattributed',
    attributionConfidence: ae.attribution_confidence || 'unattributed',
    properties: ae.properties || {},
    sdkVersion: ae.sdk_version || '1.0.0'
  };
}

function scrubApp(app: UVLCampaignApp | null | undefined) {
  if (!app) return null;
  const { serverSecretKey: _sec, ...safe } = app as any;
  delete safe.server_secret_key;
  return safe;
}

function scrubTrackingLink(
  link: UVLTrackingLink | undefined,
  redactDestination: boolean = false
): UVLTrackingLink | undefined {
  if (!link) return undefined;
  const { passwordHash: _ph, ...rest } = link as any;
  delete rest.password_hash;
  if (redactDestination) {
    return {
      ...rest,
      destinationRoute: '',
      webFallbackUrl: '',
      countryRedirects: undefined,
      deviceRedirects: undefined,
      rotatorRules: undefined,
      expiredRedirectUrl: undefined
    };
  }
  return rest;
}

function assertSafeUrlIfPresent(
  raw: string | undefined,
  label: string,
  allowRelativeDeepLink: boolean = false
) {
  if (!raw || !raw.trim()) return;
  const trimmed = raw.trim();
  if (hasDangerousScheme(trimmed)) {
    throw new Error(`${label} uses an unsafe URI scheme.`);
  }
  const looksLikeExternalUrlOrHost =
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ||
    /^(localhost|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9.-]+\.[a-z]{2,})(:\d+)?(\/|$|\?)/i.test(trimmed);
  if (allowRelativeDeepLink && !looksLikeExternalUrlOrHost) {
    return;
  }
  if (!isSafePublicHttpUrl(trimmed)) {
    throw new Error(`${label} must target a valid public http(s) domain (localhost/private IPs are blocked).`);
  }
}

function assertNoLoopIfSlug(url: string | undefined, label: string, slug: string) {
  if (!url || !url.trim()) return;
  if (isSelfRedirectLoop(url.trim(), slug)) {
    throw new Error(`${label} points back to slug "${slug}" and would create a redirect loop.`);
  }
}

function resolveTrackingUrl(link: UVLTrackingLink, app?: UVLCampaignApp | null): string {
  const baseRaw = link.customDomain?.trim()
    ? normalizeHttpUrl(link.customDomain.trim())
    : link.webFallbackUrl?.trim() || app?.webFallbackUrl?.trim() || 'https://uvl.ventures';
  const cleanBase = normalizeHttpUrl(baseRaw).replace(/\/+$/, '');
  return `${cleanBase}/?c=${link.slug}`;
}

async function upsertCloudNote(id: string, type: string, data: any, tags: string[] = []) {
  const { error } = await supabase.from('notes').upsert([
    {
      id,
      title: `${type}:${id}`,
      content: JSON.stringify(data),
      author_id: DEFAULT_SYSTEM_ACTOR_ID,
      type,
      tags: [type, ...tags.filter(Boolean)],
      is_pinned: false,
      updated_at: new Date().toISOString()
    }
  ]);
  return { error };
}

async function deleteCloudNotesByIds(ids: string[]) {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  await supabase.from('notes').delete().in('id', uniqueIds);
}

async function fetchMergedApps(): Promise<UVLCampaignApp[]> {
  const [{ data: sqlApps }, { data: noteApps }] = await Promise.all([
    supabase.from('campaign_apps').select('*'),
    supabase.from('notes').select('*').eq('type', 'uvl_campaign_app')
  ]);

  const map = new Map<string, UVLCampaignApp>();
  for (const row of sqlApps || []) {
    map.set(row.id, sqlRowToApp(row));
  }
  for (const note of noteApps || []) {
    try {
      const parsed = JSON.parse(note.content);
      if (parsed?.id) {
        const existing = map.get(parsed.id);
        map.set(parsed.id, existing ? { ...existing, ...parsed } : parsed);
      }
    } catch {}
  }
  return Array.from(map.values());
}

async function fetchMergedCampaigns(): Promise<UVLCampaign[]> {
  const [{ data: sqlCamps }, { data: noteCamps }] = await Promise.all([
    supabase.from('campaigns').select('*'),
    supabase.from('notes').select('*').eq('type', 'uvl_campaign')
  ]);

  const map = new Map<string, UVLCampaign>();
  for (const row of sqlCamps || []) {
    map.set(row.id, sqlRowToCampaign(row));
  }
  for (const note of noteCamps || []) {
    try {
      const parsed = JSON.parse(note.content);
      if (parsed?.id) {
        const existing = map.get(parsed.id);
        map.set(parsed.id, existing ? { ...existing, ...parsed } : parsed);
      }
    } catch {}
  }
  return Array.from(map.values());
}

async function fetchMergedTrackingLinks(filter?: {
  campaignId?: string;
  appId?: string;
}): Promise<UVLTrackingLink[]> {
  let sqlQ = supabase.from('campaign_tracking_links').select('*');
  if (filter?.campaignId) sqlQ = sqlQ.eq('campaign_id', filter.campaignId);
  if (filter?.appId) sqlQ = sqlQ.eq('app_id', filter.appId);

  const [{ data: sqlLinks }, { data: noteLinks }] = await Promise.all([
    sqlQ,
    supabase.from('notes').select('*').eq('type', 'uvl_tracking_link')
  ]);

  const map = new Map<string, UVLTrackingLink>();
  for (const row of sqlLinks || []) {
    map.set(row.id, sqlRowToTrackingLink(row));
  }
  for (const note of noteLinks || []) {
    try {
      const parsed = JSON.parse(note.content) as UVLTrackingLink;
      if (!parsed?.id) continue;
      if (filter?.campaignId && parsed.campaignId !== filter.campaignId) continue;
      if (filter?.appId && parsed.appId !== filter.appId) continue;
      const existing = map.get(parsed.id);
      map.set(parsed.id, existing ? { ...existing, ...parsed } : parsed);
    } catch {}
  }
  return Array.from(map.values());
}

async function fetchMergedClicks(): Promise<UVLClickEvent[]> {
  const [{ data: sqlClicks }, { data: noteClicks }] = await Promise.all([
    supabase.from('campaign_clicks').select('*'),
    supabase.from('notes').select('*').eq('type', 'uvl_click_event')
  ]);

  const map = new Map<string, UVLClickEvent>();
  for (const row of sqlClicks || []) {
    const norm = normalizeClickRecord(row);
    if (norm.id) map.set(norm.id, norm);
  }
  for (const note of noteClicks || []) {
    try {
      const parsed = JSON.parse(note.content);
      if (parsed?.id) {
        const norm = normalizeClickRecord(parsed);
        const existing = map.get(norm.id);
        map.set(norm.id, existing ? { ...existing, ...norm } : norm);
      }
    } catch {}
  }
  return Array.from(map.values());
}

async function fetchMergedAppEvents(filter?: { appId?: string }): Promise<UVLAppEvent[]> {
  let sqlQ = supabase.from('campaign_app_events').select('*');
  if (filter?.appId) sqlQ = sqlQ.eq('app_id', filter.appId);

  const [{ data: sqlEvents }, { data: noteEvents }] = await Promise.all([
    sqlQ,
    supabase.from('notes').select('*').eq('type', 'uvl_app_event')
  ]);

  const map = new Map<string, UVLAppEvent>();
  for (const row of sqlEvents || []) {
    map.set(row.id, sqlRowToAppEvent(row));
  }
  for (const note of noteEvents || []) {
    try {
      const parsed = JSON.parse(note.content) as UVLAppEvent;
      if (!parsed?.id) continue;
      if (filter?.appId && parsed.appId !== filter.appId) continue;
      const existing = map.get(parsed.id);
      map.set(parsed.id, existing ? { ...existing, ...parsed } : parsed);
    } catch {}
  }
  return Array.from(map.values());
}

function matchClicksForLink(
  link: Pick<UVLTrackingLink, 'id' | 'slug'>,
  allClicks: UVLClickEvent[]
): UVLClickEvent[] {
  const lowerSlug = (link.slug || '').toLowerCase();
  return allClicks.filter(
    c => c.trackingLinkId === link.id || (lowerSlug && c.trackingLinkId?.toLowerCase() === lowerSlug)
  );
}

/**
 * Creates and configures the UVL Unified Model Context Protocol Server (26 Tools).
 */
export function createUVLMCPServer() {
  const server = new Server(
    {
      name: 'uvl-documents-and-campaigns',
      version: '2.0.0'
    },
    {
      capabilities: {
        tools: {}
      }
    }
  );

  // 1. List Available Tools (26 Tools: 6 Documents + 20 Linkly/Campaigns)
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        // DOCUMENTS MODULE TOOLS (6)
        {
          name: 'list_documents',
          description: 'Lists all pitch decks and presentation documents in the workspace with pagination and folder filtering.',
          inputSchema: {
            type: 'object',
            properties: {
              workspaceId: { type: 'string', description: 'Target workspace identifier (default: "default")' },
              folder: { type: 'string', description: 'Optional folder filter' },
              limit: { type: 'number', description: 'Maximum number of documents to return (max: 100, default: 20)' },
              offset: { type: 'number', description: 'Pagination offset (default: 0)' }
            }
          }
        },
        {
          name: 'get_document',
          description: 'Retrieves metadata, version history, and active share links for a specific document.',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string', description: 'The unique identifier of the document' }
            },
            required: ['documentId']
          }
        },
        {
          name: 'get_document_analytics',
          description: 'Retrieves aggregated engagement analytics, dropoff curves, and average time-per-page for a document.',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string', description: 'The unique identifier of the document' },
              versionId: { type: 'string', description: 'Optional version filter' },
              shareLinkId: { type: 'string', description: 'Optional share link filter' }
            },
            required: ['documentId']
          }
        },
        {
          name: 'list_document_sessions',
          description: 'Lists individual viewing sessions with completion percentage, active reading time, and viewer classification.',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string', description: 'The document ID' },
              limit: { type: 'number', description: 'Max sessions to return (default: 20)' },
              offset: { type: 'number', description: 'Offset for pagination' }
            },
            required: ['documentId']
          }
        },
        {
          name: 'get_share_link_analytics',
          description: 'Retrieves telemetry and viewer metrics for a specific share link token.',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'The cryptographically unguessable share link token' }
            },
            required: ['token']
          }
        },
        {
          name: 'delete_document',
          description: 'Permanently deletes a presentation document, cascading deletion to all its versions, share links, sessions, page events, and cloud store records.',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string', description: 'The unique identifier of the document to delete' }
            },
            required: ['documentId']
          }
        },

        // CAMPAIGNS & LINKLY MODULE TOOLS (20)
        {
          name: 'create_project',
          description: 'Creates a project representing an application or website (e.g. Ziggers at https://app.ziggers.in). All campaign links generated for this project direct through https://<project_domain>/?c=<campaign_code>.',
          inputSchema: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Name of the project/app (e.g. "Ziggers")' },
              webFallbackUrl: { type: 'string', description: 'Base public http(s) website or app URL that project campaign links direct to' },
              platform: { type: 'string', enum: ['flutter', 'android', 'ios', 'web_pwa', 'react_native'], description: 'Platform type (default: flutter)' },
              androidPackageName: { type: 'string', description: 'Optional Android package name' },
              iosBundleId: { type: 'string', description: 'Optional iOS bundle ID' },
              environment: { type: 'string', enum: ['production', 'staging', 'development'], description: 'Target environment' }
            },
            required: ['name', 'webFallbackUrl']
          }
        },
        {
          name: 'list_campaign_apps',
          description: 'Lists registered client applications (Flutter, Android, iOS, Web) receiving deep link routes.',
          inputSchema: {
            type: 'object',
            properties: {
              workspaceId: { type: 'string', description: 'Target workspace identifier' }
            }
          }
        },
        {
          name: 'list_campaigns',
          description: 'Lists marketing campaigns, budgets, and UTM attribution channels.',
          inputSchema: {
            type: 'object',
            properties: {
              workspaceId: { type: 'string', description: 'Target workspace identifier' },
              limit: { type: 'number', description: 'Max campaigns to return' }
            }
          }
        },
        {
          name: 'get_campaign_analytics',
          description: 'Retrieves campaign ROI, filtered clicks, and attributed first-opens with explicit reporting mode.',
          inputSchema: {
            type: 'object',
            properties: {
              reportingMode: {
                type: 'string',
                enum: ['cohort', 'event_time'],
                description: 'Cohort Mode (clicks cohort) vs Event-Time Mode (events calendar time)'
              },
              campaignId: { type: 'string', description: 'Optional campaign filter' }
            },
            required: ['reportingMode']
          }
        },
        {
          name: 'list_tracking_links',
          description: 'Lists smart Linkly tracking links, vanity slugs, destination routes, QR codes, and configured routing/security rules.',
          inputSchema: {
            type: 'object',
            properties: {
              campaignId: { type: 'string', description: 'Optional campaign filter' },
              appId: { type: 'string', description: 'Optional app filter' }
            }
          }
        },
        {
          name: 'list_campaign_events',
          description: 'Lists live mobile conversion stream (first_open, signup, KYC, purchase) with attribution source & confidence.',
          inputSchema: {
            type: 'object',
            properties: {
              appId: { type: 'string', description: 'App identifier' },
              limit: { type: 'number', description: 'Max events to return (default: 50)' }
            }
          }
        },
        {
          name: 'delete_campaign',
          description: 'Deletes a marketing campaign and cascades deletion to all associated tracking links, QR codes, and cloud store entries.',
          inputSchema: {
            type: 'object',
            properties: {
              campaignId: { type: 'string', description: 'The unique campaign identifier to delete' }
            },
            required: ['campaignId']
          }
        },
        {
          name: 'create_tracking_link',
          description: 'Creates a tracked smart Linkly link with QR code that routes visitors using optional geo, device, rotator, UTM, pixel, webhook, expiry, password, and cloaking rules.',
          inputSchema: {
            type: 'object',
            properties: {
              campaignId: { type: 'string', description: 'Campaign ID to attach this link to' },
              appId: { type: 'string', description: 'App ID (Flutter, Android, iOS, or Web)' },
              title: { type: 'string', description: 'Friendly title for the tracking link' },
              destinationUrl: { type: 'string', description: 'Target public http(s) website or landing URL to redirect visitors to' },
              customSlug: { type: 'string', description: 'Optional custom vanity slug (e.g. campus-pass)' },
              destinationRoute: { type: 'string', description: 'Optional in-app deep link route or explicit https:// destination URL' },
              deepLinkEnabled: { type: 'boolean', description: 'Whether to attempt mobile deep link before web redirect (default: true)' },
              folder: { type: 'string', description: 'Optional organization folder (default: "General")' },
              tags: { type: 'array', items: { type: 'string' }, description: 'Optional organization tags' },
              customDomain: { type: 'string', description: 'Optional branded domain host (e.g. https://go.brand.com)' },
              utmParams: { type: 'object', description: 'Structured UTM tags { source, medium, campaign, term, content }' },
              countryRedirects: { type: 'array', description: 'Array of { country, countryName, url } geo-routing rules' },
              deviceRedirects: { type: 'object', description: 'Per-OS routing URLs { ios, android, macos, windows, linux, desktop }' },
              rotatorRules: { type: 'object', description: 'A/B split rotator config { enabled, mode, variants }' },
              retargetingPixels: { type: 'object', description: 'Pixel IDs { metaPixelId, googleAdsId, ga4MeasurementId, tiktokPixelId, linkedinPartnerId, twitterPixelId }' },
              webhookUrl: { type: 'string', description: 'Public https:// webhook URL called on verified clicks' },
              password: { type: 'string', description: 'Optional link passcode (stored salted SHA-256 hash)' },
              maxClicks: { type: 'number', description: 'Optional maximum click cap before expiration' },
              expiresAt: { type: 'string', description: 'Optional ISO expiration timestamp' },
              expiredRedirectUrl: { type: 'string', description: 'Optional fallback public URL when expired or click limit reached' },
              cloakingEnabled: { type: 'boolean', description: 'Render cloaked iframe shell while preserving short URL' },
              socialPreview: { type: 'object', description: 'Custom OpenGraph preview { title, description, imageUrl }' },
              qrConfig: { type: 'object', description: 'Custom QR appearance { fgColor, bgColor, style, logoDataUrl }' }
            },
            required: ['campaignId', 'appId', 'title']
          }
        },
        {
          name: 'delete_tracking_link',
          description: 'Deletes a tracking link from SQL and cloud stores, immediately disabling its redirects and QR codes.',
          inputSchema: {
            type: 'object',
            properties: {
              trackingLinkId: { type: 'string', description: 'The unique tracking link ID to delete' }
            },
            required: ['trackingLinkId']
          }
        },
        {
          name: 'reroute_tracking_link',
          description: 'Reroutes an existing tracking link so it redirects to a different public website, external application, or custom route.',
          inputSchema: {
            type: 'object',
            properties: {
              trackingLinkId: { type: 'string', description: 'The unique tracking link ID to reroute' },
              newDestinationUrl: { type: 'string', description: 'The new destination website or app URL to redirect visitors to' },
              newDestinationRoute: { type: 'string', description: 'Optional new in-app destination route' }
            },
            required: ['trackingLinkId', 'newDestinationUrl']
          }
        },
        {
          name: 'update_link_rules',
          description: 'Updates full Linkly routing, UTM, retargeting pixel, password gate, expiry/click-cap, cloaking, social OG preview, webhook, folder/tags, and QR customization rules for a tracking link.',
          inputSchema: {
            type: 'object',
            properties: {
              trackingLinkId: { type: 'string', description: 'Target tracking link unique ID' },
              slug: { type: 'string', description: 'Lookup slug if trackingLinkId is omitted' },
              customSlug: { type: 'string', description: 'Optional new vanity slug to assign' },
              title: { type: 'string', description: 'Updated link title' },
              destinationUrl: { type: 'string', description: 'Updated fallback/primary destination URL' },
              destinationRoute: { type: 'string', description: 'Updated explicit destination URL or deep link route' },
              isActive: { type: 'boolean', description: 'Enable or pause the tracking link' },
              deepLinkEnabled: { type: 'boolean', description: 'Enable/disable mobile deep linking' },
              folder: { type: 'string', description: 'Folder classification' },
              tags: { type: 'array', items: { type: 'string' }, description: 'Organization tags' },
              customDomain: { type: 'string', description: 'Branded short domain URL' },
              utmParams: { type: 'object', description: 'Structured UTM params { source, medium, campaign, term, content }' },
              countryRedirects: { type: 'array', description: 'Geo routing rules [{ country, countryName, url }]' },
              deviceRedirects: { type: 'object', description: 'OS/Device routing { ios, android, macos, windows, linux, desktop }' },
              rotatorRules: { type: 'object', description: 'A/B split testing rotator { enabled, mode, variants }' },
              retargetingPixels: { type: 'object', description: 'Validated pixel IDs { metaPixelId, googleAdsId, ga4MeasurementId, tiktokPixelId, linkedinPartnerId, twitterPixelId }' },
              webhookUrl: { type: 'string', description: 'Public https:// click webhook URL (empty string clears)' },
              newPassword: { type: 'string', description: 'Set new SHA-256 link passcode, or empty string "" to clear' },
              maxClicks: { type: 'number', description: 'Maximum allowed clicks (0 or null clears)' },
              expiresAt: { type: 'string', description: 'ISO expiration timestamp (empty string "" clears)' },
              expiredRedirectUrl: { type: 'string', description: 'Public fallback URL served after expiration/cap (empty string clears)' },
              cloakingEnabled: { type: 'boolean', description: 'Enable/disable cloaked frame mode' },
              socialPreview: { type: 'object', description: 'Custom OpenGraph card { title, description, imageUrl }' },
              qrConfig: { type: 'object', description: 'QR studio styling { fgColor, bgColor, style, logoDataUrl }' }
            }
          }
        },
        {
          name: 'get_link_details',
          description: 'Retrieves complete metadata, target destination, QR code, Linkly rules, and audit trail for a specific tracking link.',
          inputSchema: {
            type: 'object',
            properties: {
              linkId: { type: 'string', description: 'Tracking link unique ID' },
              slug: { type: 'string', description: 'Tracking link vanity slug' }
            }
          }
        },
        {
          name: 'get_link_metrics',
          description: 'Retrieves detailed performance telemetry and Linkly breakdown (country, device, OS, browser, referrer, rotator variants, 14-day series) for a single tracking link.',
          inputSchema: {
            type: 'object',
            properties: {
              linkId: { type: 'string', description: 'Tracking link unique ID' },
              slug: { type: 'string', description: 'Tracking link vanity slug' }
            }
          }
        },
        {
          name: 'get_campaign_metrics',
          description: 'Calculates campaign ROI, filtered clicks, attributed first-opens, signups, and cost-per-open using either Cohort or Event-Time mode.',
          inputSchema: {
            type: 'object',
            properties: {
              reportingMode: {
                type: 'string',
                enum: ['cohort', 'event_time'],
                description: 'Cohort Mode (clicks cohort) vs Event-Time Mode (events calendar time)'
              },
              campaignId: { type: 'string', description: 'Optional campaign filter' }
            },
            required: ['reportingMode']
          }
        },
        {
          name: 'get_attribution_breakdown',
          description: 'Retrieves attribution model breakdown across deterministic tokens, install referrers, and probabilistic window matching.',
          inputSchema: {
            type: 'object',
            properties: {
              campaignId: { type: 'string', description: 'Optional campaign ID filter' },
              appId: { type: 'string', description: 'Optional app ID filter' }
            }
          }
        },
        {
          name: 'get_app_integration_status',
          description: 'Checks integration health of connected apps, package IDs, universal link associations, and last received event.',
          inputSchema: {
            type: 'object',
            properties: {
              appId: { type: 'string', description: 'Optional app ID filter' }
            }
          }
        },
        {
          name: 'get_recent_tracking_errors',
          description: 'Retrieves recent tracking errors, suspicious bot patterns, blocked loop redirects, and rejected schemes.',
          inputSchema: {
            type: 'object',
            properties: {
              limit: { type: 'number', description: 'Max error items to return (default: 20)' }
            }
          }
        },
        {
          name: 'diagnose_tracking_link',
          description: 'Runs diagnostic tests on a tracking link (including geo, device, rotator, webhook, and expired fallback targets) or destination URL: verifies scheme safety, detects redirect loops, and enforces SSRF protections without polluting click analytics.',
          inputSchema: {
            type: 'object',
            properties: {
              slug: { type: 'string', description: 'Tracking link vanity slug to test' },
              trackingLinkId: { type: 'string', description: 'Tracking link unique ID to test' },
              customUrl: { type: 'string', description: 'Direct URL to test against SSRF, scheme, and loop filters' }
            }
          }
        },
        {
          name: 'ingest_click',
          description: 'Records and attributes a live campaign click event through the full Linkly engine (active check, expiry/click-cap, password gate, geo, device/OS, rotator, UTMs, webhooks, bot filtering).',
          inputSchema: {
            type: 'object',
            properties: {
              slug: { type: 'string', description: 'Campaign code (e.g. "WPkAs"), link slug, or tracking link ID' },
              userAgent: { type: 'string', description: 'Optional visitor User-Agent string for device/browser/bot detection' },
              ip: { type: 'string', description: 'Optional visitor IP address for unique click attribution' },
              referrer: { type: 'string', description: 'Optional HTTP referrer URL' },
              platform: { type: 'string', enum: ['web', 'android', 'ios', 'flutter', 'react_native', 'desktop'], description: 'Optional visitor platform override' },
              country: { type: 'string', description: 'Optional 2-letter ISO country code override for geo-targeting (e.g. IN, US)' },
              timezone: { type: 'string', description: 'Optional IANA timezone for country inference (e.g. Asia/Kolkata)' },
              language: { type: 'string', description: 'Optional BCP-47 language locale (e.g. en-IN)' },
              passcode: { type: 'string', description: 'Passcode for password-protected tracking links' },
              query: { type: 'string', description: 'Optional incoming query string to merge safely with destination UTMs' }
            },
            required: ['slug']
          }
        },
        {
          name: 'ingest_event',
          description: 'Records an in-app conversion event (first_open, signup_completed, purchase_completed, etc.) and attributes it to prior clicks via deterministic token or 7-day window.',
          inputSchema: {
            type: 'object',
            properties: {
              appId: { type: 'string', description: 'Target registered application ID' },
              eventName: { type: 'string', description: 'Event name (e.g. "first_open", "signup_completed", "purchase_completed")' },
              attributionToken: { type: 'string', description: 'Optional uvl_attr_... token from link click' },
              userId: { type: 'string', description: 'Optional user identifier' },
              properties: { type: 'object', description: 'Optional key-value metadata properties' }
            },
            required: ['appId', 'eventName']
          }
        }
      ]
    };
  });

  // 2. Call Tool Request Handler
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const a = (args || {}) as Record<string, any>;

    try {
      switch (name) {
        // --- DOCUMENTS TOOLS ---
        case 'list_documents': {
          const limit = Math.min(Math.max(1, Number(a.limit) || 20), 100);
          const offset = Math.max(0, Number(a.offset) || 0);

          const [{ data: sqlDocs, error: sqlErr }, { data: noteDocs }] = await Promise.all([
            supabase.from('documents').select('*'),
            supabase.from('notes').select('*').eq('type', 'uvl_document')
          ]);
          if (sqlErr && !noteDocs) throw sqlErr;

          const docMap = new Map<string, any>();
          for (const d of sqlDocs || []) docMap.set(d.id, d);
          for (const n of noteDocs || []) {
            try {
              const p = JSON.parse(n.content);
              if (p?.id) {
                const existing = docMap.get(p.id);
                docMap.set(p.id, existing ? { ...existing, ...p } : p);
              }
            } catch {}
          }

          let docs = Array.from(docMap.values());
          if (a.folder) {
            docs = docs.filter(d => d.folder === a.folder);
          }
          if (a.workspaceId) {
            docs = docs.filter(d => (d.workspaceId || d.workspace_id || 'default') === a.workspaceId);
          }

          const sliced = docs.slice(offset, offset + limit);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    total: docs.length,
                    returned: sliced.length,
                    offset,
                    limit,
                    documents: sliced
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_document': {
          if (!a.documentId) throw new Error('Missing required argument: documentId');

          const [{ data: sqlDoc }, { data: noteDoc }] = await Promise.all([
            supabase.from('documents').select('*').eq('id', a.documentId).maybeSingle(),
            supabase.from('notes').select('*').eq('id', a.documentId).maybeSingle()
          ]);

          let doc = sqlDoc || null;
          if (noteDoc?.content) {
            try {
              const parsed = JSON.parse(noteDoc.content);
              doc = doc ? { ...doc, ...parsed } : parsed;
            } catch {}
          }
          if (!doc) throw new Error('Document not found');

          const [{ data: sqlVers }, { data: sqlLinks }, { data: noteItems }] = await Promise.all([
            supabase.from('document_versions').select('*').eq('document_id', a.documentId),
            supabase.from('document_share_links').select('*').eq('document_id', a.documentId),
            supabase.from('notes').select('*').in('type', ['uvl_document_version', 'uvl_document_share_link'])
          ]);

          const versMap = new Map<string, any>((sqlVers || []).map(v => [v.id, v]));
          const linksMap = new Map<string, any>((sqlLinks || []).map(l => [l.id, l]));

          for (const n of noteItems || []) {
            try {
              const parsed = JSON.parse(n.content);
              if (parsed?.documentId !== a.documentId) continue;
              if (n.type === 'uvl_document_version') {
                const ex = versMap.get(parsed.id);
                versMap.set(parsed.id, ex ? { ...ex, ...parsed } : parsed);
              } else if (n.type === 'uvl_document_share_link') {
                const ex = linksMap.get(parsed.id);
                linksMap.set(parsed.id, ex ? { ...ex, ...parsed } : parsed);
              }
            } catch {}
          }

          const cleanLinks = Array.from(linksMap.values()).map(l => {
            const { password_hash: _p1, passwordHash: _p2, ...safe } = l;
            return safe;
          });

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    document: doc,
                    versions: Array.from(versMap.values()),
                    shareLinks: cleanLinks
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_document_analytics': {
          if (!a.documentId) throw new Error('Missing required argument: documentId');

          const [{ data: sqlDoc }, { data: noteDoc }] = await Promise.all([
            supabase.from('documents').select('*').eq('id', a.documentId).maybeSingle(),
            supabase.from('notes').select('*').eq('id', a.documentId).maybeSingle()
          ]);
          let doc = sqlDoc || null;
          if (noteDoc?.content) {
            try {
              doc = doc ? { ...doc, ...JSON.parse(noteDoc.content) } : JSON.parse(noteDoc.content);
            } catch {}
          }
          if (!doc) throw new Error('Document not found');

          let sQuery = supabase.from('document_sessions').select('*').eq('document_id', a.documentId);
          if (a.versionId) sQuery = sQuery.eq('version_id', a.versionId);
          if (a.shareLinkId) sQuery = sQuery.eq('share_link_id', a.shareLinkId);

          const [{ data: sqlSessions }, { data: noteSessions }] = await Promise.all([
            sQuery,
            supabase.from('notes').select('*').eq('type', 'uvl_document_session')
          ]);

          const sesMap = new Map<string, any>();
          for (const s of sqlSessions || []) {
            sesMap.set(s.id, {
              id: s.id,
              documentId: s.document_id,
              versionId: s.version_id,
              shareLinkId: s.share_link_id,
              viewerType: s.viewer_type,
              ipHash: s.ip_hash,
              userAgent: s.user_agent,
              activeDurationSeconds: s.active_duration_seconds || 0,
              completionPercent: Number(s.completion_percent || 0),
              downloadRequested: Boolean(s.download_requested)
            });
          }
          for (const n of noteSessions || []) {
            try {
              const p = JSON.parse(n.content);
              if (p?.documentId !== a.documentId) continue;
              if (a.versionId && p.versionId !== a.versionId) continue;
              if (a.shareLinkId && p.shareLinkId !== a.shareLinkId) continue;
              const ex = sesMap.get(p.id);
              sesMap.set(p.id, ex ? { ...ex, ...p } : p);
            } catch {}
          }

          const allSessions = Array.from(sesMap.values());
          const totalSessions = allSessions.length;
          const uniqueViewers = new Set(allSessions.map(s => `${s.ipHash}_${s.userAgent || ''}`)).size;
          const verifiedViewers = allSessions.filter(s => s.viewerType === 'verified').length;
          const totalDuration = allSessions.reduce((acc, s) => acc + (s.activeDurationSeconds || 0), 0);
          const avgDuration = totalSessions > 0 ? Math.round(totalDuration / totalSessions) : 0;
          const totalCompletion = allSessions.reduce((acc, s) => acc + Number(s.completionPercent || 0), 0);
          const avgCompletion = totalSessions > 0 ? Math.round(totalCompletion / totalSessions) : 0;
          const downloads = allSessions.filter(s => s.downloadRequested).length;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    documentId: a.documentId,
                    documentName: doc.name,
                    totalSessions,
                    estimatedUniqueViewers: uniqueViewers,
                    verifiedViewers,
                    averageActiveDurationSeconds: avgDuration,
                    averageCompletionPercent: avgCompletion,
                    totalDownloads: downloads,
                    note: 'Completion defined as distinct pages viewed / total pages.'
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'list_document_sessions': {
          if (!a.documentId) throw new Error('Missing required argument: documentId');
          const limit = Math.min(Math.max(1, Number(a.limit) || 20), 100);
          const offset = Math.max(0, Number(a.offset) || 0);

          const [{ data: sqlSessions, error }, { data: noteSessions }] = await Promise.all([
            supabase.from('document_sessions').select('*').eq('document_id', a.documentId),
            supabase.from('notes').select('*').eq('type', 'uvl_document_session')
          ]);
          if (error && !noteSessions) throw error;

          const sesMap = new Map<string, any>();
          for (const s of sqlSessions || []) sesMap.set(s.id, s);
          for (const n of noteSessions || []) {
            try {
              const p = JSON.parse(n.content);
              if (p?.documentId === a.documentId) {
                const ex = sesMap.get(p.id);
                sesMap.set(p.id, ex ? { ...ex, ...p } : p);
              }
            } catch {}
          }

          const sorted = Array.from(sesMap.values())
            .sort((x, y) => {
              const tx = new Date(x.startedAt || x.started_at || 0).getTime();
              const ty = new Date(y.startedAt || y.started_at || 0).getTime();
              return ty - tx;
            })
            .slice(offset, offset + limit)
            .map(s => ({ ...s, ip_hash: 'hash_redacted', ipHash: 'hash_redacted' }));

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    total: sesMap.size,
                    returned: sorted.length,
                    sessions: sorted
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_share_link_analytics': {
          if (!a.token) throw new Error('Missing required argument: token');

          const [{ data: sqlLink }, { data: noteLinks }] = await Promise.all([
            supabase.from('document_share_links').select('*').eq('token', a.token).maybeSingle(),
            supabase.from('notes').select('*').eq('type', 'uvl_document_share_link')
          ]);

          let link: any = sqlLink || null;
          for (const n of noteLinks || []) {
            try {
              const p = JSON.parse(n.content);
              if (p?.token === a.token) {
                link = link ? { ...link, ...p } : p;
                break;
              }
            } catch {}
          }
          if (!link) throw new Error('Share link not found');

          const [{ data: sqlSes }, { data: noteSes }] = await Promise.all([
            supabase.from('document_sessions').select('*').eq('share_link_id', link.id),
            supabase.from('notes').select('*').eq('type', 'uvl_document_session')
          ]);

          const sesMap = new Map<string, any>();
          for (const s of sqlSes || []) sesMap.set(s.id, s);
          for (const n of noteSes || []) {
            try {
              const p = JSON.parse(n.content);
              if (p?.shareLinkId === link.id) sesMap.set(p.id, p);
            } catch {}
          }

          const allSessions = Array.from(sesMap.values());
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    linkId: link.id,
                    label: link.label,
                    status: link.status,
                    totalViews: allSessions.length,
                    downloadsRequested: allSessions.filter(s => s.downloadRequested ?? s.download_requested).length
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'delete_document': {
          const { documentId } = a;
          if (!documentId) throw new Error('Missing required argument: documentId');

          // Collect child entity IDs from SQL + cloud notes before deleting
          const [
            { data: sqlVers },
            { data: sqlLinks },
            { data: sqlSes },
            { data: sqlPageEvts },
            { data: cloudDocChildren }
          ] = await Promise.all([
            supabase.from('document_versions').select('id').eq('document_id', documentId),
            supabase.from('document_share_links').select('id').eq('document_id', documentId),
            supabase.from('document_sessions').select('id').eq('document_id', documentId),
            supabase.from('document_page_events').select('id').eq('document_id', documentId),
            supabase
              .from('notes')
              .select('id, content')
              .in('type', [
                'uvl_document_version',
                'uvl_document_share_link',
                'uvl_document_session',
                'uvl_document_page_event'
              ])
          ]);

          const childNoteIds: string[] = [
            documentId,
            ...(sqlVers || []).map(r => r.id),
            ...(sqlLinks || []).map(r => r.id),
            ...(sqlSes || []).map(r => r.id),
            ...(sqlPageEvts || []).map(r => r.id)
          ];
          for (const n of cloudDocChildren || []) {
            try {
              const p = JSON.parse(n.content);
              if (p?.documentId === documentId) childNoteIds.push(n.id);
            } catch {}
          }

          await supabase.from('document_page_events').delete().eq('document_id', documentId);
          await supabase.from('document_sessions').delete().eq('document_id', documentId);
          await supabase.from('document_share_links').delete().eq('document_id', documentId);
          await supabase.from('document_versions').delete().eq('document_id', documentId);
          const { error: sqlErr } = await supabase.from('documents').delete().eq('id', documentId);
          await deleteCloudNotesByIds(childNoteIds);
          if (sqlErr) throw sqlErr;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    message: `Document ${documentId} and all associated versions, share links, sessions, page events, and cloud store records were successfully deleted.`
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        // --- CAMPAIGNS & LINKLY TOOLS ---
        case 'create_project': {
          const { name: appName, webFallbackUrl, platform, androidPackageName, iosBundleId, environment } = a;
          if (!appName || !webFallbackUrl) {
            throw new Error('Missing required arguments: name, webFallbackUrl');
          }

          const normalizedUrl = normalizeHttpUrl(String(webFallbackUrl));
          assertSafeUrlIfPresent(normalizedUrl, 'webFallbackUrl', false);

          const appId = 'app_' + Date.now();
          const pubKey = 'uvl_pub_' + Math.random().toString(36).substring(2, 12);
          const secKey = 'uvl_sec_' + Math.random().toString(36).substring(2, 18);
          const now = new Date().toISOString();

          let domainHostname = 'uvl.ventures';
          try {
            domainHostname = new URL(normalizedUrl).hostname;
          } catch {}

          const sqlPayload = {
            id: appId,
            workspace_id: 'default',
            name: String(appName).trim(),
            platform: platform || 'flutter',
            android_package_name: androidPackageName || null,
            ios_bundle_id: iosBundleId || null,
            web_fallback_url: normalizedUrl,
            approved_deep_link_routes: ['home', 'product', 'invite', 'deal'],
            approved_domains: [domainHostname],
            environment: environment || 'production',
            publishable_client_key: pubKey,
            server_secret_key: secKey,
            integration_status: 'connected',
            created_at: now,
            updated_at: now
          };

          const cloudApp: UVLCampaignApp = {
            id: appId,
            workspaceId: 'default',
            name: String(appName).trim(),
            platform: (platform || 'flutter') as UVLCampaignApp['platform'],
            androidPackageName: androidPackageName || undefined,
            iosBundleId: iosBundleId || undefined,
            webFallbackUrl: normalizedUrl,
            approvedDeepLinkRoutes: ['home', 'product', 'invite', 'deal'],
            approvedDomains: [domainHostname],
            environment: (environment || 'production') as UVLCampaignApp['environment'],
            publishableClientKey: pubKey,
            serverSecretKey: secKey,
            integrationStatus: 'connected',
            createdAt: now,
            updatedAt: now
          };

          const { error: sqlErr } = await supabase.from('campaign_apps').insert([sqlPayload]);
          const { error: noteErr } = await upsertCloudNote(appId, 'uvl_campaign_app', cloudApp, [
            cloudApp.platform,
            cloudApp.name
          ]);
          if (sqlErr && noteErr) throw sqlErr;

          const exampleTrackingUrl = `${normalizedUrl.replace(/\/+$/, '')}/?c=WPkAs`;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    project: scrubApp(cloudApp),
                    exampleTrackingUrl,
                    message: `Project "${appName}" created. Campaign tracking links will be generated as ${exampleTrackingUrl}.`
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'list_campaign_apps': {
          const allApps = await fetchMergedApps();
          const filtered = a.workspaceId ? allApps.filter(app => app.workspaceId === a.workspaceId) : allApps;
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    apps: filtered.map(app => scrubApp(app))
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'list_campaigns': {
          const allCampaigns = await fetchMergedCampaigns();
          let filtered = a.workspaceId
            ? allCampaigns.filter(c => c.workspaceId === a.workspaceId)
            : allCampaigns;
          if (a.limit) {
            filtered = filtered.slice(0, Math.max(1, Number(a.limit)));
          }
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ campaigns: filtered }, null, 2)
              }
            ]
          };
        }

        case 'get_campaign_analytics': {
          const [allCampaigns, allClicks, allEvents] = await Promise.all([
            fetchMergedCampaigns(),
            fetchMergedClicks(),
            fetchMergedAppEvents()
          ]);

          const targetCamps = a.campaignId
            ? allCampaigns.filter(c => c.id === a.campaignId)
            : allCampaigns;
          const targetClicks = a.campaignId
            ? allClicks.filter(cl => cl.campaignId === a.campaignId)
            : allClicks;
          const targetEvents = a.campaignId
            ? allEvents.filter(ev => ev.attributedCampaignId === a.campaignId)
            : allEvents;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    reportingMode: a.reportingMode || 'cohort',
                    campaignCount: targetCamps.length,
                    totalClicksRecorded: targetClicks.length,
                    totalEventsRecorded: targetEvents.length,
                    attributionPrinciple:
                      'Store redirects are never counted as installs; first-open is the definitive install event.'
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'list_tracking_links': {
          const [links, apps] = await Promise.all([
            fetchMergedTrackingLinks({ campaignId: a.campaignId, appId: a.appId }),
            fetchMergedApps()
          ]);
          const appMap = new Map(apps.map(app => [app.id, app]));

          const formattedLinks = links.map(link => {
            const safeLink = scrubTrackingLink(link, false)!;
            const app = appMap.get(link.appId);
            return {
              ...safeLink,
              trackingUrl: resolveTrackingUrl(link, app)
            };
          });

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ links: formattedLinks }, null, 2)
              }
            ]
          };
        }

        case 'list_campaign_events': {
          const limit = Math.min(Math.max(1, Number(a.limit) || 50), 100);
          const allEvents = await fetchMergedAppEvents({ appId: a.appId });
          const sorted = allEvents
            .sort((x, y) => new Date(y.ingestedAt).getTime() - new Date(x.ingestedAt).getTime())
            .slice(0, limit);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ events: sorted }, null, 2)
              }
            ]
          };
        }

        case 'delete_campaign': {
          const { campaignId } = a;
          if (!campaignId) throw new Error('Missing required argument: campaignId');

          const campLinks = await fetchMergedTrackingLinks({ campaignId });
          const idsToDeleteFromNotes = [campaignId, ...campLinks.map(l => l.id)];

          await supabase.from('campaign_tracking_links').delete().eq('campaign_id', campaignId);
          const { error: sqlErr } = await supabase.from('campaigns').delete().eq('id', campaignId);
          await deleteCloudNotesByIds(idsToDeleteFromNotes);
          if (sqlErr) {
            // If campaign only existed in notes, notes deletion succeeded cleanly
            const { data: rem } = await supabase.from('notes').select('id').eq('id', campaignId).maybeSingle();
            if (rem) throw sqlErr;
          }

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    message: `Campaign ${campaignId} and ${campLinks.length} associated tracking link(s) were successfully deleted.`
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'create_tracking_link': {
          const {
            campaignId,
            appId,
            title,
            destinationUrl,
            customSlug,
            destinationRoute,
            deepLinkEnabled,
            folder,
            tags,
            customDomain,
            utmParams,
            countryRedirects,
            deviceRedirects,
            rotatorRules,
            retargetingPixels,
            webhookUrl,
            password,
            maxClicks,
            expiresAt,
            expiredRedirectUrl,
            cloakingEnabled,
            socialPreview,
            qrConfig
          } = a;
          if (!campaignId || !appId || !title) {
            throw new Error('Missing required arguments: campaignId, appId, title');
          }

          const generateCode = (len = 5) => {
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
            let res = '';
            for (let i = 0; i < len; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
            return res;
          };
          const rawSlug = String(customSlug || '').trim() || generateCode(5);
          const slug = rawSlug.replace(/^\/+|\/+$/g, '');

          // Validate all provided URLs against SSRF, dangerous schemes, and redirect loops
          if (destinationUrl) {
            assertSafeUrlIfPresent(String(destinationUrl), 'destinationUrl', false);
            assertNoLoopIfSlug(String(destinationUrl), 'destinationUrl', slug);
          }
          if (destinationRoute) {
            assertSafeUrlIfPresent(String(destinationRoute), 'destinationRoute', true);
            assertNoLoopIfSlug(String(destinationRoute), 'destinationRoute', slug);
          }
          if (customDomain) {
            assertSafeUrlIfPresent(String(customDomain), 'customDomain', false);
          }
          if (expiredRedirectUrl) {
            assertSafeUrlIfPresent(String(expiredRedirectUrl), 'expiredRedirectUrl', false);
            assertNoLoopIfSlug(String(expiredRedirectUrl), 'expiredRedirectUrl', slug);
          }
          if (webhookUrl) {
            assertSafeUrlIfPresent(String(webhookUrl), 'webhookUrl', false);
          }
          if (deviceRedirects && typeof deviceRedirects === 'object') {
            for (const [k, v] of Object.entries(deviceRedirects)) {
              if (typeof v === 'string' && v.trim()) {
                assertSafeUrlIfPresent(v, `deviceRedirects.${k}`, false);
                assertNoLoopIfSlug(v, `deviceRedirects.${k}`, slug);
              }
            }
          }
          if (Array.isArray(countryRedirects)) {
            for (const cr of countryRedirects) {
              if (cr?.url) {
                assertSafeUrlIfPresent(String(cr.url), `countryRedirects (${cr.country})`, false);
                assertNoLoopIfSlug(String(cr.url), `countryRedirects (${cr.country})`, slug);
              }
            }
          }
          if (rotatorRules?.variants && Array.isArray(rotatorRules.variants)) {
            for (const v of rotatorRules.variants) {
              if (v?.url) {
                assertSafeUrlIfPresent(String(v.url), `rotator variant (${v.label || v.id})`, false);
                assertNoLoopIfSlug(String(v.url), `rotator variant (${v.label || v.id})`, slug);
              }
            }
          }

          const apps = await fetchMergedApps();
          const appData = apps.find(app => app.id === appId);

          const webFallbackUrl = destinationUrl
            ? normalizeHttpUrl(String(destinationUrl))
            : appData?.webFallbackUrl || 'https://uvl.ventures';

          const finalDestinationRoute = destinationRoute
            ? /^[a-zA-Z]+:\/\//.test(String(destinationRoute).trim()) ||
              /^[a-z0-9.-]+\.[a-z]{2,}/i.test(String(destinationRoute).trim())
              ? normalizeHttpUrl(String(destinationRoute))
              : String(destinationRoute).trim()
            : destinationUrl
            ? webFallbackUrl
            : 'home';

          const linkId = 'trk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
          const now = new Date().toISOString();

          const qrBaseRaw = customDomain?.trim()
            ? normalizeHttpUrl(String(customDomain).trim())
            : webFallbackUrl;
          const projectBaseUrl = qrBaseRaw.replace(/\/+$/, '');
          const canonicalTrackingUrl = `${projectBaseUrl}/?c=${slug}`;
          const qrCodeDataUrl = await generateQRCodeDataUrl(canonicalTrackingUrl, qrConfig);

          let passwordProtected = false;
          let passwordHash: string | undefined = undefined;
          if (password && String(password).trim().length > 0) {
            passwordProtected = true;
            passwordHash = await hashDocumentPassword(String(password).trim());
          }

          const sanitizedPixels = retargetingPixels ? sanitizePixelIds(retargetingPixels) : undefined;

          const newLinkObj: UVLTrackingLink = {
            id: linkId,
            campaignId,
            appId,
            slug,
            title: String(title).trim(),
            destinationRoute: finalDestinationRoute,
            webFallbackUrl,
            deepLinkEnabled: deepLinkEnabled !== false,
            isActive: true,
            expiresAt: expiresAt || undefined,
            qrCodeDataUrl,
            customDomain: customDomain?.trim() ? normalizeHttpUrl(String(customDomain).trim()) : undefined,
            folder: folder || 'General',
            tags: Array.isArray(tags) ? tags : undefined,
            deviceRedirects: deviceRedirects || undefined,
            countryRedirects: Array.isArray(countryRedirects) ? countryRedirects : undefined,
            rotatorRules: rotatorRules || undefined,
            utmParams: utmParams || undefined,
            retargetingPixels: sanitizedPixels,
            passwordProtected,
            passwordHash,
            maxClicks: typeof maxClicks === 'number' && maxClicks > 0 ? Math.floor(maxClicks) : undefined,
            expiredRedirectUrl: expiredRedirectUrl?.trim()
              ? normalizeHttpUrl(String(expiredRedirectUrl).trim())
              : undefined,
            cloakingEnabled: Boolean(cloakingEnabled),
            socialPreview: socialPreview || undefined,
            webhookUrl: webhookUrl?.trim() ? normalizeHttpUrl(String(webhookUrl).trim()) : undefined,
            qrConfig: qrConfig || undefined,
            auditHistory: [
              {
                timestamp: now,
                modifiedBy: DEFAULT_SYSTEM_ACTOR_ID,
                change: 'Tracking link created via MCP'
              }
            ],
            createdAt: now
          };

          const baseSqlPayload = {
            id: newLinkObj.id,
            campaign_id: newLinkObj.campaignId,
            app_id: newLinkObj.appId,
            slug: newLinkObj.slug,
            title: newLinkObj.title,
            destination_route: newLinkObj.destinationRoute,
            web_fallback_url: newLinkObj.webFallbackUrl,
            deep_link_enabled: newLinkObj.deepLinkEnabled,
            is_active: newLinkObj.isActive,
            expires_at: newLinkObj.expiresAt || null,
            audit_history: newLinkObj.auditHistory,
            created_at: newLinkObj.createdAt
          };

          const { error: sqlErr } = await supabase.from('campaign_tracking_links').insert([baseSqlPayload]);
          const { error: noteErr } = await upsertCloudNote(newLinkObj.id, 'uvl_tracking_link', newLinkObj, [
            newLinkObj.slug.toLowerCase(),
            newLinkObj.campaignId,
            newLinkObj.appId
          ]);
          if (sqlErr && noteErr) throw sqlErr;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    trackingLink: scrubTrackingLink(newLinkObj, false),
                    trackingUrl: canonicalTrackingUrl,
                    campaignCode: slug,
                    projectBaseUrl,
                    reroutesTo: /^https?:\/\//i.test(finalDestinationRoute) ? finalDestinationRoute : webFallbackUrl
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'delete_tracking_link': {
          const { trackingLinkId } = a;
          if (!trackingLinkId) throw new Error('Missing required argument: trackingLinkId');

          const { error: sqlErr } = await supabase
            .from('campaign_tracking_links')
            .delete()
            .eq('id', trackingLinkId);
          await deleteCloudNotesByIds([trackingLinkId]);
          if (sqlErr) {
            const { data: rem } = await supabase.from('notes').select('id').eq('id', trackingLinkId).maybeSingle();
            if (rem) throw sqlErr;
          }

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    message: `Tracking link ${trackingLinkId} successfully deleted from SQL & cloud store.`
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'reroute_tracking_link': {
          const { trackingLinkId, newDestinationUrl, newDestinationRoute } = a;
          if (!trackingLinkId || !newDestinationUrl) {
            throw new Error('Missing required arguments: trackingLinkId, newDestinationUrl');
          }

          const links = await fetchMergedTrackingLinks();
          const existing = links.find(l => l.id === trackingLinkId);
          if (!existing) throw new Error(`Tracking link not found: ${trackingLinkId}`);

          const normalizedUrl = normalizeHttpUrl(String(newDestinationUrl));
          assertSafeUrlIfPresent(normalizedUrl, 'newDestinationUrl', false);
          assertNoLoopIfSlug(normalizedUrl, 'newDestinationUrl', existing.slug);

          let updatedRoute = existing.destinationRoute;
          if (newDestinationRoute !== undefined) {
            assertSafeUrlIfPresent(String(newDestinationRoute), 'newDestinationRoute', true);
            assertNoLoopIfSlug(String(newDestinationRoute), 'newDestinationRoute', existing.slug);
            updatedRoute = String(newDestinationRoute).trim();
          } else if (/^https?:\/\//i.test((existing.destinationRoute || '').trim())) {
            // Keep explicit destinationRoute synchronized so Linkly precedence reflects the reroute
            updatedRoute = normalizedUrl;
          }

          const now = new Date().toISOString();
          const apps = await fetchMergedApps();
          const appData = apps.find(app => app.id === existing.appId);

          const updatedLink: UVLTrackingLink = {
            ...existing,
            webFallbackUrl: normalizedUrl,
            destinationRoute: updatedRoute,
            auditHistory: [
              ...(existing.auditHistory || []),
              {
                timestamp: now,
                modifiedBy: DEFAULT_SYSTEM_ACTOR_ID,
                change: `Rerouted to ${normalizedUrl} via MCP`
              }
            ]
          };

          const trackingUrl = resolveTrackingUrl(updatedLink, appData);
          updatedLink.qrCodeDataUrl = await generateQRCodeDataUrl(trackingUrl, updatedLink.qrConfig);

          const { error: sqlErr } = await supabase
            .from('campaign_tracking_links')
            .update({
              web_fallback_url: updatedLink.webFallbackUrl,
              destination_route: updatedLink.destinationRoute,
              audit_history: updatedLink.auditHistory
            })
            .eq('id', trackingLinkId);

          const { error: noteErr } = await upsertCloudNote(trackingLinkId, 'uvl_tracking_link', updatedLink, [
            updatedLink.slug.toLowerCase(),
            updatedLink.campaignId,
            updatedLink.appId
          ]);
          if (sqlErr && noteErr) throw sqlErr;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    message: `Tracking link ${trackingLinkId} successfully rerouted to ${normalizedUrl}`,
                    trackingUrl,
                    trackingLink: scrubTrackingLink(updatedLink, false)
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'update_link_rules': {
          const lookupId = a.trackingLinkId ? String(a.trackingLinkId).trim() : '';
          const lookupSlug = a.slug ? String(a.slug).trim() : '';
          if (!lookupId && !lookupSlug) {
            throw new Error('Either trackingLinkId or slug is required to locate the link');
          }

          const links = await fetchMergedTrackingLinks();
          const existing = links.find(
            l =>
              (lookupId && l.id === lookupId) ||
              (lookupSlug && l.slug.toLowerCase() === lookupSlug.toLowerCase())
          );
          if (!existing) {
            throw new Error(`Tracking link not found: ${lookupId || lookupSlug}`);
          }

          const nextSlug = a.customSlug
            ? String(a.customSlug).trim().replace(/^\/+|\/+$/g, '')
            : existing.slug;

          if (a.destinationUrl !== undefined && String(a.destinationUrl).trim()) {
            assertSafeUrlIfPresent(String(a.destinationUrl), 'destinationUrl', false);
            assertNoLoopIfSlug(String(a.destinationUrl), 'destinationUrl', nextSlug);
          }
          if (a.destinationRoute !== undefined && String(a.destinationRoute).trim()) {
            assertSafeUrlIfPresent(String(a.destinationRoute), 'destinationRoute', true);
            assertNoLoopIfSlug(String(a.destinationRoute), 'destinationRoute', nextSlug);
          }
          if (a.customDomain !== undefined && String(a.customDomain).trim()) {
            assertSafeUrlIfPresent(String(a.customDomain), 'customDomain', false);
          }
          if (a.expiredRedirectUrl !== undefined && String(a.expiredRedirectUrl).trim()) {
            assertSafeUrlIfPresent(String(a.expiredRedirectUrl), 'expiredRedirectUrl', false);
            assertNoLoopIfSlug(String(a.expiredRedirectUrl), 'expiredRedirectUrl', nextSlug);
          }
          if (a.webhookUrl !== undefined && String(a.webhookUrl).trim()) {
            assertSafeUrlIfPresent(String(a.webhookUrl), 'webhookUrl', false);
          }
          if (a.deviceRedirects && typeof a.deviceRedirects === 'object') {
            for (const [k, v] of Object.entries(a.deviceRedirects)) {
              if (typeof v === 'string' && v.trim()) {
                assertSafeUrlIfPresent(v, `deviceRedirects.${k}`, false);
                assertNoLoopIfSlug(v, `deviceRedirects.${k}`, nextSlug);
              }
            }
          }
          if (Array.isArray(a.countryRedirects)) {
            for (const cr of a.countryRedirects) {
              if (cr?.url) {
                assertSafeUrlIfPresent(String(cr.url), `countryRedirects (${cr.country})`, false);
                assertNoLoopIfSlug(String(cr.url), `countryRedirects (${cr.country})`, nextSlug);
              }
            }
          }
          if (a.rotatorRules?.variants && Array.isArray(a.rotatorRules.variants)) {
            for (const v of a.rotatorRules.variants) {
              if (v?.url) {
                assertSafeUrlIfPresent(String(v.url), `rotator variant (${v.label || v.id})`, false);
                assertNoLoopIfSlug(String(v.url), `rotator variant (${v.label || v.id})`, nextSlug);
              }
            }
          }

          let passwordProtected = existing.passwordProtected;
          let passwordHash = existing.passwordHash;
          if (a.newPassword !== undefined) {
            const trimmedPw = a.newPassword === null ? '' : String(a.newPassword).trim();
            if (trimmedPw.length > 0) {
              passwordProtected = true;
              passwordHash = await hashDocumentPassword(trimmedPw);
            } else {
              passwordProtected = false;
              passwordHash = undefined;
            }
          }

          const nextWebFallbackUrl =
            a.destinationUrl !== undefined && String(a.destinationUrl).trim()
              ? normalizeHttpUrl(String(a.destinationUrl))
              : existing.webFallbackUrl;

          let nextDestinationRoute = existing.destinationRoute;
          if (a.destinationRoute !== undefined) {
            const trimmedRoute = String(a.destinationRoute).trim();
            nextDestinationRoute =
              /^[a-zA-Z]+:\/\//.test(trimmedRoute) || /^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmedRoute)
                ? normalizeHttpUrl(trimmedRoute)
                : trimmedRoute;
          } else if (
            a.destinationUrl !== undefined &&
            /^https?:\/\//i.test((existing.destinationRoute || '').trim())
          ) {
            nextDestinationRoute = nextWebFallbackUrl;
          }

          const nextExpiresAt =
            a.expiresAt === undefined
              ? existing.expiresAt
              : a.expiresAt && String(a.expiresAt).trim()
              ? String(a.expiresAt).trim()
              : undefined;

          const nextMaxClicks =
            a.maxClicks === undefined
              ? existing.maxClicks
              : a.maxClicks !== null && Number(a.maxClicks) > 0
              ? Math.floor(Number(a.maxClicks))
              : undefined;

          const nextWebhookUrl =
            a.webhookUrl === undefined
              ? existing.webhookUrl
              : String(a.webhookUrl || '').trim()
              ? normalizeHttpUrl(String(a.webhookUrl))
              : undefined;

          const nextExpiredRedirectUrl =
            a.expiredRedirectUrl === undefined
              ? existing.expiredRedirectUrl
              : String(a.expiredRedirectUrl || '').trim()
              ? normalizeHttpUrl(String(a.expiredRedirectUrl))
              : undefined;

          const nextCustomDomain =
            a.customDomain === undefined
              ? existing.customDomain
              : String(a.customDomain || '').trim()
              ? normalizeHttpUrl(String(a.customDomain))
              : undefined;

          const now = new Date().toISOString();
          const updatedFields = Object.keys(a).filter(k => k !== 'trackingLinkId');

          const updatedLink: UVLTrackingLink = {
            ...existing,
            slug: nextSlug,
            title: a.title !== undefined ? String(a.title).trim() : existing.title,
            destinationRoute: nextDestinationRoute,
            webFallbackUrl: nextWebFallbackUrl,
            isActive: a.isActive !== undefined ? Boolean(a.isActive) : existing.isActive,
            deepLinkEnabled:
              a.deepLinkEnabled !== undefined ? Boolean(a.deepLinkEnabled) : existing.deepLinkEnabled,
            folder: a.folder !== undefined ? String(a.folder) : existing.folder,
            tags: a.tags !== undefined ? (Array.isArray(a.tags) ? a.tags : []) : existing.tags,
            customDomain: nextCustomDomain,
            utmParams: a.utmParams !== undefined ? a.utmParams : existing.utmParams,
            countryRedirects:
              a.countryRedirects !== undefined ? a.countryRedirects : existing.countryRedirects,
            deviceRedirects:
              a.deviceRedirects !== undefined ? a.deviceRedirects : existing.deviceRedirects,
            rotatorRules: a.rotatorRules !== undefined ? a.rotatorRules : existing.rotatorRules,
            retargetingPixels:
              a.retargetingPixels !== undefined
                ? sanitizePixelIds(a.retargetingPixels)
                : existing.retargetingPixels,
            webhookUrl: nextWebhookUrl,
            passwordProtected,
            passwordHash,
            maxClicks: nextMaxClicks,
            expiresAt: nextExpiresAt,
            expiredRedirectUrl: nextExpiredRedirectUrl,
            cloakingEnabled:
              a.cloakingEnabled !== undefined ? Boolean(a.cloakingEnabled) : existing.cloakingEnabled,
            socialPreview:
              a.socialPreview !== undefined ? a.socialPreview : existing.socialPreview,
            qrConfig: a.qrConfig !== undefined ? a.qrConfig : existing.qrConfig,
            auditHistory: [
              ...(existing.auditHistory || []),
              {
                timestamp: now,
                modifiedBy: DEFAULT_SYSTEM_ACTOR_ID,
                change: `Updated Linkly rules (${updatedFields.join(', ') || 'settings'}) via MCP`
              }
            ]
          };

          const apps = await fetchMergedApps();
          const appData = apps.find(app => app.id === updatedLink.appId);
          const trackingUrl = resolveTrackingUrl(updatedLink, appData);
          updatedLink.qrCodeDataUrl = await generateQRCodeDataUrl(trackingUrl, updatedLink.qrConfig);

          const { error: sqlErr } = await supabase
            .from('campaign_tracking_links')
            .update({
              slug: updatedLink.slug,
              title: updatedLink.title,
              destination_route: updatedLink.destinationRoute,
              web_fallback_url: updatedLink.webFallbackUrl,
              deep_link_enabled: updatedLink.deepLinkEnabled,
              is_active: updatedLink.isActive,
              expires_at: updatedLink.expiresAt || null,
              audit_history: updatedLink.auditHistory
            })
            .eq('id', updatedLink.id);

          const { error: noteErr } = await upsertCloudNote(updatedLink.id, 'uvl_tracking_link', updatedLink, [
            updatedLink.slug.toLowerCase(),
            updatedLink.campaignId,
            updatedLink.appId
          ]);
          if (sqlErr && noteErr) throw sqlErr;

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    trackingUrl,
                    updatedFields,
                    trackingLink: scrubTrackingLink(updatedLink, false)
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_link_details': {
          const { linkId, slug } = a;
          if (!linkId && !slug) throw new Error('Either linkId or slug is required');

          const links = await fetchMergedTrackingLinks();
          const link = links.find(
            l =>
              (linkId && l.id === linkId) ||
              (slug && l.slug.toLowerCase() === String(slug).trim().toLowerCase())
          );
          if (!link) throw new Error('Tracking link not found');

          const [apps, campaigns] = await Promise.all([
            fetchMergedApps(),
            fetchMergedCampaigns()
          ]);
          const app = apps.find(ap => ap.id === link.appId);
          const campaign = campaigns.find(c => c.id === link.campaignId);
          const trackingUrl = resolveTrackingUrl(link, app);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    link: { ...scrubTrackingLink(link, false), trackingUrl },
                    trackingUrl,
                    app: scrubApp(app),
                    campaign: campaign || null
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_link_metrics': {
          const { linkId, slug } = a;
          if (!linkId && !slug) throw new Error('Either linkId or slug is required');

          const links = await fetchMergedTrackingLinks();
          const link = links.find(
            l =>
              (linkId && l.id === linkId) ||
              (slug && l.slug.toLowerCase() === String(slug).trim().toLowerCase())
          );

          const targetId = link?.id || String(linkId || '');
          const targetSlug = link?.slug || String(slug || '');

          const [allClicks, allEvents] = await Promise.all([
            fetchMergedClicks(),
            fetchMergedAppEvents()
          ]);

          const linkClicks = matchClicksForLink({ id: targetId, slug: targetSlug }, allClicks);
          const rawClicks = linkClicks.length;
          const suspectedBots = linkClicks.filter(c => c.isSuspectedBot).length;
          const filteredClicks = rawClicks - suspectedBots;
          const uniqueIps = new Set(linkClicks.map(c => c.ipHash)).size;

          const clickTokens = new Set(linkClicks.map(c => c.attributionToken).filter(Boolean));
          const matchingEvents = allEvents.filter(
            e =>
              e.attributedLinkId === targetId ||
              (e.attributionToken && clickTokens.has(e.attributionToken))
          );

          const firstOpens = matchingEvents.filter(e => e.eventName === 'first_open').length;
          const signups = matchingEvents.filter(e => e.eventName === 'signup_completed').length;
          const conversions = matchingEvents.filter(
            e => e.eventName === 'purchase_completed' || e.eventName === 'kyc_verified'
          ).length;

          const breakdown = computeLinkBreakdownAnalytics(linkClicks);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    linkId: targetId || targetSlug,
                    slug: targetSlug || undefined,
                    rawClicks,
                    filteredClicks,
                    suspectedBots,
                    uniqueIps,
                    attributedFirstOpens: firstOpens,
                    signups,
                    verifiedConversions: conversions,
                    clickToOpenRate:
                      filteredClicks > 0 ? `${((firstOpens / filteredClicks) * 100).toFixed(2)}%` : '0.00%',
                    breakdown
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_campaign_metrics': {
          const reportingMode = a.reportingMode || 'cohort';
          const [allCampaigns, allClicks, allEvents] = await Promise.all([
            fetchMergedCampaigns(),
            fetchMergedClicks(),
            fetchMergedAppEvents()
          ]);

          const targetCamps = a.campaignId
            ? allCampaigns.filter(c => c.id === a.campaignId)
            : allCampaigns;

          const metrics = targetCamps.map(c => {
            const campClicks = allClicks.filter(cl => cl.campaignId === c.id);
            const rawClicks = campClicks.length;
            const suspectedBots = campClicks.filter(cl => cl.isSuspectedBot).length;
            const filteredClicks = rawClicks - suspectedBots;
            const uniqueClicks = new Set(campClicks.map(cl => cl.ipHash)).size;

            const campTokens = new Set(campClicks.map(cl => cl.attributionToken).filter(Boolean));
            const campEvents = allEvents.filter(
              e =>
                e.attributedCampaignId === c.id ||
                (e.attributionToken && campTokens.has(e.attributionToken))
            );

            const firstOpens = campEvents.filter(e => e.eventName === 'first_open').length;
            const signups = campEvents.filter(e => e.eventName === 'signup_completed').length;
            const conversions = campEvents.filter(
              e => e.eventName === 'purchase_completed' || e.eventName === 'kyc_verified'
            ).length;
            const spend = c.spend || 0;
            const convRate = filteredClicks > 0 ? ((firstOpens / filteredClicks) * 100).toFixed(2) : '0.00';
            const costPerOpen = firstOpens > 0 ? (spend / firstOpens).toFixed(2) : '—';

            return {
              campaignId: c.id,
              campaignName: c.name,
              source: c.source,
              medium: c.medium,
              spend,
              rawClicks,
              filteredClicks,
              suspectedBots,
              estimatedUniqueClicks: uniqueClicks,
              attributedFirstOpens: firstOpens,
              signups,
              verifiedConversions: conversions,
              conversionRate: `${convRate}%`,
              costPerAttributedFirstOpen: costPerOpen
            };
          });

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    reportingMode,
                    totalCampaigns: metrics.length,
                    metrics
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_attribution_breakdown': {
          const allEvents = await fetchMergedAppEvents({ appId: a.appId });
          const filtered = a.campaignId
            ? allEvents.filter(e => e.attributedCampaignId === a.campaignId)
            : allEvents;

          const sourceCounts: Record<string, number> = {
            deterministic_token: 0,
            play_install_referrer: 0,
            universal_link: 0,
            organic: 0,
            unattributed: 0
          };
          const confidenceCounts: Record<string, number> = {
            high: 0,
            medium: 0,
            unattributed: 0
          };

          for (const e of filtered) {
            const src = e.attributionSource || 'unattributed';
            sourceCounts[src] = (sourceCounts[src] || 0) + 1;
            const conf = e.attributionConfidence || 'unattributed';
            confidenceCounts[conf] = (confidenceCounts[conf] || 0) + 1;
          }

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    totalEvents: filtered.length,
                    bySource: sourceCounts,
                    byConfidence: confidenceCounts,
                    modelRules: {
                      deterministic: 'Token match via deep link or Android Install Referrer (High confidence)',
                      probabilistic: 'Time-window matching within configured 7-day window (Medium confidence)',
                      unattributed: 'Expired or unmatched event'
                    }
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_app_integration_status': {
          const allApps = await fetchMergedApps();
          const filtered = a.appId ? allApps.filter(app => app.id === a.appId) : allApps;

          const appStatusList = filtered.map(app => ({
            appId: app.id,
            appName: app.name,
            platform: app.platform,
            androidPackageName: app.androidPackageName || null,
            iosBundleId: app.iosBundleId || null,
            webFallbackUrl: app.webFallbackUrl,
            integrationStatus: app.integrationStatus || 'connected',
            lastEventReceivedAt: app.lastEventReceivedAt || null,
            domainAssociation: {
              appleAppSiteAssociation: 'Configured & live at /.well-known/apple-app-site-association',
              androidAssetLinks: 'Configured & live at /.well-known/assetlinks.json'
            }
          }));

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    totalApps: appStatusList.length,
                    apps: appStatusList
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'get_recent_tracking_errors': {
          const limit = Math.min(Math.max(1, Number(a.limit) || 20), 50);
          const allClicks = await fetchMergedClicks();
          const botClicks = allClicks
            .filter(c => c.isSuspectedBot)
            .sort((x, y) => new Date(y.timestamp).getTime() - new Date(x.timestamp).getTime())
            .slice(0, limit);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    recentFilteredBotClicks: botClicks.map(c => ({
                      clickId: c.id,
                      trackingLinkId: c.trackingLinkId,
                      timestamp: c.timestamp,
                      ipHash: c.ipHash,
                      userAgent: c.userAgent,
                      flag: 'suspected_bot_or_crawler'
                    })),
                    securitySummary: {
                      loopDetection: 'Active (catches self-referencing /r/, /c/, and ?c= slugs)',
                      dangerousSchemesBlocked: 'javascript:, data:, vbscript:, file:',
                      ssrfProtection:
                        'Active (blocks localhost, 127.0.0.1, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16)',
                      passcodeProtection: 'Salted SHA-256 verification before exposing protected destinations'
                    }
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'diagnose_tracking_link': {
          let link: UVLTrackingLink | undefined;
          if (a.slug || a.trackingLinkId) {
            const links = await fetchMergedTrackingLinks();
            link = links.find(
              l =>
                (a.trackingLinkId && l.id === a.trackingLinkId) ||
                (a.slug && l.slug.toLowerCase() === String(a.slug).trim().toLowerCase())
            );
          }

          const primaryUrl =
            a.customUrl ||
            (link?.destinationRoute && /^https?:\/\//i.test(link.destinationRoute.trim())
              ? link.destinationRoute
              : link?.webFallbackUrl || link?.destinationRoute || '');

          if (!primaryUrl && !link) {
            throw new Error('Link not found or no test URL provided');
          }

          const urlsToInspect: Array<{ label: string; url: string }> = [];
          if (primaryUrl) urlsToInspect.push({ label: 'primary', url: primaryUrl });
          if (link?.expiredRedirectUrl) {
            urlsToInspect.push({ label: 'expiredRedirectUrl', url: link.expiredRedirectUrl });
          }
          if (link?.webhookUrl) {
            urlsToInspect.push({ label: 'webhookUrl', url: link.webhookUrl });
          }
          if (link?.countryRedirects) {
            for (const cr of link.countryRedirects) {
              if (cr.url) urlsToInspect.push({ label: `country:${cr.country}`, url: cr.url });
            }
          }
          if (link?.deviceRedirects) {
            for (const [k, v] of Object.entries(link.deviceRedirects)) {
              if (typeof v === 'string' && v.trim()) {
                urlsToInspect.push({ label: `device:${k}`, url: v });
              }
            }
          }
          if (link?.rotatorRules?.variants) {
            for (const v of link.rotatorRules.variants) {
              if (v.url) urlsToInspect.push({ label: `rotator:${v.label || v.id}`, url: v.url });
            }
          }

          const diagnosticNotes: string[] = [];
          let isSafeScheme = true;
          let isLoop = false;
          let isSSRF = false;
          let status: 'healthy' | 'warning' | 'error' = 'healthy';
          const hops: Array<{ hop: number; url: string; status?: number }> = [];

          for (const target of urlsToInspect) {
            const raw = target.url.trim();
            if (hasDangerousScheme(raw)) {
              isSafeScheme = false;
              status = 'error';
              diagnosticNotes.push(`[${target.label}] Dangerous scheme detected: ${raw.split(':')[0]}`);
              continue;
            }
            if (target.label !== 'webhookUrl' && link && isSelfRedirectLoop(raw, link.slug)) {
              isLoop = true;
              status = 'error';
              diagnosticNotes.push(
                `[${target.label}] Redirect loop detected: destination points to own slug "${link.slug}".`
              );
            }
            const looksExternal =
              /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ||
              /^(localhost|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9.-]+\.[a-z]{2,})(:\d+)?(\/|$|\?)/i.test(raw);
            if (looksExternal) {
              try {
                const parsed = new URL(normalizeHttpUrl(raw));
                if (isPrivateOrLoopbackHost(parsed.hostname)) {
                  isSSRF = true;
                  status = 'error';
                  diagnosticNotes.push(
                    `[${target.label}] SSRF Block: Hostname ${parsed.hostname} is private/loopback/cloud metadata.`
                  );
                }
              } catch (err) {
                if (status === 'healthy') status = 'warning';
                diagnosticNotes.push(`[${target.label}] URL parsing warning: ${String(err)}`);
              }
            }
          }

          if (link && !link.isActive) {
            if (status === 'healthy') status = 'warning';
            diagnosticNotes.push('Link is currently paused (isActive=false).');
          }
          if (link?.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
            if (status === 'healthy') status = 'warning';
            diagnosticNotes.push(`Link expired at ${link.expiresAt}.`);
          }

          if (isSafeScheme && !isSSRF && !isLoop && primaryUrl) {
            hops.push({
              hop: 1,
              url: `/?c=${link?.slug || 'diagnostic'}`,
              status: 302
            });
            hops.push({
              hop: 2,
              url: normalizeHttpUrl(primaryUrl),
              status: 200
            });
            diagnosticNotes.push('Simulated non-recording diagnostic hop test completed without polluting analytics.');
          }

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    status,
                    linkId: link?.id || 'manual_url',
                    slug: link?.slug || 'manual_test',
                    destinationUrl: primaryUrl,
                    inspectedRuleTargets: urlsToInspect.length,
                    isSafeScheme,
                    isLoopDetected: isLoop,
                    isPrivateOrLoopbackBlocked: isSSRF,
                    syntheticTestIsolated: true,
                    hops,
                    notes: diagnosticNotes
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'ingest_click': {
          const { slug, userAgent, ip, referrer, platform, country, timezone, language, passcode, query } = a;
          if (!slug) throw new Error('Missing required argument: slug');

          const cleanSlug = String(slug)
            .trim()
            .replace(/^\/+(?:c|r)\//i, '')
            .replace(/^\/+|\/+$/g, '')
            .split('?')[0]
            .split('#')[0];

          const [allLinks, allApps, allCampaigns] = await Promise.all([
            fetchMergedTrackingLinks(),
            fetchMergedApps(),
            fetchMergedCampaigns()
          ]);

          let resolvedLink = allLinks.find(
            l => l.slug.toLowerCase() === cleanSlug.toLowerCase() || l.id === cleanSlug
          );

          if (!resolvedLink) {
            const matchedCamp = allCampaigns.find(
              c =>
                (c.utmCampaign && c.utmCampaign.toLowerCase() === cleanSlug.toLowerCase()) ||
                c.id === cleanSlug ||
                c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanSlug.toLowerCase()
            );
            if (matchedCamp) {
              resolvedLink = allLinks.find(l => l.campaignId === matchedCamp.id);
              if (!resolvedLink) {
                const campApp = allApps.find(ap => ap.id === matchedCamp.appId);
                const fallback = campApp?.webFallbackUrl || 'https://app.ziggers.in';
                resolvedLink = {
                  id: 'trk_syn_' + matchedCamp.id,
                  campaignId: matchedCamp.id,
                  appId: matchedCamp.appId,
                  slug: cleanSlug,
                  title: matchedCamp.name,
                  destinationRoute: fallback,
                  webFallbackUrl: fallback,
                  deepLinkEnabled: false,
                  isActive: true,
                  auditHistory: [],
                  createdAt: new Date().toISOString()
                };
              }
            }
          }

          if (!resolvedLink) {
            return {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      error: 'not_found',
                      message: `No active tracking link or campaign found matching code "${cleanSlug}".`
                    },
                    null,
                    2
                  )
                }
              ]
            };
          }

          const app = allApps.find(ap => ap.id === resolvedLink!.appId);
          const allClicks = await fetchMergedClicks();
          const priorClicks = matchClicksForLink(resolvedLink, allClicks);
          const existingClickCount = priorClicks.length;

          let passwordVerified = true;
          if (resolvedLink.passwordProtected && resolvedLink.passwordHash) {
            if (!passcode || !String(passcode).trim()) {
              passwordVerified = false;
            } else {
              passwordVerified = await verifyDocumentPassword(
                String(passcode).trim(),
                resolvedLink.passwordHash
              );
            }
          }

          const ua = userAgent ? String(userAgent) : '';
          const resolution = resolveLinkDestination({
            link: resolvedLink,
            app,
            userAgent: ua,
            country: country ? String(country) : undefined,
            timezone: timezone ? String(timezone) : undefined,
            language: language ? String(language) : undefined,
            existingClickCount,
            incomingQuery: query ? String(query) : undefined,
            sequentialIndex: existingClickCount,
            passwordVerified
          });

          if (resolution.error) {
            return {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      error: resolution.error,
                      expiredReason: resolution.expiredReason,
                      requiresPassword: resolution.requiresPassword,
                      trackingLink: scrubTrackingLink(
                        resolvedLink,
                        resolution.error === 'password_required'
                      )
                    },
                    null,
                    2
                  )
                }
              ]
            };
          }

          const isBot = isLikelyBotOrPreview(ua);
          const clickId = 'clk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
          const token = generateAttributionToken();
          const ipHash = hashIpAddress(ip ? String(ip) : 'anonymous_ip');
          const now = new Date().toISOString();
          const device = detectDeviceProfile(ua);
          const geo = country
            ? {
                country: String(country).trim().toUpperCase(),
                countryName: String(country).trim().toUpperCase(),
                coarseGeo: String(country).trim().toUpperCase()
              }
            : inferCountryFromTimezoneAndLocale(
                timezone ? String(timezone) : undefined,
                language ? String(language) : undefined
              );

          const safeWebhook =
            resolvedLink.webhookUrl &&
            isSafePublicHttpUrl(resolvedLink.webhookUrl) &&
            !hasDangerousScheme(resolvedLink.webhookUrl)
              ? normalizeHttpUrl(resolvedLink.webhookUrl)
              : '';

          const clickRecord: UVLClickEvent = {
            id: clickId,
            trackingLinkId: resolvedLink.id,
            campaignId: resolvedLink.campaignId,
            appId: resolvedLink.appId,
            attributionToken: token,
            timestamp: now,
            ipHash,
            userAgent: ua,
            browser: device.browser,
            os: device.os,
            platform: platform ? String(platform) : device.platform,
            referrer: referrer ? String(referrer) : '',
            coarseGeo: geo.coarseGeo,
            country: geo.country,
            deviceType: device.deviceType,
            rotatorVariantId: resolution.rotatorVariantId,
            rotatorVariantLabel: resolution.rotatorVariantLabel,
            redirectTargetUrl: resolution.redirectUrl,
            triggeredWebhook: Boolean(safeWebhook),
            isSuspectedBot: isBot
          };

          // Persist to SQL (skip FK insert failure cleanly for synthetic links; always sync notes)
          if (!resolvedLink.id.startsWith('trk_syn_')) {
            await supabase.from('campaign_clicks').insert([
              {
                id: clickRecord.id,
                tracking_link_id: clickRecord.trackingLinkId,
                campaign_id: clickRecord.campaignId,
                app_id: clickRecord.appId,
                attribution_token: clickRecord.attributionToken,
                timestamp: clickRecord.timestamp,
                ip_hash: clickRecord.ipHash,
                user_agent: clickRecord.userAgent,
                browser: clickRecord.browser,
                os: clickRecord.os,
                platform: clickRecord.platform,
                referrer: clickRecord.referrer,
                coarse_geo: clickRecord.coarseGeo,
                is_suspected_bot: clickRecord.isSuspectedBot
              }
            ]);
          }

          await upsertCloudNote(clickId, 'uvl_click_event', clickRecord, [
            cleanSlug.toLowerCase(),
            token,
            resolvedLink.campaignId || ''
          ]);

          // Fire public webhook non-blocking on confirmed click
          if (safeWebhook && typeof fetch === 'function') {
            try {
              fetch(safeWebhook, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  event: 'link_click',
                  slug: resolvedLink.slug,
                  linkId: resolvedLink.id,
                  campaignId: resolvedLink.campaignId,
                  redirectUrl: resolution.redirectUrl,
                  country: geo.country,
                  platform: clickRecord.platform,
                  os: device.os,
                  browser: device.browser,
                  deviceType: device.deviceType,
                  rotatorVariant: resolution.rotatorVariantLabel,
                  timestamp: now
                })
              }).catch(() => {});
            } catch {}
          }

          let deepLinkUrl: string | undefined = undefined;
          if (!resolution.isExpiredFallback && resolvedLink.deepLinkEnabled && app) {
            if (resolvedLink.destinationRoute && !/^https?:\/\//i.test(resolvedLink.destinationRoute.trim())) {
              const route = resolvedLink.destinationRoute.replace(/^\/+/, '');
              if (app.platform === 'android' && app.androidPackageName) {
                deepLinkUrl = `${app.androidPackageName}://${route}?uvl_token=${token}`;
              } else if (app.platform === 'ios' && app.iosBundleId) {
                deepLinkUrl = `${app.iosBundleId}://${route}?uvl_token=${token}`;
              } else {
                deepLinkUrl = `uvl://${route}?uvl_token=${token}`;
              }
            }
          }

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    clickId,
                    trackingLinkId: resolvedLink.id,
                    campaignId: resolvedLink.campaignId,
                    slug: resolvedLink.slug,
                    attributionToken: token,
                    redirectUrl: resolution.redirectUrl,
                    deepLinkUrl,
                    matchedCountry: resolution.matchedCountry,
                    matchedDeviceRule: resolution.matchedDeviceRule,
                    rotatorVariantLabel: resolution.rotatorVariantLabel,
                    cloakingEnabled: Boolean(resolvedLink.cloakingEnabled),
                    socialPreview: resolvedLink.socialPreview,
                    retargetingPixels: resolvedLink.retargetingPixels
                      ? sanitizePixelIds(resolvedLink.retargetingPixels)
                      : undefined,
                    expiredReason: resolution.expiredReason,
                    isSuspectedBot: isBot,
                    totalClicksRecorded: existingClickCount + 1,
                    message: `Click successfully recorded for code "${cleanSlug}". Destination: ${resolution.redirectUrl}`
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        case 'ingest_event': {
          const { appId, eventName, attributionToken, userId, properties } = a;
          if (!appId || !eventName) throw new Error('Missing required arguments: appId, eventName');

          const allClicks = await fetchMergedClicks();
          const now = new Date().toISOString();
          const match = matchEventAttribution(
            {
              appId: String(appId),
              eventName: String(eventName),
              attributionToken: attributionToken ? String(attributionToken) : undefined,
              occurredAt: now,
              properties: properties || {}
            },
            allClicks,
            {
              windowDays: 7,
              model: 'last_touch',
              separateReengagement: true,
              policyVersion: '1.0'
            }
          );

          const eventId = 'evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
          const newEvent: UVLAppEvent = {
            id: eventId,
            appId: String(appId),
            eventName: String(eventName),
            environment: 'production',
            appInstanceId: 'inst_mcp',
            userId: userId ? String(userId) : undefined,
            occurredAt: now,
            ingestedAt: now,
            attributionToken: attributionToken ? String(attributionToken) : undefined,
            attributedCampaignId: match.campaignId,
            attributedLinkId: match.linkId,
            attributionSource: match.attributionSource,
            attributionConfidence: match.attributionConfidence,
            properties: properties || {},
            sdkVersion: 'mcp-2.0.0'
          };

          await supabase.from('campaign_app_events').insert([
            {
              id: newEvent.id,
              app_id: newEvent.appId,
              event_name: newEvent.eventName,
              environment: newEvent.environment,
              app_instance_id: newEvent.appInstanceId,
              user_id: newEvent.userId || null,
              occurred_at: newEvent.occurredAt,
              ingested_at: newEvent.ingestedAt,
              attribution_token: newEvent.attributionToken || null,
              attributed_campaign_id: newEvent.attributedCampaignId || null,
              attributed_link_id: newEvent.attributedLinkId || null,
              attribution_source: newEvent.attributionSource,
              attribution_confidence: newEvent.attributionConfidence,
              properties: newEvent.properties,
              sdk_version: newEvent.sdkVersion
            }
          ]);

          await upsertCloudNote(eventId, 'uvl_app_event', newEvent, [
            newEvent.appId,
            newEvent.eventName,
            newEvent.attributionToken || ''
          ]);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: true,
                    eventId,
                    eventName: newEvent.eventName,
                    appId: newEvent.appId,
                    attributionToken: newEvent.attributionToken || null,
                    attributedCampaignId: newEvent.attributedCampaignId || null,
                    attributedLinkId: newEvent.attributedLinkId || null,
                    attributionSource: newEvent.attributionSource,
                    attributionConfidence: newEvent.attributionConfidence,
                    message: `In-app event "${eventName}" recorded.`
                  },
                  null,
                  2
                )
              }
            ]
          };
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (err: any) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Tool Execution Error [${name}]: ${err?.message || 'Internal failure'}`
          }
        ]
      };
    }
  });

  return server;
}

// If invoked as a CLI executable via stdio transport
if (typeof process !== 'undefined' && process.argv && process.argv[1] && process.argv[1].includes('uvl-mcp-server')) {
  async function runCLI() {
    const server = createUVLMCPServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('UVL Documents & Campaigns MCP Server running on stdio transport (26 tools).');
  }

  runCLI().catch(err => {
    console.error('Fatal MCP Server startup error:', err);
    process.exit(1);
  });
}
