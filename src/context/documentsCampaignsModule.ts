import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import {
  UVLDocument,
  UVLDocumentVersion,
  UVLShareLink,
  UVLDocumentSession,
  UVLDocumentPageEvent,
  DocumentAnalyticsSummary,
  UVLCampaignApp,
  UVLCampaign,
  UVLTrackingLink,
  UVLClickEvent,
  UVLAppEvent,
  UVLAttributionPolicy,
  CampaignMetricsRow,
  UVLAuditLog,
  LinkRetargetingPixels,
  LinkSocialPreview
} from '../types';
import { inspectAndProcessPDF } from '../lib/pdfHelper';
import {
  uploadDocumentStorage,
  hashDocumentPassword,
  verifyDocumentPassword,
  generateSecureShareToken
} from '../lib/documentStorage';
import {
  isLikelyBotOrPreview,
  generateAttributionToken,
  hashIpAddress,
  matchEventAttribution,
  computeCampaignMetrics
} from '../lib/campaignAttribution';
import { generateQRCodeDataUrl } from '../lib/qrCodeHelper';
import {
  BulkLinkCsvRow,
  detectDeviceProfile,
  hasDangerousScheme,
  inferCountryFromTimezoneAndLocale,
  isSafePublicHttpUrl,
  normalizeHttpUrl,
  resolveLinkDestination,
  sanitizePixelIds
} from '../lib/linklyEngine';
import { sound } from '../utils/sound';
import { ensureCleanDaasWorkspaceEpoch } from '../lib/workspaceReset';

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

const DOCS_STORAGE_KEY = 'UVL_DOCUMENTS_STATE_V1';
const CAMPAIGNS_STORAGE_KEY = 'UVL_CAMPAIGNS_STATE_V1';

export function useDocumentsAndCampaigns(currentUserId: string, isVijayrajkumar: boolean) {
  ensureCleanDaasWorkspaceEpoch();

  // ----------------------------------------------------
  // DOCUMENTS MODULE STATE
  // ----------------------------------------------------
  const [documents, setDocuments] = useState<UVLDocument[]>(() => {
    try {
      const saved = localStorage.getItem(DOCS_STORAGE_KEY + '_DOCS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [documentVersions, setDocumentVersions] = useState<UVLDocumentVersion[]>(() => {
    try {
      const saved = localStorage.getItem(DOCS_STORAGE_KEY + '_VERSIONS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [shareLinks, setShareLinks] = useState<UVLShareLink[]>(() => {
    try {
      const saved = localStorage.getItem(DOCS_STORAGE_KEY + '_LINKS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [documentSessions, setDocumentSessions] = useState<UVLDocumentSession[]>(() => {
    try {
      const saved = localStorage.getItem(DOCS_STORAGE_KEY + '_SESSIONS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [documentPageEvents, setDocumentPageEvents] = useState<UVLDocumentPageEvent[]>(() => {
    try {
      const saved = localStorage.getItem(DOCS_STORAGE_KEY + '_PAGE_EVENTS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);

  // ----------------------------------------------------
  // CAMPAIGNS MODULE STATE
  // ----------------------------------------------------
  const [campaignApps, setCampaignApps] = useState<UVLCampaignApp[]>(() => {
    try {
      const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_APPS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [campaigns, setCampaigns] = useState<UVLCampaign[]>(() => {
    try {
      const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_CAMPAIGNS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [trackingLinks, setTrackingLinks] = useState<UVLTrackingLink[]>(() => {
    try {
      const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_LINKS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [clickEvents, setClickEvents] = useState<UVLClickEvent[]>(() => {
    try {
      const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_CLICKS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [appEvents, setAppEvents] = useState<UVLAppEvent[]>(() => {
    try {
      const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_EVENTS');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [attributionPolicy, setAttributionPolicy] = useState<UVLAttributionPolicy>(() => {
    try {
      const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_POLICY');
      return saved
        ? JSON.parse(saved)
        : {
            windowDays: 7,
            model: 'last_touch',
            separateReengagement: true,
            policyVersion: '1.0'
          };
    } catch {
      return {
        windowDays: 7,
        model: 'last_touch',
        separateReengagement: true,
        policyVersion: '1.0'
      };
    }
  });

  const [auditLogs, setAuditLogs] = useState<UVLAuditLog[]>(() => {
    try {
      const saved = localStorage.getItem('UVL_AUDIT_LOGS_V1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const clickEventsRef = useRef<UVLClickEvent[]>(clickEvents);
  useEffect(() => {
    clickEventsRef.current = clickEvents;
  }, [clickEvents]);

  // ----------------------------------------------------
  // LOCAL CACHE PERSISTENCE
  // ----------------------------------------------------
  useEffect(() => {
    try {
      localStorage.setItem(DOCS_STORAGE_KEY + '_DOCS', JSON.stringify(documents));
      localStorage.setItem(DOCS_STORAGE_KEY + '_VERSIONS', JSON.stringify(documentVersions));
      localStorage.setItem(DOCS_STORAGE_KEY + '_LINKS', JSON.stringify(shareLinks));
      localStorage.setItem(DOCS_STORAGE_KEY + '_SESSIONS', JSON.stringify(documentSessions));
      localStorage.setItem(DOCS_STORAGE_KEY + '_PAGE_EVENTS', JSON.stringify(documentPageEvents));
    } catch {}
  }, [documents, documentVersions, shareLinks, documentSessions, documentPageEvents]);

  useEffect(() => {
    try {
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY + '_APPS', JSON.stringify(campaignApps));
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY + '_CAMPAIGNS', JSON.stringify(campaigns));
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY + '_LINKS', JSON.stringify(trackingLinks));
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY + '_CLICKS', JSON.stringify(clickEvents));
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY + '_EVENTS', JSON.stringify(appEvents));
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY + '_POLICY', JSON.stringify(attributionPolicy));
      localStorage.setItem('UVL_AUDIT_LOGS_V1', JSON.stringify(auditLogs));
    } catch {}
  }, [campaignApps, campaigns, trackingLinks, clickEvents, appEvents, attributionPolicy, auditLogs]);

  // ----------------------------------------------------
  // INITIAL SUPABASE SYNC
  // ----------------------------------------------------
  useEffect(() => {
    let mounted = true;
    async function fetchFromSupabase() {
      try {
        // Sync Documents
        const { data: dbDocs } = await supabase.from('documents').select('*');
        if (mounted && dbDocs && dbDocs.length > 0) {
          setDocuments(
            dbDocs.map(d => ({
              id: d.id,
              workspaceId: d.workspace_id,
              name: d.name,
              description: d.description || '',
              folder: d.folder || 'Default',
              status: d.status,
              currentVersionNumber: d.current_version_number,
              totalPages: d.total_pages,
              fileSize: d.file_size,
              fileType: d.file_type,
              storagePath: d.storage_path,
              thumbnailUrl: d.thumbnail_url,
              isArchived: d.is_archived,
              createdBy: d.created_by,
              createdAt: d.created_at,
              updatedAt: d.updated_at,
              tags: d.tags || []
            }))
          );
        }

        // Sync Versions
        const { data: dbVers } = await supabase.from('document_versions').select('*');
        if (mounted && dbVers && dbVers.length > 0) {
          setDocumentVersions(
            dbVers.map(v => ({
              id: v.id,
              documentId: v.document_id,
              versionNumber: v.version_number,
              storagePath: v.storage_path,
              fileName: v.file_name,
              fileSize: v.file_size,
              totalPages: v.total_pages,
              uploadedBy: v.uploaded_by,
              changelog: v.changelog,
              createdAt: v.created_at
            }))
          );
        }

        // Sync Share Links
        const { data: dbLinks } = await supabase.from('document_share_links').select('*');
        if (mounted && dbLinks && dbLinks.length > 0) {
          setShareLinks(
            dbLinks.map(l => ({
              id: l.id,
              documentId: l.document_id,
              token: l.token,
              label: l.label,
              status: l.status,
              expiresAt: l.expires_at,
              revokedAt: l.revoked_at,
              revokedBy: l.revoked_by,
              passwordProtected: l.password_protected ?? Boolean(l.password_hash),
              passwordHash: l.password_hash,
              requireEmail: l.require_email,
              requireVerifiedEmail: l.require_verified_email,
              allowlistDomains: l.allowlist_domains || [],
              allowlistEmails: l.allowlist_emails || [],
              allowDownload: l.allow_download,
              watermarkEnabled: l.watermark_enabled,
              watermarkText: l.watermark_text,
              createdBy: l.created_by,
              createdAt: l.created_at
            }))
          );
        }

        // Sync Sessions
        const { data: dbSessions } = await supabase.from('document_sessions').select('*');
        if (mounted && dbSessions && dbSessions.length > 0) {
          setDocumentSessions(
            dbSessions.map(s => ({
              id: s.id,
              documentId: s.document_id,
              versionId: s.version_id,
              shareLinkId: s.share_link_id,
              viewerType: s.viewer_type,
              viewerEmail: s.viewer_email,
              ipHash: s.ip_hash,
              userAgent: s.user_agent,
              browser: s.browser,
              os: s.os,
              deviceType: s.device_type,
              country: s.country,
              city: s.city,
              startedAt: s.started_at,
              lastActiveAt: s.last_active_at,
              endedAt: s.ended_at,
              totalDurationSeconds: s.total_duration_seconds,
              activeDurationSeconds: s.active_duration_seconds,
              pagesViewed: s.pages_viewed || [],
              completionPercent: s.completion_percent,
              downloadRequested: s.download_requested,
              isSuspectedBot: s.is_suspected_bot
            }))
          );
        }

        // Sync Page Events
        const { data: dbPageEvents } = await supabase.from('document_page_events').select('*');
        if (mounted && dbPageEvents && dbPageEvents.length > 0) {
          setDocumentPageEvents(
            dbPageEvents.map(pe => ({
              id: pe.id,
              sessionId: pe.session_id,
              documentId: pe.document_id,
              versionId: pe.version_id,
              pageNumber: pe.page_number,
              activeSeconds: pe.active_seconds,
              createdAt: pe.created_at,
              updatedAt: pe.updated_at
            }))
          );
        }

        // Sync Campaign Apps
        const { data: dbApps } = await supabase.from('campaign_apps').select('*');
        if (mounted && dbApps && dbApps.length > 0) {
          setCampaignApps(
            dbApps.map(a => ({
              id: a.id,
              workspaceId: a.workspace_id,
              name: a.name,
              platform: a.platform,
              androidPackageName: a.android_package_name,
              iosBundleId: a.ios_bundle_id,
              playStoreUrl: a.play_store_url,
              appStoreUrl: a.app_store_url,
              webFallbackUrl: a.web_fallback_url,
              approvedDeepLinkRoutes: a.approved_deep_link_routes || [],
              approvedDomains: a.approved_domains || [],
              environment: a.environment,
              publishableClientKey: a.publishable_client_key,
              serverSecretKey: a.server_secret_key,
              integrationStatus: a.integration_status,
              lastEventReceivedAt: a.last_event_received_at,
              createdAt: a.created_at,
              updatedAt: a.updated_at
            }))
          );
        }

        // Sync Campaigns
        const { data: dbCamps } = await supabase.from('campaigns').select('*');
        if (mounted && dbCamps && dbCamps.length > 0) {
          setCampaigns(
            dbCamps.map(c => ({
              id: c.id,
              workspaceId: c.workspace_id,
              appId: c.app_id,
              name: c.name,
              source: c.source,
              medium: c.medium,
              status: c.status,
              spend: Number(c.spend || 0),
              currency: c.currency || 'INR',
              reportingPeriod: c.reporting_period || 'all',
              startDate: c.start_date,
              endDate: c.end_date,
              utmCampaign: c.utm_campaign,
              utmContent: c.utm_content,
              utmTerm: c.utm_term,
              creativeLabel: c.creative_label,
              placementLabel: c.placement_label,
              influencerLabel: c.influencer_label,
              createdAt: c.created_at,
              updatedAt: c.updated_at
            }))
          );
        }

        // Sync Tracking Links
        const { data: dbTrackLinks } = await supabase.from('campaign_tracking_links').select('*');
        if (mounted && dbTrackLinks && dbTrackLinks.length > 0) {
          setTrackingLinks(
            dbTrackLinks.map(tl => ({
              id: tl.id,
              campaignId: tl.campaign_id,
              appId: tl.app_id,
              slug: tl.slug,
              title: tl.title,
              destinationRoute: tl.destination_route,
              webFallbackUrl: tl.web_fallback_url,
              deepLinkEnabled: tl.deep_link_enabled,
              isActive: tl.is_active,
              expiresAt: tl.expires_at,
              qrCodeDataUrl: tl.qr_code_data_url,
              auditHistory: tl.audit_history || [],
              createdAt: tl.created_at
            }))
          );
        }

        // Sync Clicks
        const { data: dbClicks } = await supabase.from('campaign_clicks').select('*');
        if (mounted && dbClicks && dbClicks.length > 0) {
          setClickEvents(dbClicks.map(ck => normalizeClickRecord(ck)));
        }

        // Sync App Events
        const { data: dbAppEvents } = await supabase.from('campaign_app_events').select('*');
        if (mounted && dbAppEvents && dbAppEvents.length > 0) {
          setAppEvents(
            dbAppEvents.map(ae => ({
              id: ae.id,
              appId: ae.app_id,
              eventName: ae.event_name,
              environment: ae.environment,
              appInstanceId: ae.app_instance_id,
              userId: ae.user_id,
              occurredAt: ae.occurred_at,
              ingestedAt: ae.ingested_at,
              attributionToken: ae.attribution_token,
              attributedCampaignId: ae.attributed_campaign_id,
              attributedLinkId: ae.attributed_link_id,
              attributionSource: ae.attribution_source,
              attributionConfidence: ae.attribution_confidence,
              properties: ae.properties || {},
              sdkVersion: ae.sdk_version || '1.0.0'
            }))
          );
        }

        // 11. Sync from Supabase Cloud Entity Store in notes table
        try {
          const { data: cloudRecords } = await supabase
            .from('notes')
            .select('*')
            .ilike('type', 'uvl_%');

          if (mounted && cloudRecords && cloudRecords.length > 0) {
            const cloudDocs: UVLDocument[] = [];
            const cloudVers: UVLDocumentVersion[] = [];
            const cloudLinks: UVLShareLink[] = [];
            const cloudSessions: UVLDocumentSession[] = [];
            const cloudPageEvents: UVLDocumentPageEvent[] = [];
            const cloudApps: UVLCampaignApp[] = [];
            const cloudCamps: UVLCampaign[] = [];
            const cloudTrackLinks: UVLTrackingLink[] = [];
            const cloudClicks: UVLClickEvent[] = [];
            const cloudAppEvents: UVLAppEvent[] = [];

            for (const r of cloudRecords) {
              try {
                const parsed = JSON.parse(r.content);
                if (r.type === 'uvl_document') cloudDocs.push(parsed);
                else if (r.type === 'uvl_document_version') cloudVers.push(parsed);
                else if (r.type === 'uvl_document_share_link') cloudLinks.push(parsed);
                else if (r.type === 'uvl_document_session') cloudSessions.push(parsed);
                else if (r.type === 'uvl_document_page_event') cloudPageEvents.push(parsed);
                else if (r.type === 'uvl_campaign_app') cloudApps.push(parsed);
                else if (r.type === 'uvl_campaign') cloudCamps.push(parsed);
                else if (r.type === 'uvl_tracking_link') cloudTrackLinks.push(parsed);
                else if (r.type === 'uvl_click_event') cloudClicks.push(normalizeClickRecord(parsed));
                else if (r.type === 'uvl_app_event') cloudAppEvents.push(parsed);
              } catch {}
            }

            if (cloudDocs.length > 0) {
              setDocuments(prev => {
                const map = new Map(prev.map(d => [d.id, d]));
                cloudDocs.forEach(d => {
                  const existing = map.get(d.id);
                  map.set(d.id, existing ? { ...existing, ...d } : d);
                });
                return Array.from(map.values());
              });
            }
            if (cloudVers.length > 0) {
              setDocumentVersions(prev => {
                const map = new Map(prev.map(v => [v.id, v]));
                cloudVers.forEach(v => map.set(v.id, v));
                return Array.from(map.values());
              });
            }
            if (cloudLinks.length > 0) {
              setShareLinks(prev => {
                const map = new Map(prev.map(l => [l.id, l]));
                cloudLinks.forEach(l => {
                  const existing = map.get(l.id);
                  map.set(l.id, existing ? { ...existing, ...l } : l);
                });
                return Array.from(map.values());
              });
            }
            if (cloudSessions.length > 0) {
              setDocumentSessions(prev => {
                const map = new Map(prev.map(s => [s.id, s]));
                cloudSessions.forEach(s => map.set(s.id, s));
                return Array.from(map.values());
              });
            }
            if (cloudPageEvents.length > 0) {
              setDocumentPageEvents(prev => {
                const map = new Map(prev.map(pe => [pe.id, pe]));
                cloudPageEvents.forEach(pe => map.set(pe.id, pe));
                return Array.from(map.values());
              });
            }
            if (cloudApps.length > 0) {
              setCampaignApps(prev => {
                const map = new Map(prev.map(a => [a.id, a]));
                cloudApps.forEach(a => {
                  const existing = map.get(a.id);
                  map.set(a.id, existing ? { ...existing, ...a } : a);
                });
                return Array.from(map.values());
              });
            }
            if (cloudCamps.length > 0) {
              setCampaigns(prev => {
                const map = new Map(prev.map(c => [c.id, c]));
                cloudCamps.forEach(c => {
                  const existing = map.get(c.id);
                  map.set(c.id, existing ? { ...existing, ...c } : c);
                });
                return Array.from(map.values());
              });
            }
            if (cloudTrackLinks.length > 0) {
              setTrackingLinks(prev => {
                const map = new Map(prev.map(tl => [tl.id, tl]));
                cloudTrackLinks.forEach(tl => {
                  const existing = map.get(tl.id);
                  map.set(tl.id, existing ? { ...existing, ...tl } : tl);
                });
                return Array.from(map.values());
              });
            }
            if (cloudClicks.length > 0) {
              setClickEvents(prev => {
                const map = new Map(prev.map(ck => [ck.id, ck]));
                cloudClicks.forEach(ck => {
                  const existing = map.get(ck.id);
                  map.set(ck.id, existing ? { ...existing, ...ck } : ck);
                });
                return Array.from(map.values());
              });
            }
            if (cloudAppEvents.length > 0) {
              setAppEvents(prev => {
                const map = new Map(prev.map(ae => [ae.id, ae]));
                cloudAppEvents.forEach(ae => map.set(ae.id, ae));
                return Array.from(map.values());
              });
            }
          }
        } catch (err) {
          console.warn('Supabase cloud store sync note:', err);
        }
      } catch (err) {
        console.warn('Initial Supabase fetch completed with fallback to local state:', err);
      }
    }

    fetchFromSupabase();
    return () => {
      mounted = false;
    };
  }, []);

  // Multi-tab real-time storage event synchronization
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (!e.newValue) return;
      try {
        if (e.key === CAMPAIGNS_STORAGE_KEY + '_CLICKS') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setClickEvents(parsed);
        } else if (e.key === CAMPAIGNS_STORAGE_KEY + '_EVENTS') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setAppEvents(parsed);
        } else if (e.key === CAMPAIGNS_STORAGE_KEY + '_LINKS') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setTrackingLinks(parsed);
        } else if (e.key === CAMPAIGNS_STORAGE_KEY + '_CAMPAIGNS') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setCampaigns(parsed);
        } else if (e.key === DOCS_STORAGE_KEY + '_SESSIONS') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setDocumentSessions(parsed);
        }
      } catch {}
    };

    const handleLocalClick = () => {
      try {
        const raw = localStorage.getItem(CAMPAIGNS_STORAGE_KEY + '_CLICKS');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setClickEvents(parsed);
        }
      } catch {}
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('uvl_click_event_ingested', handleLocalClick);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('uvl_click_event_ingested', handleLocalClick);
    };
  }, []);

  // Real-time remote and local analytics refresh
  const refreshAnalytics = useCallback(async (): Promise<void> => {
    try {
      // 1. Fetch latest clicks from dedicated table
      const { data: dbClicks } = await supabase.from('campaign_clicks').select('*');
      // 2. Fetch latest clicks & tracking links from cloud entity notes store
      const { data: cloudClickNotes } = await supabase
        .from('notes')
        .select('*')
        .eq('type', 'uvl_click_event');

      const allClicksMap = new Map<string, UVLClickEvent>();

      if (dbClicks && dbClicks.length > 0) {
        dbClicks.forEach(ck => {
          const normalized = normalizeClickRecord(ck);
          if (normalized.id) allClicksMap.set(normalized.id, normalized);
        });
      }

      if (cloudClickNotes && cloudClickNotes.length > 0) {
        cloudClickNotes.forEach(n => {
          try {
            const parsed = JSON.parse(n.content);
            if (parsed && parsed.id) {
              const normalized = normalizeClickRecord(parsed);
              const existing = allClicksMap.get(normalized.id);
              allClicksMap.set(normalized.id, existing ? { ...existing, ...normalized } : normalized);
            }
          } catch {}
        });
      }

      if (allClicksMap.size > 0) {
        setClickEvents(Array.from(allClicksMap.values()));
      }

      // Sync latest tracking links across SQL + notes store
      const [{ data: dbTrackLinks }, { data: cloudLinkNotes }] = await Promise.all([
        supabase.from('campaign_tracking_links').select('*'),
        supabase.from('notes').select('*').eq('type', 'uvl_tracking_link')
      ]);

      const linksMap = new Map<string, UVLTrackingLink>();
      if (dbTrackLinks && dbTrackLinks.length > 0) {
        dbTrackLinks.forEach(tl => {
          linksMap.set(tl.id, {
            id: tl.id,
            campaignId: tl.campaign_id,
            appId: tl.app_id,
            slug: tl.slug,
            title: tl.title,
            destinationRoute: tl.destination_route,
            webFallbackUrl: tl.web_fallback_url,
            deepLinkEnabled: tl.deep_link_enabled,
            isActive: tl.is_active,
            expiresAt: tl.expires_at,
            qrCodeDataUrl: tl.qr_code_data_url,
            auditHistory: tl.audit_history || [],
            createdAt: tl.created_at
          });
        });
      }
      if (cloudLinkNotes && cloudLinkNotes.length > 0) {
        cloudLinkNotes.forEach(n => {
          try {
            const parsed = JSON.parse(n.content);
            if (parsed && parsed.id) {
              const existing = linksMap.get(parsed.id);
              linksMap.set(parsed.id, existing ? { ...existing, ...parsed } : parsed);
            }
          } catch {}
        });
      }
      if (linksMap.size > 0) {
        setTrackingLinks(Array.from(linksMap.values()));
      }

      // Also sync app events
      const [{ data: dbEvents }, { data: cloudEventNotes }] = await Promise.all([
        supabase.from('campaign_app_events').select('*'),
        supabase.from('notes').select('*').eq('type', 'uvl_app_event')
      ]);
      const appEventsMap = new Map<string, UVLAppEvent>();
      if (dbEvents && dbEvents.length > 0) {
        dbEvents.forEach(ae => {
          appEventsMap.set(ae.id, {
            id: ae.id,
            appId: ae.app_id,
            eventName: ae.event_name,
            environment: ae.environment,
            appInstanceId: ae.app_instance_id,
            userId: ae.user_id,
            occurredAt: ae.occurred_at,
            ingestedAt: ae.ingested_at,
            attributionToken: ae.attribution_token,
            attributedCampaignId: ae.attributed_campaign_id,
            attributedLinkId: ae.attributed_link_id,
            attributionSource: ae.attribution_source,
            attributionConfidence: ae.attribution_confidence,
            properties: ae.properties || {},
            sdkVersion: ae.sdk_version || '1.0.0'
          });
        });
      }
      if (cloudEventNotes && cloudEventNotes.length > 0) {
        cloudEventNotes.forEach(n => {
          try {
            const parsed = JSON.parse(n.content);
            if (parsed && parsed.id) appEventsMap.set(parsed.id, parsed);
          } catch {}
        });
      }
      if (appEventsMap.size > 0) {
        setAppEvents(Array.from(appEventsMap.values()));
      }
    } catch (err) {
      console.warn('Analytics refresh warning:', err);
    }
  }, []);

  // Helper: Persist entity to Supabase Cloud Entity Store in notes table
  const saveCloudEntity = useCallback(
    async (id: string, type: string, data: any, tags: string[] = []) => {
      try {
        await supabase.from('notes').upsert({
          id,
          title: `${type}:${id}`,
          content: JSON.stringify(data),
          author_id: currentUserId || 'u-1',
          type,
          tags: [type, ...tags],
          is_pinned: false,
          updated_at: new Date().toISOString()
        });
      } catch (err) {
        console.warn(`Failed to persist cloud entity ${type}:${id}:`, err);
      }
    },
    [currentUserId]
  );

  // Helper: Delete entity from Supabase Cloud Entity Store
  const deleteCloudEntity = useCallback(async (id: string) => {
    try {
      await supabase.from('notes').delete().eq('id', id);
    } catch (err) {
      console.warn(`Failed to delete cloud entity ${id}:`, err);
    }
  }, []);

  // Helper: Append Audit Log
  const logAudit = useCallback(
    async (
      module: 'documents' | 'campaigns' | 'access' | 'system',
      action: string,
      entityType: string,
      entityId: string,
      metadata: Record<string, any> = {}
    ) => {
      const entry: UVLAuditLog = {
        id: 'aud_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        workspaceId: 'default',
        actorId: currentUserId,
        module,
        action,
        entityType,
        entityId,
        metadata,
        createdAt: new Date().toISOString()
      };

      setAuditLogs(prev => [entry, ...prev]);

      try {
        await supabase.from('audit_logs').insert([
          {
            id: entry.id,
            workspace_id: entry.workspaceId,
            actor_id: entry.actorId,
            module: entry.module,
            action: entry.action,
            entity_type: entry.entityType,
            entity_id: entry.entityId,
            metadata: entry.metadata,
            created_at: entry.createdAt
          }
        ]);
      } catch {}
    },
    [currentUserId]
  );

  // ----------------------------------------------------
  // DOCUMENTS MODULE ACTIONS
  // ----------------------------------------------------

  /**
   * Uploads and registers a new PDF document and its initial version (v1)
   */
  const uploadDocument = useCallback(
    async (
      file: File,
      name: string,
      description: string,
      folder: string = 'General',
      tags: string[] = [],
      options?: { ocrText?: string; sourceMode?: 'upload' | 'scanner' }
    ): Promise<UVLDocument> => {
      // 1. Process & validate PDF
      const inspection = await inspectAndProcessPDF(file);
      if (!inspection.valid) {
        throw new Error(inspection.error || 'Invalid PDF file');
      }

      const docId = 'doc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const versionId = 'ver_' + Date.now() + '_1_' + Math.random().toString(36).substring(2, 5);
      const now = new Date().toISOString();

      // 2. Upload storage
      const { storagePath } = await uploadDocumentStorage('default', docId, 1, file);

      // 3. Create document record
      const newDoc: UVLDocument = {
        id: docId,
        workspaceId: 'default',
        name: name.trim() || file.name.replace(/\.pdf$/i, ''),
        description: description.trim(),
        folder: folder.trim() || 'General',
        status: 'ready',
        currentVersionNumber: 1,
        totalPages: inspection.totalPages,
        fileSize: file.size,
        fileType: 'application/pdf',
        storagePath,
        thumbnailUrl: inspection.thumbnailDataUrl,
        ocrText: options?.ocrText?.trim() ? options.ocrText.trim() : undefined,
        sourceMode: options?.sourceMode || 'upload',
        isArchived: false,
        createdBy: currentUserId,
        createdAt: now,
        updatedAt: now,
        tags
      };

      // 4. Create version record
      const newVersion: UVLDocumentVersion = {
        id: versionId,
        documentId: docId,
        versionNumber: 1,
        storagePath,
        fileName: file.name,
        fileSize: file.size,
        totalPages: inspection.totalPages,
        uploadedBy: currentUserId,
        changelog:
          options?.sourceMode === 'scanner' ? 'Scanned & built via DocScanner Studio' : 'Initial version upload',
        createdAt: now
      };

      setDocuments(prev => [newDoc, ...prev]);
      setDocumentVersions(prev => [newVersion, ...prev]);

      // Sync Supabase (strict SQL schema columns + full Cloud Entity Store with ocrText & sourceMode)
      try {
        await supabase.from('documents').insert([
          {
            id: newDoc.id,
            workspace_id: newDoc.workspaceId,
            name: newDoc.name,
            description: newDoc.description,
            folder: newDoc.folder,
            status: newDoc.status,
            current_version_number: newDoc.currentVersionNumber,
            total_pages: newDoc.totalPages,
            file_size: newDoc.fileSize,
            file_type: newDoc.fileType,
            storage_path: newDoc.storagePath,
            thumbnail_url: newDoc.thumbnailUrl,
            is_archived: newDoc.isArchived,
            created_by: newDoc.createdBy,
            created_at: newDoc.createdAt,
            updated_at: newDoc.updatedAt,
            tags: newDoc.tags
          }
        ]);

        await supabase.from('document_versions').insert([
          {
            id: newVersion.id,
            document_id: newVersion.documentId,
            version_number: newVersion.versionNumber,
            storage_path: newVersion.storagePath,
            file_name: newVersion.fileName,
            file_size: newVersion.fileSize,
            total_pages: newVersion.totalPages,
            uploaded_by: newVersion.uploadedBy,
            changelog: newVersion.changelog,
            created_at: newVersion.createdAt
          }
        ]);

        // Dual-tier persistence to Supabase Cloud Entity Store
        await saveCloudEntity(newDoc.id, 'uvl_document', newDoc, [newDoc.folder, ...(newDoc.tags || [])]);
        await saveCloudEntity(newVersion.id, 'uvl_document_version', newVersion, [newDoc.id]);
      } catch (err) {
        console.warn('Document Supabase insert error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(newDoc.id, 'uvl_document', newDoc, [newDoc.folder, ...(newDoc.tags || [])]);
          await saveCloudEntity(newVersion.id, 'uvl_document_version', newVersion, [newDoc.id]);
        } catch {}
      }

      await logAudit('documents', 'document_created', 'document', newDoc.id, {
        name: newDoc.name,
        pages: newDoc.totalPages,
        fileSize: newDoc.fileSize,
        sourceMode: newDoc.sourceMode
      });

      sound.patchStamp();
      return newDoc;
    },
    [currentUserId, logAudit, saveCloudEntity]
  );

  /**
   * Updates editable document metadata (name, description, folder, tags, ocrText, sourceMode).
   */
  const updateDocument = useCallback(
    async (
      documentId: string,
      updates: Partial<Pick<UVLDocument, 'name' | 'description' | 'folder' | 'tags' | 'ocrText' | 'sourceMode'>>
    ): Promise<void> => {
      const targetDoc = documents.find(d => d.id === documentId);
      if (!targetDoc) return;
      const now = new Date().toISOString();
      const mergedDoc: UVLDocument = {
        ...targetDoc,
        ...updates,
        updatedAt: now
      };

      setDocuments(prev => prev.map(d => (d.id === documentId ? mergedDoc : d)));

      try {
        const dbPayload: Record<string, any> = { updated_at: now };
        if (updates.name !== undefined) dbPayload.name = updates.name;
        if (updates.description !== undefined) dbPayload.description = updates.description;
        if (updates.folder !== undefined) dbPayload.folder = updates.folder;
        if (updates.tags !== undefined) dbPayload.tags = updates.tags;

        await supabase.from('documents').update(dbPayload).eq('id', documentId);
        await saveCloudEntity(documentId, 'uvl_document', mergedDoc, [
          mergedDoc.folder,
          ...(mergedDoc.tags || [])
        ]);
      } catch (err) {
        console.warn('Document update Supabase error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(documentId, 'uvl_document', mergedDoc, [
            mergedDoc.folder,
            ...(mergedDoc.tags || [])
          ]);
        } catch {}
      }

      await logAudit('documents', 'document_updated', 'document', documentId, {
        fields: Object.keys(updates)
      });
      sound.click();
    },
    [documents, logAudit, saveCloudEntity]
  );

  /**
   * Uploads a replacement version for an existing document.
   * Existing share links continue working and preserve historical analytics.
   */
  const uploadDocumentVersion = useCallback(
    async (documentId: string, file: File, changelog: string = ''): Promise<UVLDocumentVersion> => {
      const doc = documents.find(d => d.id === documentId);
      if (!doc) throw new Error('Document not found');

      const inspection = await inspectAndProcessPDF(file);
      if (!inspection.valid) {
        throw new Error(inspection.error || 'Invalid PDF file');
      }

      const nextVersionNum = doc.currentVersionNumber + 1;
      const versionId = `ver_${Date.now()}_${nextVersionNum}`;
      const now = new Date().toISOString();

      const { storagePath } = await uploadDocumentStorage('default', documentId, nextVersionNum, file);

      const newVersion: UVLDocumentVersion = {
        id: versionId,
        documentId,
        versionNumber: nextVersionNum,
        storagePath,
        fileName: file.name,
        fileSize: file.size,
        totalPages: inspection.totalPages,
        uploadedBy: currentUserId,
        changelog: changelog.trim() || `Version ${nextVersionNum}`,
        createdAt: now
      };

      // Update document's current version and total pages
      setDocuments(prev =>
        prev.map(d =>
          d.id === documentId
            ? {
                ...d,
                currentVersionNumber: nextVersionNum,
                totalPages: inspection.totalPages,
                fileSize: file.size,
                storagePath,
                thumbnailUrl: inspection.thumbnailDataUrl || d.thumbnailUrl,
                updatedAt: now
              }
            : d
        )
      );

      setDocumentVersions(prev => [newVersion, ...prev]);

      try {
        await supabase
          .from('documents')
          .update({
            current_version_number: nextVersionNum,
            total_pages: inspection.totalPages,
            file_size: file.size,
            storage_path: storagePath,
            thumbnail_url: inspection.thumbnailDataUrl || doc.thumbnailUrl,
            updated_at: now
          })
          .eq('id', documentId);

        await supabase.from('document_versions').insert([
          {
            id: newVersion.id,
            document_id: newVersion.documentId,
            version_number: newVersion.versionNumber,
            storage_path: newVersion.storagePath,
            file_name: newVersion.fileName,
            file_size: newVersion.fileSize,
            total_pages: newVersion.totalPages,
            uploaded_by: newVersion.uploadedBy,
            changelog: newVersion.changelog,
            created_at: newVersion.createdAt
          }
        ]);

        // Dual-tier persistence to Supabase Cloud Entity Store
        await saveCloudEntity(newVersion.id, 'uvl_document_version', newVersion, [documentId]);
        await saveCloudEntity(documentId, 'uvl_document', {
          ...doc,
          currentVersionNumber: nextVersionNum,
          totalPages: inspection.totalPages,
          fileSize: file.size,
          storagePath,
          thumbnailUrl: inspection.thumbnailDataUrl || doc.thumbnailUrl,
          updatedAt: now
        }, [doc.folder, ...(doc.tags || [])]);
      } catch (err) {
        console.warn('Document version sync error:', err);
        try {
          await saveCloudEntity(newVersion.id, 'uvl_document_version', newVersion, [documentId]);
        } catch {}
      }

      await logAudit('documents', 'version_uploaded', 'document', documentId, {
        versionNumber: nextVersionNum,
        changelog: newVersion.changelog
      });

      sound.patchStamp();
      return newVersion;
    },
    [documents, currentUserId, logAudit, saveCloudEntity]
  );

  /**
   * Creates an independent secure share link for a document.
   */
  const createShareLink = useCallback(
    async (linkData: {
      documentId: string;
      label: string;
      expiresAt?: string;
      password?: string;
      requireEmail?: boolean;
      requireVerifiedEmail?: boolean;
      allowlistDomains?: string[];
      allowlistEmails?: string[];
      allowDownload?: boolean;
      watermarkEnabled?: boolean;
      watermarkText?: string;
    }): Promise<UVLShareLink> => {
      const linkId = 'lnk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const token = generateSecureShareToken();
      const now = new Date().toISOString();

      let passwordProtected = false;
      let passwordHash: string | undefined = undefined;

      if (linkData.password && linkData.password.trim().length > 0) {
        passwordProtected = true;
        passwordHash = await hashDocumentPassword(linkData.password.trim());
      }

      const newLink: UVLShareLink = {
        id: linkId,
        documentId: linkData.documentId,
        token,
        label: linkData.label.trim() || 'Default Share Link',
        status: 'active',
        expiresAt: linkData.expiresAt,
        passwordProtected,
        passwordHash,
        requireEmail: !!linkData.requireEmail,
        requireVerifiedEmail: !!linkData.requireVerifiedEmail,
        allowlistDomains: linkData.allowlistDomains || [],
        allowlistEmails: linkData.allowlistEmails || [],
        allowDownload: !!linkData.allowDownload,
        watermarkEnabled: !!linkData.watermarkEnabled,
        watermarkText: linkData.watermarkText,
        createdBy: currentUserId,
        createdAt: now
      };

      setShareLinks(prev => [newLink, ...prev]);

      try {
        const baseSqlPayload = {
          id: newLink.id,
          document_id: newLink.documentId,
          token: newLink.token,
          label: newLink.label,
          status: newLink.status,
          expires_at: newLink.expiresAt,
          password_hash: newLink.passwordHash,
          require_email: newLink.requireEmail,
          require_verified_email: newLink.requireVerifiedEmail,
          allowlist_domains: newLink.allowlistDomains,
          allowlist_emails: newLink.allowlistEmails,
          allow_download: newLink.allowDownload,
          watermark_enabled: newLink.watermarkEnabled,
          watermark_text: newLink.watermarkText,
          created_by: newLink.createdBy,
          created_at: newLink.createdAt
        };
        const { error: sqlErr } = await supabase.from('document_share_links').insert([
          { ...baseSqlPayload, password_protected: newLink.passwordProtected }
        ]);
        if (sqlErr) {
          await supabase.from('document_share_links').insert([baseSqlPayload]);
        }

        // Dual-tier persistence to Supabase Cloud Entity Store
        await saveCloudEntity(newLink.id, 'uvl_document_share_link', newLink, [newLink.token, newLink.documentId]);
      } catch (err) {
        console.warn('Share link Supabase insert error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(newLink.id, 'uvl_document_share_link', newLink, [newLink.token, newLink.documentId]);
        } catch {}
      }

      await logAudit('documents', 'share_link_created', 'document_share_link', newLink.id, {
        documentId: newLink.documentId,
        label: newLink.label,
        allowDownload: newLink.allowDownload,
        passwordProtected: newLink.passwordProtected
      });

      sound.click();
      return newLink;
    },
    [currentUserId, logAudit, saveCloudEntity]
  );

  /**
   * Updates an existing share link configuration
   */
  const updateShareLink = useCallback(
    async (
      linkId: string,
      updates: Partial<UVLShareLink> & { newPassword?: string }
    ): Promise<void> => {
      let passwordUpdates: Partial<UVLShareLink> = {};
      if (updates.newPassword !== undefined) {
        if (updates.newPassword.trim().length > 0) {
          const hash = await hashDocumentPassword(updates.newPassword.trim());
          passwordUpdates = { passwordProtected: true, passwordHash: hash };
        } else {
          passwordUpdates = { passwordProtected: false, passwordHash: undefined };
        }
      }

      const mergedUpdates = { ...updates, ...passwordUpdates };
      delete (mergedUpdates as any).newPassword;

      setShareLinks(prev => prev.map(l => (l.id === linkId ? { ...l, ...mergedUpdates } : l)));

      try {
        const dbPayload: any = {};
        if (mergedUpdates.label !== undefined) dbPayload.label = mergedUpdates.label;
        if (mergedUpdates.expiresAt !== undefined) dbPayload.expires_at = mergedUpdates.expiresAt;
        if (mergedUpdates.status !== undefined) dbPayload.status = mergedUpdates.status;
        if (mergedUpdates.passwordHash !== undefined || updates.newPassword !== undefined) {
          dbPayload.password_hash = mergedUpdates.passwordHash || null;
        }
        if (mergedUpdates.requireEmail !== undefined) dbPayload.require_email = mergedUpdates.requireEmail;
        if (mergedUpdates.requireVerifiedEmail !== undefined)
          dbPayload.require_verified_email = mergedUpdates.requireVerifiedEmail;
        if (mergedUpdates.allowlistDomains !== undefined)
          dbPayload.allowlist_domains = mergedUpdates.allowlistDomains;
        if (mergedUpdates.allowlistEmails !== undefined)
          dbPayload.allowlist_emails = mergedUpdates.allowlistEmails;
        if (mergedUpdates.allowDownload !== undefined) dbPayload.allow_download = mergedUpdates.allowDownload;
        if (mergedUpdates.watermarkEnabled !== undefined)
          dbPayload.watermark_enabled = mergedUpdates.watermarkEnabled;
        if (mergedUpdates.watermarkText !== undefined) dbPayload.watermark_text = mergedUpdates.watermarkText;

        await supabase.from('document_share_links').update(dbPayload).eq('id', linkId);
        const updated = shareLinks.find(l => l.id === linkId);
        if (updated) {
          await saveCloudEntity(linkId, 'uvl_document_share_link', { ...updated, ...mergedUpdates }, [updated.token, updated.documentId]);
        }
      } catch (err) {
        console.warn('Share link update error:', err);
        try {
          const updated = shareLinks.find(l => l.id === linkId);
          if (updated) {
            await saveCloudEntity(linkId, 'uvl_document_share_link', { ...updated, ...mergedUpdates }, [updated.token, updated.documentId]);
          }
        } catch {}
      }

      const { passwordHash: _scrubHash, ...auditSafeUpdates } = mergedUpdates;
      await logAudit('documents', 'share_link_updated', 'document_share_link', linkId, auditSafeUpdates);
      sound.click();
    },
    [logAudit, shareLinks, saveCloudEntity]
  );

  /**
   * Revokes a share link immediately
   */
  const revokeShareLink = useCallback(
    async (linkId: string): Promise<void> => {
      const now = new Date().toISOString();
      setShareLinks(prev =>
        prev.map(l =>
          l.id === linkId
            ? { ...l, status: 'revoked', revokedAt: now, revokedBy: currentUserId }
            : l
        )
      );

      try {
        await supabase
          .from('document_share_links')
          .update({ status: 'revoked', revoked_at: now, revoked_by: currentUserId })
          .eq('id', linkId);
        const targetLink = shareLinks.find(l => l.id === linkId);
        if (targetLink) {
          await saveCloudEntity(linkId, 'uvl_document_share_link', { ...targetLink, status: 'revoked', revokedAt: now, revokedBy: currentUserId }, [targetLink.token, targetLink.documentId]);
        }
      } catch (err) {
        console.warn('Revoke link Supabase error:', err);
        try {
          const targetLink = shareLinks.find(l => l.id === linkId);
          if (targetLink) {
            await saveCloudEntity(linkId, 'uvl_document_share_link', { ...targetLink, status: 'revoked', revokedAt: now, revokedBy: currentUserId }, [targetLink.token, targetLink.documentId]);
          }
        } catch {}
      }

      await logAudit('documents', 'share_link_revoked', 'document_share_link', linkId);
      sound.alert();
    },
    [currentUserId, logAudit, shareLinks, saveCloudEntity]
  );

  /**
   * Deletes a document and archives associated links
   */
  const deleteDocument = useCallback(
    async (documentId: string): Promise<void> => {
      const linksToDelete = shareLinks.filter(l => l.documentId === documentId);
      const versToDelete = documentVersions.filter(v => v.documentId === documentId);
      const sessionsToDelete = documentSessions.filter(s => s.documentId === documentId);
      const pageEventsToDelete = documentPageEvents.filter(e => e.documentId === documentId);

      setDocuments(prev => prev.filter(d => d.id !== documentId));
      setDocumentVersions(prev => prev.filter(v => v.documentId !== documentId));
      setShareLinks(prev => prev.filter(l => l.documentId !== documentId));
      setDocumentSessions(prev => prev.filter(s => s.documentId !== documentId));
      setDocumentPageEvents(prev => prev.filter(e => e.documentId !== documentId));

      try {
        await supabase.from('document_page_events').delete().eq('document_id', documentId);
        await supabase.from('document_sessions').delete().eq('document_id', documentId);
        await supabase.from('document_share_links').delete().eq('document_id', documentId);
        await supabase.from('document_versions').delete().eq('document_id', documentId);
        await supabase.from('documents').delete().eq('id', documentId);

        // Delete from cloud entity store
        await deleteCloudEntity(documentId);
        for (const l of linksToDelete) await deleteCloudEntity(l.id);
        for (const v of versToDelete) await deleteCloudEntity(v.id);
        for (const s of sessionsToDelete) await deleteCloudEntity(s.id);
        for (const pe of pageEventsToDelete) await deleteCloudEntity(pe.id);
      } catch (err) {
        console.warn('Delete document Supabase error:', err);
        try {
          await deleteCloudEntity(documentId);
          for (const l of linksToDelete) await deleteCloudEntity(l.id);
          for (const v of versToDelete) await deleteCloudEntity(v.id);
        } catch {}
      }

      await logAudit('documents', 'document_deleted', 'document', documentId);
      sound.alert();
    },
    [logAudit, shareLinks, documentVersions, documentSessions, documentPageEvents, deleteCloudEntity]
  );

  /**
   * Calculates comprehensive Document Analytics with distinct page completion formula
   */
  const getDocumentAnalytics = useCallback(
    (documentId: string, versionId?: string, linkId?: string): DocumentAnalyticsSummary => {
      const doc = documents.find(d => d.id === documentId);
      const totalPages = doc?.totalPages || 1;

      // Filter sessions
      let relevantSessions = documentSessions.filter(s => s.documentId === documentId);
      if (versionId) {
        relevantSessions = relevantSessions.filter(s => s.versionId === versionId);
      }
      if (linkId) {
        relevantSessions = relevantSessions.filter(s => s.shareLinkId === linkId);
      }

      const totalSessions = relevantSessions.length;

      // Deduplicate unique viewers by IP hash + User-Agent
      const uniqueViewersSet = new Set(
        relevantSessions.map(s => `${s.ipHash}_${s.userAgent || 'unknown'}`)
      );
      const estimatedUniqueViewers = uniqueViewersSet.size;

      const verifiedViewers = relevantSessions.filter(s => s.viewerType === 'verified').length;

      // Calculate returning sessions (viewers who appeared > 1 time)
      const viewerCounts: Record<string, number> = {};
      relevantSessions.forEach(s => {
        const key = `${s.ipHash}_${s.userAgent || 'unknown'}`;
        viewerCounts[key] = (viewerCounts[key] || 0) + 1;
      });
      const returningSessions = Object.values(viewerCounts).filter(c => c > 1).length;

      // Durations & completions
      const totalActiveDuration = relevantSessions.reduce((acc, s) => acc + (s.activeDurationSeconds || 0), 0);
      const averageActiveDurationSeconds = totalSessions > 0 ? Math.round(totalActiveDuration / totalSessions) : 0;

      // Completion is defined strictly as distinct pages viewed / total pages
      const totalCompletion = relevantSessions.reduce((acc, s) => acc + (s.completionPercent || 0), 0);
      const averageCompletionPercent = totalSessions > 0 ? Math.round(totalCompletion / totalSessions) : 0;

      const totalDownloads = relevantSessions.filter(s => s.downloadRequested).length;

      // Page-by-page engagement (strictly scoped by version and link if filtered)
      let relevantPageEvents = documentPageEvents.filter(pe => pe.documentId === documentId);
      if (versionId) {
        relevantPageEvents = relevantPageEvents.filter(pe => pe.versionId === versionId);
      }
      if (linkId) {
        const linkSessionIds = new Set(relevantSessions.map(s => s.id));
        relevantPageEvents = relevantPageEvents.filter(pe => linkSessionIds.has(pe.sessionId));
      }
      const pagePerformance: { pageNumber: number; averageActiveSeconds: number; viewCount: number }[] = [];
      const dropoffCurve: { pageNumber: number; viewersReached: number; percentReached: number }[] = [];

      for (let p = 1; p <= totalPages; p++) {
        const eventsForPage = relevantPageEvents.filter(pe => pe.pageNumber === p);
        const count = eventsForPage.length;
        const totalSecs = eventsForPage.reduce((acc, pe) => acc + pe.activeSeconds, 0);
        const avgSecs = count > 0 ? Math.round(totalSecs / count) : 0;

        pagePerformance.push({
          pageNumber: p,
          averageActiveSeconds: avgSecs,
          viewCount: count
        });

        // Dropoff: sessions that viewed page >= p
        const sessionsReachingPage = relevantSessions.filter(s => (s.pagesViewed || []).includes(p)).length;
        dropoffCurve.push({
          pageNumber: p,
          viewersReached: sessionsReachingPage,
          percentReached: totalSessions > 0 ? Math.round((sessionsReachingPage / totalSessions) * 100) : 0
        });
      }

      // Version breakdown
      const docVersions = documentVersions.filter(v => v.documentId === documentId);
      const versionBreakdown = docVersions.map(v => {
        const vSessions = relevantSessions.filter(s => s.versionId === v.id);
        const vDuration = vSessions.reduce((acc, s) => acc + (s.activeDurationSeconds || 0), 0);
        return {
          versionNumber: v.versionNumber,
          sessionsCount: vSessions.length,
          averageDurationSeconds: vSessions.length > 0 ? Math.round(vDuration / vSessions.length) : 0
        };
      });

      // Link breakdown
      const docLinks = shareLinks.filter(l => l.documentId === documentId);
      const linkBreakdown = docLinks.map(l => {
        const lSessions = relevantSessions.filter(s => s.shareLinkId === l.id);
        const lDuration = lSessions.reduce((acc, s) => acc + (s.activeDurationSeconds || 0), 0);
        return {
          linkId: l.id,
          label: l.label,
          token: l.token,
          sessionsCount: lSessions.length,
          activeSeconds: lDuration
        };
      });

      return {
        documentId,
        totalSessions,
        estimatedUniqueViewers,
        verifiedViewers,
        returningSessions,
        averageActiveDurationSeconds,
        averageCompletionPercent,
        totalDownloads,
        pagePerformance,
        dropoffCurve,
        versionBreakdown,
        linkBreakdown,
        recentSessions: relevantSessions.slice(0, 50)
      };
    },
    [documents, documentSessions, documentPageEvents, documentVersions, shareLinks]
  );

  /**
   * Public/Viewer session creator
   */
  const recordDocumentSession = useCallback(
    async (
      sessionData: Omit<UVLDocumentSession, 'id' | 'startedAt' | 'lastActiveAt'>
    ): Promise<UVLDocumentSession> => {
      const sessionId = 'ses_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const now = new Date().toISOString();

      const newSession: UVLDocumentSession = {
        ...sessionData,
        id: sessionId,
        startedAt: now,
        lastActiveAt: now
      };

      setDocumentSessions(prev => [newSession, ...prev]);

      try {
        await supabase.from('document_sessions').insert([
          {
            id: newSession.id,
            document_id: newSession.documentId,
            version_id: newSession.versionId,
            share_link_id: newSession.shareLinkId,
            viewer_type: newSession.viewerType,
            viewer_email: newSession.viewerEmail,
            ip_hash: newSession.ipHash,
            user_agent: newSession.userAgent,
            browser: newSession.browser,
            os: newSession.os,
            device_type: newSession.deviceType,
            country: newSession.country,
            city: newSession.city,
            started_at: newSession.startedAt,
            last_active_at: newSession.lastActiveAt,
            total_duration_seconds: newSession.totalDurationSeconds,
            active_duration_seconds: newSession.activeDurationSeconds,
            pages_viewed: newSession.pagesViewed,
            completion_percent: newSession.completionPercent,
            download_requested: newSession.downloadRequested,
            is_suspected_bot: newSession.isSuspectedBot
          }
        ]);

        // Dual-tier persistence to Supabase Cloud Entity Store
        await saveCloudEntity(newSession.id, 'uvl_document_session', newSession, [newSession.documentId, newSession.shareLinkId]);
      } catch (err) {
        console.warn('Session Supabase insert error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(newSession.id, 'uvl_document_session', newSession, [newSession.documentId, newSession.shareLinkId]);
        } catch {}
      }

      return newSession;
    },
    [saveCloudEntity]
  );

  /**
   * Ingests a bounded active reading heartbeat for a specific page.
   * Caps credit to a maximum of 10s per heartbeat to prevent idle time accumulation.
   * If durationSeconds is 0, registers page view and completion without inflating duration.
   */
  const ingestDocumentHeartbeat = useCallback(
    async (sessionId: string, pageNumber: number, durationSeconds: number): Promise<void> => {
      // 1. Cap duration credit (0 to 10s)
      const addedDuration = durationSeconds > 0 ? Math.min(durationSeconds, 10) : 0;
      const now = new Date().toISOString();

      // Find session to get totalPages for completion calculation
      const session = documentSessions.find(s => s.id === sessionId);
      if (!session) return;

      const doc = documents.find(d => d.id === session.documentId);
      const totalPages = doc?.totalPages || 1;

      // Update pagesViewed set
      const pagesSet = new Set(session.pagesViewed || []);
      pagesSet.add(pageNumber);
      const updatedPages = Array.from(pagesSet).sort((a, b) => a - b);
      const newCompletion = Math.min(100, Math.round((updatedPages.length / totalPages) * 100));

      // Update session state
      setDocumentSessions(prev =>
        prev.map(s =>
          s.id === sessionId
            ? {
                ...s,
                lastActiveAt: now,
                totalDurationSeconds: Math.max(s.totalDurationSeconds || 0, (s.activeDurationSeconds || 0) + addedDuration),
                activeDurationSeconds: (s.activeDurationSeconds || 0) + addedDuration,
                pagesViewed: updatedPages,
                completionPercent: newCompletion
              }
            : s
        )
      );

      // Upsert page event
      setDocumentPageEvents(prev => {
        const existingIndex = prev.findIndex(
          pe => pe.sessionId === sessionId && pe.pageNumber === pageNumber
        );
        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            activeSeconds: updated[existingIndex].activeSeconds + addedDuration,
            updatedAt: now
          };
          return updated;
        } else {
          return [
            ...prev,
            {
              id: 'pe_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
              sessionId,
              documentId: session.documentId,
              versionId: session.versionId,
              pageNumber,
              activeSeconds: addedDuration,
              createdAt: now,
              updatedAt: now
            }
          ];
        }
      });

      // Async write to Supabase
      try {
        await supabase
          .from('document_sessions')
          .update({
            last_active_at: now,
            total_duration_seconds: Math.max(session.totalDurationSeconds || 0, session.activeDurationSeconds + addedDuration),
            active_duration_seconds: session.activeDurationSeconds + addedDuration,
            pages_viewed: updatedPages,
            completion_percent: newCompletion
          })
          .eq('id', sessionId);

        await supabase.from('document_page_events').upsert([
          {
            session_id: sessionId,
            document_id: session.documentId,
            version_id: session.versionId,
            page_number: pageNumber,
            active_seconds: addedDuration,
            updated_at: now
          }
        ]);

        // Dual-tier persistence to Supabase Cloud Entity Store
        const updatedSession: UVLDocumentSession = {
          ...session,
          lastActiveAt: now,
          totalDurationSeconds: Math.max(session.totalDurationSeconds || 0, (session.activeDurationSeconds || 0) + addedDuration),
          activeDurationSeconds: (session.activeDurationSeconds || 0) + addedDuration,
          pagesViewed: updatedPages,
          completionPercent: newCompletion
        };
        await saveCloudEntity(sessionId, 'uvl_document_session', updatedSession, [session.documentId, session.shareLinkId]);
      } catch (err) {
        try {
          const updatedSession: UVLDocumentSession = {
            ...session,
            lastActiveAt: now,
            totalDurationSeconds: Math.max(session.totalDurationSeconds || 0, (session.activeDurationSeconds || 0) + addedDuration),
            activeDurationSeconds: (session.activeDurationSeconds || 0) + addedDuration,
            pagesViewed: updatedPages,
            completionPercent: newCompletion
          };
          await saveCloudEntity(sessionId, 'uvl_document_session', updatedSession, [session.documentId, session.shareLinkId]);
        } catch {}
      }
    },
    [documentSessions, documents, saveCloudEntity]
  );

  /**
   * Records a download request for a viewer session
   */
  const recordDocumentDownload = useCallback(
    async (sessionId: string): Promise<void> => {
      setDocumentSessions(prev =>
        prev.map(s => (s.id === sessionId ? { ...s, downloadRequested: true } : s))
      );

      try {
        await supabase
          .from('document_sessions')
          .update({ download_requested: true })
          .eq('id', sessionId);
      } catch {}

      await logAudit('documents', 'document_download_requested', 'document_session', sessionId);
    },
    [logAudit]
  );

  // ----------------------------------------------------
  // CAMPAIGNS MODULE ACTIONS
  // ----------------------------------------------------

  /**
   * Registers a new connected mobile or web application
   */
  const registerCampaignApp = useCallback(
    async (appData: {
      name: string;
      platform: 'android' | 'ios' | 'react_native' | 'flutter' | 'web_pwa';
      androidPackageName?: string;
      iosBundleId?: string;
      playStoreUrl?: string;
      appStoreUrl?: string;
      webFallbackUrl: string;
      approvedDeepLinkRoutes?: string[];
      approvedDomains?: string[];
      environment: 'development' | 'staging' | 'production';
    }): Promise<UVLCampaignApp> => {
      const appId = 'app_' + Date.now();
      const pubKey = 'uvl_pub_' + Math.random().toString(36).substring(2, 12);
      const secKey = 'uvl_sec_' + Math.random().toString(36).substring(2, 18);
      const now = new Date().toISOString();

      const newApp: UVLCampaignApp = {
        ...appData,
        id: appId,
        workspaceId: 'default',
        publishableClientKey: pubKey,
        serverSecretKey: secKey,
        approvedDeepLinkRoutes: appData.approvedDeepLinkRoutes || ['home', 'product', 'invite', 'deal'],
        approvedDomains: appData.approvedDomains || ['uvl.ventures', 'app.uvl.ventures'],
        integrationStatus: 'connected',
        createdAt: now,
        updatedAt: now
      };

      setCampaignApps(prev => [newApp, ...prev]);

      try {
        await supabase.from('campaign_apps').insert([
          {
            id: newApp.id,
            workspace_id: newApp.workspaceId,
            name: newApp.name,
            platform: newApp.platform,
            android_package_name: newApp.androidPackageName,
            ios_bundle_id: newApp.iosBundleId,
            play_store_url: newApp.playStoreUrl,
            app_store_url: newApp.appStoreUrl,
            web_fallback_url: newApp.webFallbackUrl,
            approved_deep_link_routes: newApp.approvedDeepLinkRoutes,
            approved_domains: newApp.approvedDomains,
            environment: newApp.environment,
            publishable_client_key: newApp.publishableClientKey,
            server_secret_key: newApp.serverSecretKey,
            integration_status: newApp.integrationStatus,
            created_at: newApp.createdAt,
            updated_at: newApp.updatedAt
          }
        ]);
        // Dual-tier persistence to Supabase Cloud Entity Store
        await saveCloudEntity(newApp.id, 'uvl_campaign_app', newApp, [newApp.platform, newApp.name]);
      } catch (err) {
        console.warn('Register app Supabase error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(newApp.id, 'uvl_campaign_app', newApp, [newApp.platform, newApp.name]);
        } catch {}
      }

      await logAudit('campaigns', 'app_registered', 'campaign_app', newApp.id, {
        name: newApp.name,
        platform: newApp.platform
      });

      sound.patchStamp();
      return newApp;
    },
    [logAudit, saveCloudEntity]
  );

  const updateCampaignApp = useCallback(
    async (id: string, updates: Partial<UVLCampaignApp>): Promise<void> => {
      const now = new Date().toISOString();
      setCampaignApps(prev => prev.map(a => (a.id === id ? { ...a, ...updates, updatedAt: now } : a)));
      try {
        const dbPayload: Record<string, any> = { updated_at: now };
        if (updates.name !== undefined) dbPayload.name = updates.name;
        if (updates.platform !== undefined) dbPayload.platform = updates.platform;
        if (updates.androidPackageName !== undefined) dbPayload.android_package_name = updates.androidPackageName;
        if (updates.iosBundleId !== undefined) dbPayload.ios_bundle_id = updates.iosBundleId;
        if (updates.playStoreUrl !== undefined) dbPayload.play_store_url = updates.playStoreUrl;
        if (updates.appStoreUrl !== undefined) dbPayload.app_store_url = updates.appStoreUrl;
        if (updates.webFallbackUrl !== undefined) dbPayload.web_fallback_url = updates.webFallbackUrl;
        if (updates.approvedDeepLinkRoutes !== undefined) dbPayload.approved_deep_link_routes = updates.approvedDeepLinkRoutes;
        if (updates.approvedDomains !== undefined) dbPayload.approved_domains = updates.approvedDomains;
        if (updates.environment !== undefined) dbPayload.environment = updates.environment;
        if (updates.integrationStatus !== undefined) dbPayload.integration_status = updates.integrationStatus;
        if (updates.lastEventReceivedAt !== undefined) dbPayload.last_event_received_at = updates.lastEventReceivedAt;

        await supabase.from('campaign_apps').update(dbPayload).eq('id', id);
        const app = campaignApps.find(a => a.id === id);
        if (app) {
          const merged = { ...app, ...updates, updatedAt: now };
          await saveCloudEntity(id, 'uvl_campaign_app', merged, [merged.platform, merged.name]);
        }
      } catch {
        try {
          const app = campaignApps.find(a => a.id === id);
          if (app) {
            const merged = { ...app, ...updates, updatedAt: now };
            await saveCloudEntity(id, 'uvl_campaign_app', merged, [merged.platform, merged.name]);
          }
        } catch {}
      }
      await logAudit('campaigns', 'app_updated', 'campaign_app', id, { fields: Object.keys(updates) });
      sound.click();
    },
    [logAudit, campaignApps, saveCloudEntity]
  );

  const deleteCampaignApp = useCallback(
    async (id: string): Promise<void> => {
      setCampaignApps(prev => prev.filter(a => a.id !== id));
      try {
        await supabase.from('campaign_apps').delete().eq('id', id);
        await deleteCloudEntity(id);
      } catch {
        try {
          await deleteCloudEntity(id);
        } catch {}
      }
      await logAudit('campaigns', 'app_deleted', 'campaign_app', id);
      sound.alert();
    },
    [logAudit, deleteCloudEntity]
  );

  /**
   * Creates a new marketing campaign
   */
  const createCampaign = useCallback(
    async (campaignData: Omit<UVLCampaign, 'id' | 'createdAt' | 'updatedAt'>): Promise<UVLCampaign> => {
      const campId = 'cmp_' + Date.now();
      const now = new Date().toISOString();

      const newCampaign: UVLCampaign = {
        ...campaignData,
        id: campId,
        createdAt: now,
        updatedAt: now
      };

      setCampaigns(prev => [newCampaign, ...prev]);

      try {
        await supabase.from('campaigns').insert([
          {
            id: newCampaign.id,
            workspace_id: newCampaign.workspaceId,
            app_id: newCampaign.appId,
            name: newCampaign.name,
            source: newCampaign.source,
            medium: newCampaign.medium,
            status: newCampaign.status,
            spend: newCampaign.spend,
            currency: newCampaign.currency,
            reporting_period: newCampaign.reportingPeriod,
            start_date: newCampaign.startDate,
            end_date: newCampaign.endDate,
            utm_campaign: newCampaign.utmCampaign,
            utm_content: newCampaign.utmContent,
            utm_term: newCampaign.utmTerm,
            creative_label: newCampaign.creativeLabel,
            placement_label: newCampaign.placementLabel,
            influencer_label: newCampaign.influencerLabel,
            created_at: newCampaign.createdAt,
            updated_at: newCampaign.updatedAt
          }
        ]);
        // Dual-tier persistence to Supabase Cloud Entity Store
        await saveCloudEntity(newCampaign.id, 'uvl_campaign', newCampaign, [newCampaign.appId, newCampaign.name, newCampaign.utmCampaign || '']);
      } catch (err) {
        console.warn('Campaign insert error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(newCampaign.id, 'uvl_campaign', newCampaign, [newCampaign.appId, newCampaign.name, newCampaign.utmCampaign || '']);
        } catch {}
      }

      await logAudit('campaigns', 'campaign_created', 'campaign', newCampaign.id, {
        name: newCampaign.name,
        source: newCampaign.source,
        spend: newCampaign.spend
      });

      sound.patchStamp();
      return newCampaign;
    },
    [logAudit, saveCloudEntity]
  );

  const updateCampaign = useCallback(
    async (id: string, updates: Partial<UVLCampaign>): Promise<void> => {
      const now = new Date().toISOString();
      setCampaigns(prev => prev.map(c => (c.id === id ? { ...c, ...updates, updatedAt: now } : c)));
      try {
        const dbPayload: Record<string, any> = { updated_at: now };
        if (updates.appId !== undefined) dbPayload.app_id = updates.appId;
        if (updates.name !== undefined) dbPayload.name = updates.name;
        if (updates.source !== undefined) dbPayload.source = updates.source;
        if (updates.medium !== undefined) dbPayload.medium = updates.medium;
        if (updates.status !== undefined) dbPayload.status = updates.status;
        if (updates.spend !== undefined) dbPayload.spend = updates.spend;
        if (updates.currency !== undefined) dbPayload.currency = updates.currency;
        if (updates.reportingPeriod !== undefined) dbPayload.reporting_period = updates.reportingPeriod;
        if (updates.startDate !== undefined) dbPayload.start_date = updates.startDate;
        if (updates.endDate !== undefined) dbPayload.end_date = updates.endDate;
        if (updates.utmCampaign !== undefined) dbPayload.utm_campaign = updates.utmCampaign;
        if (updates.utmContent !== undefined) dbPayload.utm_content = updates.utmContent;
        if (updates.utmTerm !== undefined) dbPayload.utm_term = updates.utmTerm;
        if (updates.creativeLabel !== undefined) dbPayload.creative_label = updates.creativeLabel;
        if (updates.placementLabel !== undefined) dbPayload.placement_label = updates.placementLabel;
        if (updates.influencerLabel !== undefined) dbPayload.influencer_label = updates.influencerLabel;

        await supabase.from('campaigns').update(dbPayload).eq('id', id);
        const camp = campaigns.find(c => c.id === id);
        if (camp) {
          const merged = { ...camp, ...updates, updatedAt: now };
          await saveCloudEntity(id, 'uvl_campaign', merged, [merged.appId, merged.name, merged.utmCampaign || '']);
        }
      } catch {
        try {
          const camp = campaigns.find(c => c.id === id);
          if (camp) {
            const merged = { ...camp, ...updates, updatedAt: now };
            await saveCloudEntity(id, 'uvl_campaign', merged, [merged.appId, merged.name, merged.utmCampaign || '']);
          }
        } catch {}
      }
      await logAudit('campaigns', 'campaign_updated', 'campaign', id, { fields: Object.keys(updates) });
      sound.click();
    },
    [logAudit, campaigns, saveCloudEntity]
  );

  const deleteCampaign = useCallback(
    async (id: string): Promise<void> => {
      const linksToDelete = trackingLinks.filter(l => l.campaignId === id);
      setCampaigns(prev => prev.filter(c => c.id !== id));
      setTrackingLinks(prev => prev.filter(l => l.campaignId !== id));
      try {
        await supabase.from('campaign_tracking_links').delete().eq('campaign_id', id);
        await supabase.from('campaigns').delete().eq('id', id);
        await deleteCloudEntity(id);
        for (const l of linksToDelete) await deleteCloudEntity(l.id);
      } catch (err) {
        console.warn('Delete campaign error:', err);
        try {
          await deleteCloudEntity(id);
          for (const l of linksToDelete) await deleteCloudEntity(l.id);
        } catch {}
      }
      await logAudit('campaigns', 'campaign_deleted', 'campaign', id);
      sound.alert();
    },
    [logAudit, trackingLinks, deleteCloudEntity]
  );

  const deleteTrackingLink = useCallback(
    async (id: string): Promise<void> => {
      setTrackingLinks(prev => prev.filter(l => l.id !== id));
      try {
        await supabase.from('campaign_tracking_links').delete().eq('id', id);
        await deleteCloudEntity(id);
      } catch (err) {
        console.warn('Delete tracking link error:', err);
        try {
          await deleteCloudEntity(id);
        } catch {}
      }
      await logAudit('campaigns', 'tracking_link_deleted', 'campaign_tracking_link', id);
      sound.alert();
    },
    [logAudit, deleteCloudEntity]
  );

  const assertSafeUrlIfPresent = (raw: string | undefined, label: string, allowRelativeDeepLink: boolean = false) => {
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
  };

  /**
   * Generates a smart campaign tracking link with high-res QR code targeting https://<project_domain>/?c=<code_for_campaign>
   */
  const createTrackingLink = useCallback(
    async (
      linkData: Omit<UVLTrackingLink, 'id' | 'slug' | 'auditHistory' | 'createdAt'> & {
        customSlug?: string;
        password?: string;
      }
    ): Promise<UVLTrackingLink> => {
      const { customSlug, password, ...restLinkData } = linkData;

      assertSafeUrlIfPresent(restLinkData.destinationRoute, 'Destination URL', true);
      if (restLinkData.webFallbackUrl?.trim()) {
        assertSafeUrlIfPresent(restLinkData.webFallbackUrl, 'Fallback URL', false);
      }
      assertSafeUrlIfPresent(restLinkData.expiredRedirectUrl, 'Expired Fallback URL', false);
      assertSafeUrlIfPresent(restLinkData.webhookUrl, 'Webhook URL', false);
      if (restLinkData.deviceRedirects) {
        for (const [k, v] of Object.entries(restLinkData.deviceRedirects)) {
          assertSafeUrlIfPresent(v, `Device redirect (${k})`, false);
        }
      }
      if (restLinkData.countryRedirects) {
        for (const cr of restLinkData.countryRedirects) {
          assertSafeUrlIfPresent(cr.url, `Country redirect (${cr.country})`, false);
        }
      }
      if (restLinkData.rotatorRules?.variants) {
        for (const v of restLinkData.rotatorRules.variants) {
          assertSafeUrlIfPresent(v.url, `Rotator variant (${v.label || v.id})`, false);
        }
      }

      const linkId = 'trk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const generateCode = (len = 5) => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let res = '';
        for (let i = 0; i < len; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
        return res;
      };
      let rawSlug = customSlug?.trim() || generateCode(5);
      if (!customSlug?.trim()) {
        const existingSlugs = new Set(trackingLinks.map(l => l.slug.toLowerCase()));
        let guard = 0;
        while (existingSlugs.has(rawSlug.toLowerCase()) && guard < 10) {
          rawSlug = generateCode(5);
          guard++;
        }
      }
      const slug = rawSlug.replace(/^\/+|\/+$/g, '');
      const now = new Date().toISOString();

      // Resolve target project / app to construct canonical tracking URL: https://<project_domain>/?c=<campaign_code>
      const targetApp = campaignApps.find(a => a.id === restLinkData.appId);
      let targetFallback = (
        restLinkData.webFallbackUrl ||
        targetApp?.webFallbackUrl ||
        (typeof window !== 'undefined' ? window.location.origin : 'https://uvl.ventures')
      ).trim();
      if (targetFallback && !/^[a-zA-Z]+:\/\//.test(targetFallback)) {
        targetFallback = `https://${targetFallback}`;
      }
      const qrBaseRaw = restLinkData.customDomain?.trim()
        ? normalizeHttpUrl(restLinkData.customDomain.trim())
        : targetFallback;
      const projectBaseUrl = qrBaseRaw.replace(/\/+$/, '');

      // Generate styled QR Code targeting the canonical tracking URL
      const fullUrl = `${projectBaseUrl}/?c=${slug}`;
      const qrCodeDataUrl = await generateQRCodeDataUrl(fullUrl, restLinkData.qrConfig);

      let passwordProtected = Boolean(restLinkData.passwordProtected);
      let passwordHash = restLinkData.passwordHash;
      if (password && password.trim().length > 0) {
        passwordProtected = true;
        passwordHash = await hashDocumentPassword(password.trim());
      }

      const sanitizedPixels = restLinkData.retargetingPixels
        ? sanitizePixelIds(restLinkData.retargetingPixels)
        : undefined;

      const newLink: UVLTrackingLink = {
        ...restLinkData,
        id: linkId,
        slug,
        webFallbackUrl: targetFallback,
        qrCodeDataUrl,
        retargetingPixels: sanitizedPixels,
        passwordProtected,
        passwordHash,
        auditHistory: [
          {
            timestamp: now,
            modifiedBy: currentUserId,
            change: 'Tracking link created'
          }
        ],
        createdAt: now
      };

      setTrackingLinks(prev => [newLink, ...prev]);

      try {
        const baseSqlPayload = {
          id: newLink.id,
          campaign_id: newLink.campaignId,
          app_id: newLink.appId,
          slug: newLink.slug,
          title: newLink.title,
          destination_route: newLink.destinationRoute,
          web_fallback_url: newLink.webFallbackUrl,
          deep_link_enabled: newLink.deepLinkEnabled,
          is_active: newLink.isActive,
          expires_at: newLink.expiresAt,
          audit_history: newLink.auditHistory,
          created_at: newLink.createdAt
        };
        const { error: sqlErr } = await supabase.from('campaign_tracking_links').insert([
          { ...baseSqlPayload, qr_code_data_url: newLink.qrCodeDataUrl }
        ]);
        if (sqlErr) {
          await supabase.from('campaign_tracking_links').insert([baseSqlPayload]);
        }
        // Dual-tier persistence to Supabase Cloud Entity Store (full Linkly rules)
        await saveCloudEntity(newLink.id, 'uvl_tracking_link', newLink, [
          newLink.slug.toLowerCase(),
          newLink.campaignId,
          newLink.appId
        ]);
      } catch (err) {
        console.warn('Tracking link insert error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(newLink.id, 'uvl_tracking_link', newLink, [
            newLink.slug.toLowerCase(),
            newLink.campaignId,
            newLink.appId
          ]);
        } catch {}
      }

      await logAudit('campaigns', 'tracking_link_created', 'campaign_tracking_link', newLink.id, {
        slug: newLink.slug,
        destination: newLink.destinationRoute
      });

      sound.click();
      return newLink;
    },
    [currentUserId, logAudit, saveCloudEntity, campaignApps, trackingLinks]
  );

  const updateTrackingLink = useCallback(
    async (id: string, updates: Partial<UVLTrackingLink> & { newPassword?: string }): Promise<void> => {
      const existing = trackingLinks.find(link => link.id === id);
      if (!existing) return;

      const { newPassword, ...rawUpdates } = updates;

      if (rawUpdates.destinationRoute !== undefined) {
        assertSafeUrlIfPresent(rawUpdates.destinationRoute, 'Destination URL', true);
      }
      if (rawUpdates.webFallbackUrl !== undefined && rawUpdates.webFallbackUrl.trim()) {
        assertSafeUrlIfPresent(rawUpdates.webFallbackUrl, 'Fallback URL', false);
      }
      if (rawUpdates.expiredRedirectUrl !== undefined) {
        assertSafeUrlIfPresent(rawUpdates.expiredRedirectUrl, 'Expired Fallback URL', false);
      }
      if (rawUpdates.webhookUrl !== undefined) {
        assertSafeUrlIfPresent(rawUpdates.webhookUrl, 'Webhook URL', false);
      }
      if (rawUpdates.deviceRedirects) {
        for (const [k, v] of Object.entries(rawUpdates.deviceRedirects)) {
          assertSafeUrlIfPresent(v, `Device redirect (${k})`, false);
        }
      }
      if (rawUpdates.countryRedirects) {
        for (const cr of rawUpdates.countryRedirects) {
          assertSafeUrlIfPresent(cr.url, `Country redirect (${cr.country})`, false);
        }
      }
      if (rawUpdates.rotatorRules?.variants) {
        for (const v of rawUpdates.rotatorRules.variants) {
          assertSafeUrlIfPresent(v.url, `Rotator variant (${v.label || v.id})`, false);
        }
      }

      let passwordUpdates: Partial<UVLTrackingLink> = {};
      if (newPassword !== undefined) {
        if (newPassword.trim().length > 0) {
          const hash = await hashDocumentPassword(newPassword.trim());
          passwordUpdates = { passwordProtected: true, passwordHash: hash };
        } else {
          passwordUpdates = { passwordProtected: false, passwordHash: undefined };
        }
      }

      const sanitizedUpdates: Partial<UVLTrackingLink> = {
        ...rawUpdates,
        ...passwordUpdates
      };
      if (rawUpdates.retargetingPixels !== undefined) {
        sanitizedUpdates.retargetingPixels = sanitizePixelIds(rawUpdates.retargetingPixels);
      }

      const now = new Date().toISOString();
      const provisional: UVLTrackingLink = {
        ...existing,
        ...sanitizedUpdates,
        auditHistory: [
          ...(existing.auditHistory || []),
          { timestamp: now, modifiedBy: currentUserId, change: 'Updated settings' }
        ]
      };

      if (
        sanitizedUpdates.qrConfig !== undefined ||
        sanitizedUpdates.customDomain !== undefined ||
        sanitizedUpdates.webFallbackUrl !== undefined ||
        sanitizedUpdates.slug !== undefined ||
        sanitizedUpdates.appId !== undefined
      ) {
        const targetApp = campaignApps.find(a => a.id === provisional.appId);
        const qrBaseRaw = provisional.customDomain?.trim()
          ? normalizeHttpUrl(provisional.customDomain.trim())
          : provisional.webFallbackUrl?.trim() ||
            targetApp?.webFallbackUrl ||
            (typeof window !== 'undefined' ? window.location.origin : 'https://uvl.ventures');
        const cleanBase = qrBaseRaw.replace(/\/+$/, '');
        provisional.qrCodeDataUrl = await generateQRCodeDataUrl(`${cleanBase}/?c=${provisional.slug}`, provisional.qrConfig);
      }

      setTrackingLinks(prev => prev.map(l => (l.id === id ? provisional : l)));

      try {
        const dbPayload: Record<string, any> = { audit_history: provisional.auditHistory };
        if (sanitizedUpdates.campaignId !== undefined) dbPayload.campaign_id = sanitizedUpdates.campaignId;
        if (sanitizedUpdates.appId !== undefined) dbPayload.app_id = sanitizedUpdates.appId;
        if (sanitizedUpdates.slug !== undefined) dbPayload.slug = sanitizedUpdates.slug;
        if (sanitizedUpdates.title !== undefined) dbPayload.title = sanitizedUpdates.title;
        if (sanitizedUpdates.destinationRoute !== undefined) dbPayload.destination_route = sanitizedUpdates.destinationRoute;
        if (sanitizedUpdates.webFallbackUrl !== undefined) dbPayload.web_fallback_url = sanitizedUpdates.webFallbackUrl;
        if (sanitizedUpdates.deepLinkEnabled !== undefined) dbPayload.deep_link_enabled = sanitizedUpdates.deepLinkEnabled;
        if (sanitizedUpdates.isActive !== undefined) dbPayload.is_active = sanitizedUpdates.isActive;
        if (sanitizedUpdates.expiresAt !== undefined) dbPayload.expires_at = sanitizedUpdates.expiresAt;

        await supabase.from('campaign_tracking_links').update(dbPayload).eq('id', id);
        await saveCloudEntity(id, 'uvl_tracking_link', provisional, [
          provisional.slug.toLowerCase(),
          provisional.campaignId,
          provisional.appId
        ]);
      } catch {
        try {
          await saveCloudEntity(id, 'uvl_tracking_link', provisional, [
            provisional.slug.toLowerCase(),
            provisional.campaignId,
            provisional.appId
          ]);
        } catch {}
      }

      const { passwordHash: _ph, ...auditSafe } = sanitizedUpdates;
      await logAudit('campaigns', 'tracking_link_updated', 'campaign_tracking_link', id, auditSafe);
      sound.click();
    },
    [currentUserId, logAudit, trackingLinks, campaignApps, saveCloudEntity]
  );

  const duplicateTrackingLink = useCallback(
    async (id: string): Promise<UVLTrackingLink | null> => {
      const orig = trackingLinks.find(l => l.id === id);
      if (!orig) return null;
      return await createTrackingLink({
        campaignId: orig.campaignId,
        appId: orig.appId,
        title: `${orig.title} (Copy)`,
        destinationRoute: orig.destinationRoute,
        webFallbackUrl: orig.webFallbackUrl,
        deepLinkEnabled: orig.deepLinkEnabled,
        isActive: true,
        expiresAt: orig.expiresAt,
        customDomain: orig.customDomain,
        folder: orig.folder,
        tags: orig.tags,
        deviceRedirects: orig.deviceRedirects,
        countryRedirects: orig.countryRedirects,
        rotatorRules: orig.rotatorRules,
        utmParams: orig.utmParams,
        retargetingPixels: orig.retargetingPixels,
        passwordProtected: orig.passwordProtected,
        passwordHash: orig.passwordHash,
        maxClicks: orig.maxClicks,
        expiredRedirectUrl: orig.expiredRedirectUrl,
        cloakingEnabled: orig.cloakingEnabled,
        socialPreview: orig.socialPreview,
        webhookUrl: orig.webhookUrl,
        qrConfig: orig.qrConfig
      });
    },
    [trackingLinks, createTrackingLink]
  );

  const bulkCreateTrackingLinks = useCallback(
    async (
      rows: BulkLinkCsvRow[],
      appId: string,
      campaignId: string
    ): Promise<{ created: UVLTrackingLink[]; skipped: number }> => {
      const created: UVLTrackingLink[] = [];
      let skipped = 0;

      for (const row of rows) {
        if (!row.valid || !row.destinationUrl) {
          skipped++;
          continue;
        }
        try {
          const link = await createTrackingLink({
            appId,
            campaignId,
            title: row.title || 'Bulk Link',
            destinationRoute: row.destinationUrl,
            webFallbackUrl: row.destinationUrl,
            customSlug: row.customSlug,
            folder: row.folder || 'General',
            tags: row.tags,
            utmParams: row.utmParams,
            deepLinkEnabled: false,
            isActive: true
          });
          created.push(link);
        } catch {
          skipped++;
        }
      }

      return { created, skipped };
    },
    [createTrackingLink]
  );

  /**
   * Ingests a public click event for a tracking link using full Linkly resolution precedence:
   * Active -> Expiry/Click Cap -> Password Gate -> Geo -> OS/Device -> Rotator -> Route/Fallback + UTMs + Webhooks
   */
  const ingestClick = useCallback(
    async (
      slug: string,
      meta: {
        userAgent?: string;
        ip?: string;
        referrer?: string;
        timezone?: string;
        language?: string;
        country?: string;
        passcode?: string;
      },
      incomingQuery?: string
    ): Promise<{
      redirectUrl: string;
      attributionToken: string;
      deepLinkUrl?: string;
      error?:
        | 'not_found'
        | 'disabled'
        | 'expired'
        | 'loop_detected'
        | 'invalid_scheme'
        | 'no_destination'
        | 'ssrf_blocked'
        | 'password_required';
      trackingLink?: UVLTrackingLink;
      cloakingEnabled?: boolean;
      socialPreview?: LinkSocialPreview;
      retargetingPixels?: LinkRetargetingPixels;
      rotatorVariantLabel?: string;
      expiredReason?: 'date_expired' | 'max_clicks_reached';
      requiresPassword?: boolean;
    }> => {
      const cleanSlug = slug.trim();

      const scrubLink = (
        l: UVLTrackingLink | undefined,
        redactDestination: boolean = false
      ): UVLTrackingLink | undefined => {
        if (!l) return undefined;
        const { passwordHash: _ph, ...safe } = l;
        if (redactDestination) {
          return {
            ...safe,
            destinationRoute: '',
            webFallbackUrl: '',
            countryRedirects: undefined,
            deviceRedirects: undefined,
            rotatorRules: undefined,
            expiredRedirectUrl: undefined
          };
        }
        return safe;
      };

      // 1. Try resolving link from local memory first (case-insensitive & id matching)
      let link = trackingLinks.find(
        l => l.slug.toLowerCase() === cleanSlug.toLowerCase() || l.id === cleanSlug
      );

      // Check if slug matches a campaign utmCampaign, id, or sanitized name
      if (!link) {
        const matchedCamp = campaigns.find(
          c =>
            (c.utmCampaign && c.utmCampaign.toLowerCase() === cleanSlug.toLowerCase()) ||
            c.id === cleanSlug ||
            c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanSlug.toLowerCase()
        );
        if (matchedCamp) {
          link = trackingLinks.find(l => l.campaignId === matchedCamp.id);
          if (!link) {
            const campApp = campaignApps.find(a => a.id === matchedCamp.appId);
            const fallback = campApp?.webFallbackUrl || 'https://app.ziggers.in';
            link = {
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

      const matchedAppId = link?.appId;
      let app = matchedAppId ? campaignApps.find(a => a.id === matchedAppId) : undefined;

      // 2. If not found in memory (e.g. fresh visitor session / incognito), query Supabase directly
      if (!link) {
        try {
          const { data: dbLink } = await supabase
            .from('campaign_tracking_links')
            .select('*')
            .ilike('slug', cleanSlug)
            .maybeSingle();

          if (dbLink) {
            link = {
              id: dbLink.id,
              campaignId: dbLink.campaign_id,
              appId: dbLink.app_id,
              slug: dbLink.slug,
              title: dbLink.title,
              destinationRoute: dbLink.destination_route,
              webFallbackUrl: dbLink.web_fallback_url,
              deepLinkEnabled: dbLink.deep_link_enabled,
              isActive: dbLink.is_active,
              expiresAt: dbLink.expires_at,
              qrCodeDataUrl: dbLink.qr_code_data_url,
              auditHistory: dbLink.audit_history || [],
              createdAt: dbLink.created_at
            };

            // Merge full Linkly metadata from cloud entity notes store when available
            try {
              const { data: linkNote } = await supabase
                .from('notes')
                .select('content')
                .eq('id', dbLink.id)
                .maybeSingle();
              if (linkNote?.content) {
                const cloudObj = JSON.parse(linkNote.content);
                link = { ...link, ...cloudObj };
              }
            } catch {}

            const { data: dbApp } = await supabase
              .from('campaign_apps')
              .select('*')
              .eq('id', dbLink.app_id)
              .maybeSingle();

            if (dbApp) {
              app = {
                id: dbApp.id,
                workspaceId: dbApp.workspace_id,
                name: dbApp.name,
                platform: dbApp.platform,
                androidPackageName: dbApp.android_package_name,
                iosBundleId: dbApp.ios_bundle_id,
                playStoreUrl: dbApp.play_store_url,
                appStoreUrl: dbApp.app_store_url,
                webFallbackUrl: dbApp.web_fallback_url,
                approvedDeepLinkRoutes: dbApp.approved_deep_link_routes || [],
                approvedDomains: dbApp.approved_domains || [],
                environment: dbApp.environment,
                publishableClientKey: dbApp.publishable_client_key,
                serverSecretKey: dbApp.server_secret_key,
                integrationStatus: dbApp.integration_status,
                lastEventReceivedAt: dbApp.last_event_received_at,
                createdAt: dbApp.created_at,
                updatedAt: dbApp.updated_at
              };
            }
          }
        } catch (err) {
          console.warn('Direct database link fetch warning:', err);
        }
      }

      // 2b. Check Cloud Entity Store in notes table if dedicated table lookup did not match
      if (!link) {
        try {
          const { data: cloudNotes } = await supabase
            .from('notes')
            .select('*')
            .eq('type', 'uvl_tracking_link')
            .contains('tags', [cleanSlug.toLowerCase()]);

          if (cloudNotes && cloudNotes.length > 0) {
            link = JSON.parse(cloudNotes[0].content);
          }
        } catch {}
      }

      // Check all cloud tracking links if tag filter missed
      if (!link) {
        try {
          const { data: allCloudTrackNotes } = await supabase
            .from('notes')
            .select('*')
            .eq('type', 'uvl_tracking_link')
            .limit(100);

          if (allCloudTrackNotes && allCloudTrackNotes.length > 0) {
            const allLinks: UVLTrackingLink[] = allCloudTrackNotes
              .map(n => {
                try {
                  return JSON.parse(n.content);
                } catch {
                  return null;
                }
              })
              .filter(Boolean);
            link = allLinks.find(
              l => l.slug.toLowerCase() === cleanSlug.toLowerCase() || l.id === cleanSlug
            );
          }
        } catch {}
      }

      // Check cloud campaigns if cleanSlug matches a campaign name or utmCampaign
      if (!link) {
        try {
          const { data: allCampNotes } = await supabase
            .from('notes')
            .select('*')
            .eq('type', 'uvl_campaign')
            .limit(50);

          if (allCampNotes && allCampNotes.length > 0) {
            const allCamps: UVLCampaign[] = allCampNotes
              .map(n => {
                try {
                  return JSON.parse(n.content);
                } catch {
                  return null;
                }
              })
              .filter(Boolean);
            const matchedCamp = allCamps.find(
              c =>
                (c.utmCampaign && c.utmCampaign.toLowerCase() === cleanSlug.toLowerCase()) ||
                c.id === cleanSlug ||
                c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanSlug.toLowerCase()
            );

            if (matchedCamp) {
              const fallback = 'https://app.ziggers.in';
              link = {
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
        } catch {}
      }

      // Hydrate app from cloud / SQL if not present in memory
      if (link && !app && link.appId) {
        try {
          const { data: dbApp } = await supabase
            .from('campaign_apps')
            .select('*')
            .eq('id', link.appId)
            .maybeSingle();

          if (dbApp) {
            app = {
              id: dbApp.id,
              workspaceId: dbApp.workspace_id,
              name: dbApp.name,
              platform: dbApp.platform,
              androidPackageName: dbApp.android_package_name,
              iosBundleId: dbApp.ios_bundle_id,
              playStoreUrl: dbApp.play_store_url,
              appStoreUrl: dbApp.app_store_url,
              webFallbackUrl: dbApp.web_fallback_url,
              approvedDeepLinkRoutes: dbApp.approved_deep_link_routes || [],
              approvedDomains: dbApp.approved_domains || [],
              environment: dbApp.environment,
              publishableClientKey: dbApp.publishable_client_key,
              serverSecretKey: dbApp.server_secret_key,
              integrationStatus: dbApp.integration_status,
              lastEventReceivedAt: dbApp.last_event_received_at,
              createdAt: dbApp.created_at,
              updatedAt: dbApp.updated_at
            };
          } else {
            const { data: appNote } = await supabase
              .from('notes')
              .select('*')
              .eq('id', link.appId)
              .maybeSingle();
            if (appNote) {
              app = JSON.parse(appNote.content);
            }
          }
        } catch {}
      }

      if (!link) {
        return {
          redirectUrl: '',
          attributionToken: '',
          error: 'not_found'
        };
      }

      // Count prior clicks for click-cap enforcement & sequential rotation
      const localClickCount = clickEventsRef.current.filter(
        c => c.trackingLinkId === link!.id || (link!.slug && c.trackingLinkId?.toLowerCase() === link!.slug.toLowerCase())
      ).length;
      let existingClickCount = localClickCount;
      if (
        (typeof link.maxClicks === 'number' && link.maxClicks > 0) ||
        (link.rotatorRules?.enabled && link.rotatorRules.mode === 'sequential')
      ) {
        try {
          const [{ count: sqlCount }, { data: noteClicks }] = await Promise.all([
            supabase
              .from('campaign_clicks')
              .select('id', { count: 'exact', head: true })
              .eq('tracking_link_id', link.id),
            supabase
              .from('notes')
              .select('content')
              .eq('type', 'uvl_click_event')
              .ilike('content', `%${link.id}%`)
          ]);
          const noteCount = Array.isArray(noteClicks)
            ? noteClicks.filter(n => {
                try {
                  const p = JSON.parse(n.content);
                  return (
                    p.trackingLinkId === link!.id ||
                    (link!.slug && p.trackingLinkId?.toLowerCase() === link!.slug.toLowerCase())
                  );
                } catch {
                  return false;
                }
              }).length
            : 0;
          existingClickCount = Math.max(localClickCount, sqlCount || 0, noteCount);
        } catch {}
      }

      // Verify password gate if enabled
      let passwordVerified = true;
      if (link.passwordProtected && link.passwordHash) {
        if (!meta.passcode || !meta.passcode.trim()) {
          passwordVerified = false;
        } else {
          passwordVerified = await verifyDocumentPassword(meta.passcode.trim(), link.passwordHash);
        }
      }

      const visitorTz =
        meta.timezone ||
        (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
      const visitorLang = meta.language || (typeof navigator !== 'undefined' ? navigator.language : undefined);

      // Resolve Linkly precedence (Active -> Expiry/Cap -> Password -> Geo -> Device -> Rotator -> Fallback + UTMs + SSRF)
      const resolution = resolveLinkDestination({
        link,
        app,
        userAgent: meta.userAgent,
        country: meta.country,
        timezone: visitorTz,
        language: visitorLang,
        existingClickCount,
        incomingQuery,
        sequentialIndex: existingClickCount,
        currentOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
        currentHref: typeof window !== 'undefined' ? window.location.href : undefined,
        passwordVerified
      });

      if (resolution.error) {
        return {
          redirectUrl: '',
          attributionToken: '',
          error: resolution.error,
          expiredReason: resolution.expiredReason,
          requiresPassword: resolution.requiresPassword,
          socialPreview: link.socialPreview,
          trackingLink: scrubLink(link, resolution.error === 'password_required')
        };
      }

      const isBot = isLikelyBotOrPreview(meta.userAgent);
      const token = generateAttributionToken();
      const ipHash = hashIpAddress(meta.ip || 'anonymous_ip');
      const now = new Date().toISOString();
      const device = detectDeviceProfile(meta.userAgent || '');
      const geo = meta.country
        ? {
            country: meta.country.trim().toUpperCase(),
            countryName: meta.country.trim().toUpperCase(),
            coarseGeo: meta.country.trim().toUpperCase()
          }
        : inferCountryFromTimezoneAndLocale(visitorTz, visitorLang);

      const safeWebhook =
        link.webhookUrl && isSafePublicHttpUrl(link.webhookUrl) && !hasDangerousScheme(link.webhookUrl)
          ? normalizeHttpUrl(link.webhookUrl)
          : '';

      const clickRecord: UVLClickEvent = {
        id: 'clk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        trackingLinkId: link.id,
        campaignId: link.campaignId,
        appId: link.appId,
        attributionToken: token,
        timestamp: now,
        ipHash,
        userAgent: meta.userAgent,
        browser: device.browser,
        os: device.os,
        platform: device.platform,
        referrer: meta.referrer,
        coarseGeo: geo.coarseGeo,
        country: geo.country,
        deviceType: device.deviceType,
        rotatorVariantId: resolution.rotatorVariantId,
        rotatorVariantLabel: resolution.rotatorVariantLabel,
        redirectTargetUrl: resolution.redirectUrl,
        triggeredWebhook: Boolean(safeWebhook),
        isSuspectedBot: isBot
      };

      setClickEvents(prev => [clickRecord, ...prev]);

      // Immediate synchronous persistence to localStorage before window.location redirect unloads page
      try {
        const key = CAMPAIGNS_STORAGE_KEY + '_CLICKS';
        const raw = localStorage.getItem(key);
        const existing = raw ? JSON.parse(raw) : [];
        const nextList = [clickRecord, ...existing.filter((c: any) => c.id !== clickRecord.id)];
        localStorage.setItem(key, JSON.stringify(nextList));
        window.dispatchEvent(new CustomEvent('uvl_click_event_ingested', { detail: clickRecord }));
      } catch {}

      // Fire configured public webhook non-blocking on confirmed click
      if (safeWebhook && typeof fetch === 'function') {
        try {
          fetch(safeWebhook, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'link_click',
              slug: link.slug,
              linkId: link.id,
              campaignId: link.campaignId,
              redirectUrl: resolution.redirectUrl,
              country: geo.country,
              platform: device.platform,
              os: device.os,
              browser: device.browser,
              deviceType: device.deviceType,
              rotatorVariant: resolution.rotatorVariantLabel,
              timestamp: now
            })
          }).catch(() => {});
        } catch {}
      }

      // Durable Supabase ingestion with bounded failure handling
      try {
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
        await saveCloudEntity(clickRecord.id, 'uvl_click_event', clickRecord, [
          cleanSlug.toLowerCase(),
          clickRecord.attributionToken,
          clickRecord.campaignId
        ]);
      } catch (err) {
        console.warn('Click ingestion error, persisted via cloud entity store:', err);
        try {
          await saveCloudEntity(clickRecord.id, 'uvl_click_event', clickRecord, [
            cleanSlug.toLowerCase(),
            clickRecord.attributionToken,
            clickRecord.campaignId
          ]);
        } catch {}
      }

      // 7. Mobile deep link resolution (skip if served expired fallback)
      let deepLinkUrl: string | undefined = undefined;
      if (!resolution.isExpiredFallback && link.deepLinkEnabled && app) {
        if (link.destinationRoute && !/^https?:\/\//i.test(link.destinationRoute.trim())) {
          const route = link.destinationRoute.replace(/^\/+/, '');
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
        redirectUrl: resolution.redirectUrl,
        attributionToken: token,
        deepLinkUrl,
        trackingLink: scrubLink(link, false),
        cloakingEnabled: Boolean(link.cloakingEnabled),
        socialPreview: link.socialPreview,
        retargetingPixels: link.retargetingPixels ? sanitizePixelIds(link.retargetingPixels) : undefined,
        rotatorVariantLabel: resolution.rotatorVariantLabel,
        expiredReason: resolution.expiredReason
      };
    },
    [trackingLinks, campaignApps, campaigns, saveCloudEntity]
  );

  /**
   * Ingests a conversion / mobile app event and resolves attribution
   */
  const ingestAppEvent = useCallback(
    async (
      eventData: Omit<UVLAppEvent, 'id' | 'ingestedAt' | 'attributionConfidence' | 'attributionSource'>
    ): Promise<UVLAppEvent> => {
      const match = matchEventAttribution(eventData, clickEvents, attributionPolicy);
      const eventId = 'evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const now = new Date().toISOString();

      const newEvent: UVLAppEvent = {
        ...eventData,
        id: eventId,
        ingestedAt: now,
        attributedCampaignId: match.campaignId || eventData.attributedCampaignId,
        attributedLinkId: match.linkId || eventData.attributedLinkId,
        attributionSource: match.attributionSource,
        attributionConfidence: match.attributionConfidence
      };

      setAppEvents(prev => [newEvent, ...prev]);

      try {
        await supabase.from('campaign_app_events').insert([
          {
            id: newEvent.id,
            app_id: newEvent.appId,
            event_name: newEvent.eventName,
            environment: newEvent.environment,
            app_instance_id: newEvent.appInstanceId,
            user_id: newEvent.userId,
            occurred_at: newEvent.occurredAt,
            ingested_at: newEvent.ingestedAt,
            attribution_token: newEvent.attributionToken,
            attributed_campaign_id: newEvent.attributedCampaignId,
            attributed_link_id: newEvent.attributedLinkId,
            attribution_source: newEvent.attributionSource,
            attribution_confidence: newEvent.attributionConfidence,
            properties: newEvent.properties,
            sdk_version: newEvent.sdkVersion
          }
        ]);
        await saveCloudEntity(newEvent.id, 'uvl_app_event', newEvent, [newEvent.appId, newEvent.eventName, newEvent.attributionToken || '']);
      } catch {
        try {
          await saveCloudEntity(newEvent.id, 'uvl_app_event', newEvent, [newEvent.appId, newEvent.eventName, newEvent.attributionToken || '']);
        } catch {}
      }

      return newEvent;
    },
    [clickEvents, attributionPolicy, saveCloudEntity]
  );

  /**
   * Computes campaign metrics with strict separation of Cohort vs Event-Time modes
   */
  const getCampaignMetrics = useCallback(
    (reportingMode: 'cohort' | 'event_time', dateRange?: { start: string; end: string }): CampaignMetricsRow[] => {
      return computeCampaignMetrics(campaigns, clickEvents, appEvents, reportingMode, dateRange);
    },
    [campaigns, clickEvents, appEvents]
  );

  const updateAttributionPolicy = useCallback(
    (policy: Partial<UVLAttributionPolicy>) => {
      setAttributionPolicy(prev => ({ ...prev, ...policy }));
      sound.click();
    },
    []
  );

  return {
    // Documents
    documents,
    documentVersions,
    shareLinks,
    documentSessions,
    documentPageEvents,
    activeDocumentId,
    setActiveDocumentId,
    uploadDocument,
    updateDocument,
    uploadDocumentVersion,
    createShareLink,
    updateShareLink,
    revokeShareLink,
    deleteDocument,
    getDocumentAnalytics,
    recordDocumentSession,
    ingestDocumentHeartbeat,
    recordDocumentDownload,

    // Campaigns
    campaignApps,
    campaigns,
    trackingLinks,
    clickEvents,
    appEvents,
    attributionPolicy,
    updateAttributionPolicy,
    registerCampaignApp,
    updateCampaignApp,
    deleteCampaignApp,
    createCampaign,
    updateCampaign,
    deleteCampaign,
    createTrackingLink,
    updateTrackingLink,
    duplicateTrackingLink,
    bulkCreateTrackingLinks,
    deleteTrackingLink,
    ingestClick,
    ingestAppEvent,
    getCampaignMetrics,
    refreshAnalytics,

    // Audit
    auditLogs
  };
}
