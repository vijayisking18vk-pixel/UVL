import React, { useState, useMemo, useEffect } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  UVLTrackingLink,
  CampaignSource,
  AppPlatform,
  AppEnvironment,
  LinkCountryRedirect,
  LinkDeviceRedirects,
  LinkRotatorConfig,
  LinkUtmParams,
  LinkRetargetingPixels,
  LinkSocialPreview,
  LinkQrConfig
} from '../../types';
import {
  buildWhatsAppUrl,
  COMMON_COUNTRY_OPTIONS,
  computeLinkBreakdownAnalytics,
  hasDangerousScheme,
  isSafePublicHttpUrl,
  normalizeHttpUrl,
  parseBulkLinksCsv
} from '../../lib/linklyEngine';
import {
  generateQRCodeDataUrl,
  generateQRCodeSvg,
  generateVCardPayload
} from '../../lib/qrCodeHelper';
import {
  Flag,
  MousePointerClick,
  Eye,
  Download,
  UserPlus,
  SlidersHorizontal,
  RotateCw,
  Plus,
  Search,
  ChevronDown,
  Leaf,
  Copy,
  Check,
  QrCode,
  ExternalLink,
  Trash2,
  Activity,
  Cpu,
  Layers,
  CheckCircle2,
  X,
  Code,
  Terminal,
  HelpCircle,
  Send,
  Zap,
  Globe,
  Smartphone,
  Split,
  Shield,
  Tag,
  Folder,
  Upload,
  Pause,
  Play,
  Pencil,
  CopyPlus,
  MessageCircle,
  Sparkles,
  Contact
} from 'lucide-react';
import { sound } from '../../utils/sound';

// Android inline icon matching standard robot mark
const AndroidIcon: React.FC<{ size?: number; className?: string }> = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-1.0003s.4482-1.0003.9993-1.0003c.5516 0 .9997.4486.9997 1.0003s-.4481 1.0003-.9997 1.0003m-11.046 0c-.5511 0-.9993-.4486-.9993-1.0003s.4482-1.0003.9993-1.0003c.5516 0 .9997.4486.9997 1.0003s-.4481 1.0003-.9997 1.0003m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.4116 13.8533 8 12 8s-3.5902.4116-5.1368 1.4504L4.841 5.9474a.416.416 0 00-.5676-.1521.416.416 0 00-.1521.5676l1.9973 3.4592C2.6889 11.2057 0 14.8874 0 19.1678h24c0-4.2804-2.6889-7.9621-6.1185-9.8464" />
  </svg>
);

// Apple icon
const AppleIcon: React.FC<{ size?: number; className?: string }> = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.38c.62-.75 1.04-1.8 0.92-2.85-.9.04-2 .6-2.65 1.35-.58.67-1.09 1.74-.95 2.77.99.08 2.04-.52 2.68-1.27z" />
  </svg>
);

function createEmptyRotator(): LinkRotatorConfig {
  return {
    enabled: false,
    mode: 'weighted',
    variants: [
      { id: 'var_a', label: 'Variant A', url: '', weight: 50 },
      { id: 'var_b', label: 'Variant B', url: '', weight: 50 }
    ]
  };
}

export const CampaignsView: React.FC = () => {
  const {
    campaignApps,
    campaigns,
    trackingLinks,
    clickEvents,
    appEvents,
    registerCampaignApp,
    deleteCampaignApp,
    createCampaign,
    createTrackingLink,
    updateTrackingLink,
    duplicateTrackingLink,
    bulkCreateTrackingLinks,
    deleteCampaign,
    deleteTrackingLink,
    getCampaignMetrics,
    ingestAppEvent,
    ingestClick,
    refreshAnalytics
  } = useWorkspace();

  // Primary subnavigation tabs
  const [activeTab, setActiveTab] = useState<
    'campaigns' | 'channels' | 'projects' | 'overview' | 'conversions' | 'diagnostics'
  >('campaigns');

  // Filter Bar State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [projectDropdownOpen, setProjectDropdownOpen] = useState<boolean>(false);
  const [selectedChannel, setSelectedChannel] = useState<string>('all');
  const [channelDropdownOpen, setChannelDropdownOpen] = useState<boolean>(false);
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [folderDropdownOpen, setFolderDropdownOpen] = useState<boolean>(false);
  const [selectedPlatform, setSelectedPlatform] = useState<'all' | 'android' | 'ios'>('all');
  const [dateRange, setDateRange] = useState<'today' | '7d' | '30d' | 'all'>('all');
  const [dateDropdownOpen, setDateDropdownOpen] = useState<boolean>(false);
  const [attributionType, setAttributionType] = useState<'install' | 'cohort' | 'event_time'>('install');
  const [attributionDropdownOpen, setAttributionDropdownOpen] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'clicks' | 'installs' | 'conversion' | 'name'>('clicks');
  const [sortDropdownOpen, setSortDropdownOpen] = useState<boolean>(false);
  const [showKpiCards, setShowKpiCards] = useState<boolean>(false);
  const [mcpGuideModalOpen, setMcpGuideModalOpen] = useState<boolean>(false);
  const [mcpModalTab, setMcpModalTab] = useState<'explanation' | 'mcp' | 'snippet' | 'tester'>('explanation');
  const [testSlugInput, setTestSlugInput] = useState<string>('');
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const [testIsLoading, setTestIsLoading] = useState<boolean>(false);

  // Sync state
  const [lastSyncedTime, setLastSyncedTime] = useState<string>('02:59 PM');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Quick URL Shortener Bar state
  const [quickDestUrl, setQuickDestUrl] = useState<string>('');
  const [quickAlias, setQuickAlias] = useState<string>('');
  const [quickShortening, setQuickShortening] = useState<boolean>(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickCreatedUrl, setQuickCreatedUrl] = useState<string | null>(null);

  // Modals
  const [linkStudioModalOpen, setLinkStudioModalOpen] = useState<boolean>(false);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [studioTab, setStudioTab] = useState<'destination' | 'routing' | 'pixels' | 'security' | 'qr'>('destination');
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioSaving, setStudioSaving] = useState<boolean>(false);

  const [createCampaignModalOpen, setCreateCampaignModalOpen] = useState<boolean>(false);
  const [createAppModalOpen, setCreateAppModalOpen] = useState<boolean>(false);
  const [bulkModalOpen, setBulkModalOpen] = useState<boolean>(false);
  const [simModalOpen, setSimModalOpen] = useState<boolean>(false);

  // Standalone QR modal state (PNG + SVG)
  const [qrModalState, setQrModalState] = useState<{
    title: string;
    targetUrl: string;
    pngDataUrl: string;
    svgMarkup: string;
  } | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Form State: Register App / Project
  const [appName, setAppName] = useState<string>('');
  const [appPlatform, setAppPlatform] = useState<AppPlatform>('flutter');
  const [appPkg, setAppPkg] = useState<string>('com.loop.student');
  const [appBundle, setAppBundle] = useState<string>('com.loop.student');
  const [appWebFallback, setAppWebFallback] = useState<string>('https://app.ziggers.in');
  const [appEnv, setAppEnv] = useState<AppEnvironment>('production');

  // Form State: Campaign
  const [campName, setCampName] = useState<string>('');
  const [campAppId, setCampAppId] = useState<string>('');
  const [campSource, setCampSource] = useState<CampaignSource>('instagram');
  const [campMedium, setCampMedium] = useState<string>('cpc');
  const [campSpend, setCampSpend] = useState<number>(5000);
  const [campUtmCampaign, setCampUtmCampaign] = useState<string>('');

  // Form State: 5-Tab Linkly Studio
  const [linkTitle, setLinkTitle] = useState<string>('');
  const [linkCampaignId, setLinkCampaignId] = useState<string>('');
  const [linkAppId, setLinkAppId] = useState<string>('');
  const [linkCustomSlug, setLinkCustomSlug] = useState<string>('');
  const [linkDestUrl, setLinkDestUrl] = useState<string>('');
  const [linkCustomDomain, setLinkCustomDomain] = useState<string>('');
  const [linkFolder, setLinkFolder] = useState<string>('General');
  const [linkTagsRaw, setLinkTagsRaw] = useState<string>('');
  const [linkDeepLink, setLinkDeepLink] = useState<boolean>(true);
  const [linkUtms, setLinkUtms] = useState<LinkUtmParams>({});
  const [linkCountryRedirects, setLinkCountryRedirects] = useState<LinkCountryRedirect[]>([]);
  const [newCountryCode, setNewCountryCode] = useState<string>('IN');
  const [newCountryUrl, setNewCountryUrl] = useState<string>('');
  const [linkDeviceRedirects, setLinkDeviceRedirects] = useState<LinkDeviceRedirects>({});
  const [linkRotator, setLinkRotator] = useState<LinkRotatorConfig>(createEmptyRotator());
  const [waPhone, setWaPhone] = useState<string>('');
  const [waMessage, setWaMessage] = useState<string>('');
  const [linkPixels, setLinkPixels] = useState<LinkRetargetingPixels>({});
  const [linkWebhookUrl, setLinkWebhookUrl] = useState<string>('');
  const [linkPasscode, setLinkPasscode] = useState<string>('');
  const [linkHasExistingPassword, setLinkHasExistingPassword] = useState<boolean>(false);
  const [linkClearPassword, setLinkClearPassword] = useState<boolean>(false);
  const [linkMaxClicks, setLinkMaxClicks] = useState<string>('');
  const [linkExpiresAt, setLinkExpiresAt] = useState<string>('');
  const [linkExpiredRedirectUrl, setLinkExpiredRedirectUrl] = useState<string>('');
  const [linkCloakingEnabled, setLinkCloakingEnabled] = useState<boolean>(false);
  const [linkSocialPreview, setLinkSocialPreview] = useState<LinkSocialPreview>({});
  const [linkQrConfig, setLinkQrConfig] = useState<LinkQrConfig>({
    fgColor: '#111111',
    bgColor: '#FFFFFF',
    style: 'square'
  });

  // QR Studio vCard & Preview state
  const [qrMode, setQrMode] = useState<'link' | 'vcard'>('link');
  const [vcardName, setVcardName] = useState<string>('');
  const [vcardOrg, setVcardOrg] = useState<string>('');
  const [vcardTitle, setVcardTitle] = useState<string>('');
  const [vcardPhone, setVcardPhone] = useState<string>('');
  const [vcardEmail, setVcardEmail] = useState<string>('');
  const [vcardWebsite, setVcardWebsite] = useState<string>('');
  const [studioQrPreviewPng, setStudioQrPreviewPng] = useState<string>('');
  const [studioQrPreviewSvg, setStudioQrPreviewSvg] = useState<string>('');

  // Bulk CSV Import state
  const [bulkCsvText, setBulkCsvText] = useState<string>('');
  const [bulkAppId, setBulkAppId] = useState<string>('');
  const [bulkCampId, setBulkCampId] = useState<string>('');
  const [bulkStatusMsg, setBulkStatusMsg] = useState<string | null>(null);
  const [bulkImporting, setBulkImporting] = useState<boolean>(false);

  // Simulation form
  const [simEventName, setSimEventName] = useState<string>('first_open');
  const [simAppId, setSimAppId] = useState<string>('');
  const [simToken, setSimToken] = useState<string>('');

  // 5-character clean alphanumeric campaign code generator (e.g. WPkAs)
  const generateCampaignCode = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let res = '';
    for (let i = 0; i < 5; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
    return res;
  };

  // Ensure valid Project & Campaign exist cleanly without hardcoded dummy foreign keys
  const ensureProjectAndCampaign = async (preferredAppId?: string, preferredCampId?: string) => {
    let resolvedAppId = preferredAppId && preferredAppId !== 'app_default' ? preferredAppId : (campaignApps[0]?.id || '');
    let resolvedApp = campaignApps.find(a => a.id === resolvedAppId);
    if (!resolvedApp) {
      resolvedApp = await registerCampaignApp({
        name: 'DaaS.media HQ Workspace',
        platform: 'web_pwa',
        webFallbackUrl: window.location.origin,
        environment: 'production'
      });
      resolvedAppId = resolvedApp.id;
    }

    let resolvedCampId = preferredCampId && preferredCampId !== 'cmp_default' ? preferredCampId : '';
    let resolvedCamp =
      campaigns.find(c => c.id === resolvedCampId) ||
      campaigns.find(c => c.appId === resolvedAppId) ||
      campaigns[0];

    if (!resolvedCamp) {
      resolvedCamp = await createCampaign({
        workspaceId: 'default',
        appId: resolvedAppId,
        name: 'General Links',
        source: 'custom',
        medium: 'link',
        status: 'active',
        spend: 0,
        currency: 'INR',
        reportingPeriod: 'all',
        utmCampaign: 'general_links'
      });
    }

    return {
      appId: resolvedAppId,
      app: resolvedApp,
      campaignId: resolvedCamp.id
    };
  };

  const resetStudioFields = (targetAppId: string, targetCampId: string, prefillDestUrl: string) => {
    setEditingLinkId(null);
    setStudioTab('destination');
    setStudioError(null);
    setLinkAppId(targetAppId);
    setLinkCampaignId(targetCampId);
    setLinkCustomSlug(generateCampaignCode());
    setLinkDestUrl(prefillDestUrl);
    setLinkTitle('');
    setLinkCustomDomain('');
    setLinkFolder('General');
    setLinkTagsRaw('');
    setLinkDeepLink(true);
    setLinkUtms({});
    setLinkCountryRedirects([]);
    setNewCountryCode('IN');
    setNewCountryUrl('');
    setLinkDeviceRedirects({});
    setLinkRotator(createEmptyRotator());
    setWaPhone('');
    setWaMessage('');
    setLinkPixels({});
    setLinkWebhookUrl('');
    setLinkPasscode('');
    setLinkHasExistingPassword(false);
    setLinkClearPassword(false);
    setLinkMaxClicks('');
    setLinkExpiresAt('');
    setLinkExpiredRedirectUrl('');
    setLinkCloakingEnabled(false);
    setLinkSocialPreview({});
    setLinkQrConfig({ fgColor: '#111111', bgColor: '#FFFFFF', style: 'square' });
    setQrMode('link');
  };

  const handleOpenCreateLinkModal = (
    preselectedAppId?: string,
    preselectedCampId?: string,
    prefillDestinationUrl?: string
  ) => {
    sound.click();
    const targetApp = preselectedAppId || (selectedProjectId !== 'all' ? selectedProjectId : campaignApps[0]?.id || '');
    const appObj = campaignApps.find(a => a.id === targetApp);
    const targetCamp =
      preselectedCampId || campaigns.find(c => c.appId === targetApp)?.id || campaigns[0]?.id || '';
    const defaultDest = prefillDestinationUrl || appObj?.webFallbackUrl || 'https://app.ziggers.in';
    resetStudioFields(targetApp, targetCamp, defaultDest);
    setLinkStudioModalOpen(true);
  };

  const handleOpenEditLinkModal = (link: UVLTrackingLink) => {
    sound.click();
    setEditingLinkId(link.id);
    setStudioTab('destination');
    setStudioError(null);
    setLinkAppId(link.appId);
    setLinkCampaignId(link.campaignId);
    setLinkCustomSlug(link.slug);
    setLinkDestUrl(link.destinationRoute && /^https?:\/\//i.test(link.destinationRoute) ? link.destinationRoute : link.webFallbackUrl || '');
    setLinkTitle(link.title || '');
    setLinkCustomDomain(link.customDomain || '');
    setLinkFolder(link.folder || 'General');
    setLinkTagsRaw((link.tags || []).join(', '));
    setLinkDeepLink(Boolean(link.deepLinkEnabled));
    setLinkUtms(link.utmParams || {});
    setLinkCountryRedirects(link.countryRedirects || []);
    setLinkDeviceRedirects(link.deviceRedirects || {});
    setLinkRotator(link.rotatorRules || createEmptyRotator());
    setWaPhone(link.rotatorRules?.whatsappNumber || '');
    setWaMessage(link.rotatorRules?.whatsappMessage || '');
    setLinkPixels(link.retargetingPixels || {});
    setLinkWebhookUrl(link.webhookUrl || '');
    setLinkPasscode('');
    setLinkHasExistingPassword(Boolean(link.passwordProtected));
    setLinkClearPassword(false);
    setLinkMaxClicks(typeof link.maxClicks === 'number' && link.maxClicks > 0 ? String(link.maxClicks) : '');
    setLinkExpiresAt(link.expiresAt ? link.expiresAt.slice(0, 16) : '');
    setLinkExpiredRedirectUrl(link.expiredRedirectUrl || '');
    setLinkCloakingEnabled(Boolean(link.cloakingEnabled));
    setLinkSocialPreview(link.socialPreview || {});
    setLinkQrConfig(link.qrConfig || { fgColor: '#111111', bgColor: '#FFFFFF', style: 'square' });
    setQrMode('link');
    setLinkStudioModalOpen(true);
  };

  // Consume QR URL handoff from DocScanner Studio
  useEffect(() => {
    try {
      const pendingUrl = sessionStorage.getItem('UVL_PENDING_LINKLY_URL');
      if (pendingUrl && pendingUrl.trim().length > 0) {
        sessionStorage.removeItem('UVL_PENDING_LINKLY_URL');
        const targetApp = selectedProjectId !== 'all' ? selectedProjectId : campaignApps[0]?.id || '';
        const targetCamp = campaigns.find(c => c.appId === targetApp)?.id || campaigns[0]?.id || '';
        resetStudioFields(targetApp, targetCamp, pendingUrl.trim());
        setLinkTitle('QR Scan Redirect');
        setLinkStudioModalOpen(true);
      }
    } catch {}
  }, []);

  // Live QR preview generator inside Tab 5 of Link Studio
  useEffect(() => {
    if (!linkStudioModalOpen) return;
    let active = true;
    const codeVal = (linkCustomSlug.trim() || 'WPkAs').replace(/^\/+|\/+$/g, '');
    const activeProj = campaignApps.find(a => a.id === linkAppId);
    const domainBase = linkCustomDomain.trim()
      ? normalizeHttpUrl(linkCustomDomain.trim()).replace(/\/+$/, '')
      : (activeProj?.webFallbackUrl || window.location.origin).replace(/\/+$/, '');
    const payload =
      qrMode === 'vcard'
        ? generateVCardPayload({
            fullName: vcardName || linkTitle || 'Contact',
            organization: vcardOrg,
            title: vcardTitle,
            phone: vcardPhone,
            email: vcardEmail,
            website: vcardWebsite || `${domainBase}/?c=${codeVal}`
          })
        : `${domainBase}/?c=${codeVal}`;

    Promise.all([
      generateQRCodeDataUrl(payload, linkQrConfig),
      generateQRCodeSvg(payload, linkQrConfig)
    ]).then(([png, svg]) => {
      if (!active) return;
      setStudioQrPreviewPng(png);
      setStudioQrPreviewSvg(svg);
    });

    return () => {
      active = false;
    };
  }, [
    linkStudioModalOpen,
    qrMode,
    linkCustomSlug,
    linkCustomDomain,
    linkAppId,
    linkTitle,
    linkQrConfig,
    vcardName,
    vcardOrg,
    vcardTitle,
    vcardPhone,
    vcardEmail,
    vcardWebsite,
    campaignApps
  ]);

  // Reporting mode mapping
  const reportingMode = attributionType === 'event_time' ? 'event_time' : 'cohort';
  const campaignMetrics = useMemo(() => {
    return getCampaignMetrics(reportingMode);
  }, [reportingMode, getCampaignMetrics]);

  // Helper to check if timestamp falls within the selected dateRange
  const isWithinDateRange = (timestamp?: string) => {
    if (!timestamp || dateRange === 'all') return true;
    const t = new Date(timestamp).getTime();
    if (isNaN(t)) return true;
    const now = Date.now();
    if (dateRange === 'today') {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      return t >= startOfToday.getTime();
    }
    if (dateRange === '7d') return t >= now - 7 * 24 * 60 * 60 * 1000;
    if (dateRange === '30d') return t >= now - 30 * 24 * 60 * 60 * 1000;
    return true;
  };

  // Helper to check if click / event matches selectedPlatform
  const isMatchingPlatform = (item: { platform?: string; os?: string; userAgent?: string }) => {
    if (selectedPlatform === 'all') return true;
    const p = (item.platform || '').toLowerCase();
    const os = (item.os || '').toLowerCase();
    const ua = (item.userAgent || '').toLowerCase();
    if (selectedPlatform === 'android') {
      return p === 'android' || os === 'android' || ua.includes('android');
    }
    if (selectedPlatform === 'ios') {
      return p === 'ios' || os === 'ios' || ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod');
    }
    return true;
  };

  const availableFolders = useMemo(() => {
    const set = new Set<string>(['General']);
    trackingLinks.forEach(l => {
      if (l.folder && l.folder.trim()) set.add(l.folder.trim());
    });
    return ['all', ...Array.from(set)];
  }, [trackingLinks]);

  const filteredRelevantClicks = useMemo(() => {
    return clickEvents.filter(c => {
      if (selectedProjectId !== 'all') {
        const linkAppId =
          c.appId ||
          trackingLinks.find(l => l.id === c.trackingLinkId)?.appId ||
          campaigns.find(cmp => cmp.id === c.campaignId)?.appId;
        if (linkAppId && linkAppId !== selectedProjectId) return false;
      }
      if (!isWithinDateRange(c.timestamp)) return false;
      if (!isMatchingPlatform(c)) return false;
      return true;
    });
  }, [clickEvents, trackingLinks, campaigns, selectedProjectId, dateRange, selectedPlatform]);

  // Aggregate totals with project, date, and platform filtering across all campaign & standalone clicks
  const totals = useMemo(() => {
    const rawClicks = filteredRelevantClicks.length;
    const suspectedBots = filteredRelevantClicks.filter(c => c.isSuspectedBot).length;
    const filteredClicks = rawClicks - suspectedBots;
    const uniqueClicks = new Set(filteredRelevantClicks.filter(c => !c.isSuspectedBot).map(c => c.ipHash)).size;

    const relevantEvents = appEvents.filter(e => {
      if (selectedProjectId !== 'all' && e.appId !== selectedProjectId) return false;
      if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
      return true;
    });

    const firstOpens = relevantEvents.filter(e => e.eventName === 'first_open').length;
    const signups = relevantEvents.filter(e => e.eventName === 'signup_completed').length;
    const verifiedConversions = relevantEvents.filter(
      e => e.eventName === 'purchase_completed' || e.eventName === 'kyc_verified'
    ).length;

    const relevantCampaigns =
      selectedProjectId === 'all' ? campaigns : campaigns.filter(c => c.appId === selectedProjectId);
    const totalSpend = relevantCampaigns.reduce((acc, c) => acc + (c.spend || 0), 0);
    const overallConversionRate = filteredClicks > 0 ? ((firstOpens / filteredClicks) * 100).toFixed(1) : '0.0';

    return {
      rawClicks,
      filteredClicks,
      suspectedBots,
      uniqueClicks,
      firstOpens,
      signups,
      verifiedConversions,
      totalSpend,
      overallConversionRate
    };
  }, [filteredRelevantClicks, appEvents, campaigns, selectedProjectId, dateRange]);

  const overviewAnalytics = useMemo(() => {
    return computeLinkBreakdownAnalytics(filteredRelevantClicks, 14);
  }, [filteredRelevantClicks]);

  // Handle Sync Refresh
  const handleRefresh = async () => {
    sound.click();
    setIsSyncing(true);
    if (refreshAnalytics) {
      await refreshAnalytics();
    }
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const formattedHours = (hours % 12 || 12).toString().padStart(2, '0');
    setLastSyncedTime(`${formattedHours}:${minutes} ${ampm}`);
    setTimeout(() => {
      setIsSyncing(false);
    }, 400);
  };

  // Copy tracking link URL to clipboard
  const handleCopyLink = (urlOrText: string) => {
    sound.click();
    navigator.clipboard.writeText(urlOrText);
    setCopiedSlug(urlOrText);
    setTimeout(() => setCopiedSlug(null), 2500);
  };

  // Open standalone QR Studio preview modal for any link row
  const handleOpenRowQrModal = async (title: string, trackedUrl: string, qrConfig?: LinkQrConfig, cachedPng?: string) => {
    sound.click();
    const [pngDataUrl, svgMarkup] = await Promise.all([
      qrConfig ? generateQRCodeDataUrl(trackedUrl, qrConfig) : Promise.resolve(cachedPng || ''),
      generateQRCodeSvg(trackedUrl, qrConfig)
    ]);
    const finalPng = pngDataUrl || (await generateQRCodeDataUrl(trackedUrl, qrConfig));
    setQrModalState({
      title,
      targetUrl: trackedUrl,
      pngDataUrl: finalPng,
      svgMarkup
    });
  };

  const downloadSvgFile = (svgContent: string, fileName: string) => {
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Quick Shorten submit
  const handleQuickShortenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    setQuickCreatedUrl(null);
    const raw = quickDestUrl.trim();
    if (!raw) {
      setQuickError('Enter a destination URL.');
      return;
    }
    if (hasDangerousScheme(raw) || !isSafePublicHttpUrl(raw)) {
      setQuickError('Invalid or unsafe URL. Private/loopback hosts and script schemes are blocked.');
      return;
    }

    setQuickShortening(true);
    try {
      const normalized = normalizeHttpUrl(raw);
      const { appId, campaignId } = await ensureProjectAndCampaign(
        selectedProjectId !== 'all' ? selectedProjectId : undefined,
        undefined
      );
      let titleGuess = 'Quick Link';
      try {
        titleGuess = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {}

      const created = await createTrackingLink({
        campaignId,
        appId,
        title: titleGuess,
        customSlug: quickAlias.trim() || undefined,
        destinationRoute: normalized,
        webFallbackUrl: normalized,
        deepLinkEnabled: false,
        folder: selectedFolder !== 'all' ? selectedFolder : 'General',
        isActive: true
      });

      const liveShortUrl = `${window.location.origin}/?c=${created.slug}`;
      try {
        await navigator.clipboard.writeText(liveShortUrl);
        setCopiedSlug(liveShortUrl);
        setTimeout(() => setCopiedSlug(null), 2500);
      } catch {}
      setQuickCreatedUrl(liveShortUrl);
      setQuickDestUrl('');
      setQuickAlias('');
      sound.patchStamp();
    } catch (err: any) {
      setQuickError(err?.message || 'Failed to create short link.');
    } finally {
      setQuickShortening(false);
    }
  };

  // Delete Project (App / Website) handler
  const handleDeleteProject = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete project "${name}"?\nAssociated tracking links and campaigns will be affected.`)) {
      sound.click();
      await deleteCampaignApp(id);
      if (selectedProjectId === id) setSelectedProjectId('all');
    }
  };

  // Delete Campaign handler
  const handleDeleteCampaign = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete campaign "${name}"?\nThis will permanently remove the campaign and all associated tracking links.`)) {
      sound.click();
      await deleteCampaign(id);
    }
  };

  // Delete Tracking Link handler
  const handleDeleteTrackingLink = async (id: string, title: string) => {
    if (window.confirm(`Are you sure you want to delete tracking link "${title}"?`)) {
      sound.click();
      await deleteTrackingLink(id);
    }
  };

  // Duplicate Tracking Link handler
  const handleDuplicateTrackingLink = async (id: string) => {
    sound.click();
    await duplicateTrackingLink(id);
  };

  // Toggle Active / Paused state
  const handleToggleLinkActive = async (link: UVLTrackingLink) => {
    sound.click();
    await updateTrackingLink(link.id, { isActive: !link.isActive });
  };

  // Create Project (App / Website) Submit
  const handleCreateAppSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let normalizedUrl = appWebFallback.trim() || 'https://app.ziggers.in';
    if (!/^[a-zA-Z]+:\/\//.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }
    const created = await registerCampaignApp({
      name: appName.trim() || 'Ziggers App',
      platform: appPlatform,
      androidPackageName: appPkg.trim() || undefined,
      iosBundleId: appBundle.trim() || undefined,
      webFallbackUrl: normalizedUrl,
      environment: appEnv
    });
    setCreateAppModalOpen(false);
    setAppName('');
    setAppWebFallback('https://app.ziggers.in');
    setSelectedProjectId(created.id);
  };

  // Create Campaign Submit
  const handleCreateCampaignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { appId } = await ensureProjectAndCampaign(
      campAppId || (selectedProjectId !== 'all' ? selectedProjectId : undefined),
      undefined
    );
    await createCampaign({
      workspaceId: 'default',
      appId,
      name: campName,
      source: campSource,
      medium: campMedium,
      status: 'active',
      spend: campSpend,
      currency: 'INR',
      reportingPeriod: 'all',
      utmCampaign: campUtmCampaign || campName.toLowerCase().replace(/\s+/g, '_')
    });
    setCreateCampaignModalOpen(false);
    setCampName('');
  };

  // Create / Update Tracking Link Submit from 5-Tab Studio
  const handleSaveLinkStudioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudioError(null);

    const rawDest = linkDestUrl.trim();
    if (!rawDest) {
      setStudioError('Destination URL is required.');
      setStudioTab('destination');
      return;
    }

    const normalizedDest = normalizeHttpUrl(rawDest);
    const cleanedVariants = linkRotator.variants.filter(v => v.url.trim().length > 0).map(v => ({
      ...v,
      url: normalizeHttpUrl(v.url)
    }));

    const finalRotator: LinkRotatorConfig | undefined = linkRotator.enabled || waPhone.trim()
      ? {
          enabled: linkRotator.enabled,
          mode: linkRotator.mode,
          whatsappNumber: waPhone.trim() || undefined,
          whatsappMessage: waMessage.trim() || undefined,
          variants: cleanedVariants
        }
      : undefined;

    const tags = linkTagsRaw
      .split(',')
      .map(t => t.trim())
      .filter(Boolean);

    const maxClicksParsed = linkMaxClicks.trim() ? parseInt(linkMaxClicks.trim(), 10) : undefined;
    const slugClean = linkCustomSlug.trim().replace(/^\/+|\/+$/g, '') || generateCampaignCode();

    setStudioSaving(true);
    try {
      const { appId, campaignId } = await ensureProjectAndCampaign(linkAppId, linkCampaignId);

      const commonPayload: Omit<UVLTrackingLink, 'id' | 'slug' | 'auditHistory' | 'createdAt'> = {
        campaignId,
        appId,
        title: linkTitle.trim() || `Link ${slugClean}`,
        destinationRoute: normalizedDest,
        webFallbackUrl: normalizedDest,
        deepLinkEnabled: linkDeepLink,
        isActive: true,
        customDomain: linkCustomDomain.trim() || undefined,
        folder: linkFolder.trim() || 'General',
        tags: tags.length > 0 ? tags : undefined,
        countryRedirects: linkCountryRedirects.filter(cr => cr.url.trim().length > 0).map(cr => ({
          ...cr,
          url: normalizeHttpUrl(cr.url)
        })),
        deviceRedirects: Object.values(linkDeviceRedirects).some(Boolean)
          ? {
              ios: linkDeviceRedirects.ios?.trim() ? normalizeHttpUrl(linkDeviceRedirects.ios) : undefined,
              android: linkDeviceRedirects.android?.trim() ? normalizeHttpUrl(linkDeviceRedirects.android) : undefined,
              desktop: linkDeviceRedirects.desktop?.trim() ? normalizeHttpUrl(linkDeviceRedirects.desktop) : undefined,
              macos: linkDeviceRedirects.macos?.trim() ? normalizeHttpUrl(linkDeviceRedirects.macos) : undefined,
              windows: linkDeviceRedirects.windows?.trim() ? normalizeHttpUrl(linkDeviceRedirects.windows) : undefined,
              linux: linkDeviceRedirects.linux?.trim() ? normalizeHttpUrl(linkDeviceRedirects.linux) : undefined
            }
          : undefined,
        rotatorRules: finalRotator,
        utmParams: Object.values(linkUtms).some(Boolean) ? linkUtms : undefined,
        retargetingPixels: linkPixels,
        webhookUrl: linkWebhookUrl.trim() ? normalizeHttpUrl(linkWebhookUrl) : undefined,
        maxClicks: maxClicksParsed && !isNaN(maxClicksParsed) && maxClicksParsed > 0 ? maxClicksParsed : undefined,
        expiresAt: linkExpiresAt.trim() ? new Date(linkExpiresAt.trim()).toISOString() : undefined,
        expiredRedirectUrl: linkExpiredRedirectUrl.trim() ? normalizeHttpUrl(linkExpiredRedirectUrl) : undefined,
        cloakingEnabled: linkCloakingEnabled,
        socialPreview: Object.values(linkSocialPreview).some(Boolean) ? linkSocialPreview : undefined,
        qrConfig: linkQrConfig
      };

      if (editingLinkId) {
        const updatePayload: Partial<UVLTrackingLink> & { newPassword?: string } = {
          ...commonPayload,
          slug: slugClean
        };
        if (linkClearPassword) {
          updatePayload.newPassword = '';
        } else if (linkPasscode.trim().length > 0) {
          updatePayload.newPassword = linkPasscode.trim();
        }
        await updateTrackingLink(editingLinkId, updatePayload);
      } else {
        await createTrackingLink({
          ...commonPayload,
          customSlug: slugClean,
          password: linkPasscode.trim() || undefined
        });
      }

      setLinkStudioModalOpen(false);
      sound.patchStamp();
    } catch (err: any) {
      setStudioError(err?.message || 'Validation failed while saving tracking link.');
    } finally {
      setStudioSaving(false);
    }
  };

  // Parsed Bulk CSV rows memo
  const parsedBulkRows = useMemo(() => {
    if (!bulkCsvText.trim()) return [];
    return parseBulkLinksCsv(bulkCsvText);
  }, [bulkCsvText]);

  const handleBulkImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedBulkRows.length === 0) return;
    setBulkImporting(true);
    setBulkStatusMsg(null);
    try {
      const { appId, campaignId } = await ensureProjectAndCampaign(
        bulkAppId || (selectedProjectId !== 'all' ? selectedProjectId : undefined),
        bulkCampId || undefined
      );
      const res = await bulkCreateTrackingLinks(parsedBulkRows, appId, campaignId);
      setBulkStatusMsg(`Imported ${res.created.length} link(s)${res.skipped > 0 ? `, skipped ${res.skipped} invalid row(s)` : ''}.`);
      if (res.created.length > 0) {
        sound.patchStamp();
      }
    } catch (err: any) {
      setBulkStatusMsg(`Error: ${err?.message || 'Bulk import failed'}`);
    } finally {
      setBulkImporting(false);
    }
  };

  // Simulate Event Submit
  const handleSimulateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const { appId } = await ensureProjectAndCampaign(simAppId || undefined, undefined);

    await ingestAppEvent({
      appId,
      eventName: simEventName,
      environment: 'production',
      appInstanceId: 'inst_' + Math.random().toString(36).substring(2, 8),
      attributionToken: simToken.trim() || undefined,
      occurredAt: new Date().toISOString(),
      properties: { simulated: true },
      sdkVersion: '1.0.0'
    });

    sound.patchStamp();
    setSimModalOpen(false);
    setSimToken('');
  };

  // Build unified table rows strictly from real user data (preserving Test 21 exact click calculation)
  const tableRows = useMemo(() => {
    const rows: Array<{
      id: string;
      campaignId?: string;
      campaignName?: string;
      linkId?: string;
      linkObj?: UVLTrackingLink;
      slug?: string;
      isOrganic?: boolean;
      isActive?: boolean;
      folder?: string;
      tags?: string[];
      name: string;
      content: string;
      trackedUrl?: string;
      brandedUrl?: string;
      destinationUrl?: string;
      clicks: string | number;
      impressions: string | number;
      installs: string | number;
      signups: string | number;
      conversion: string;
      revenue: string;
      source?: string;
      platform?: string;
      qrCodeDataUrl?: string;
    }> = [];

    const relevantCampaigns =
      selectedProjectId === 'all' ? campaigns : campaigns.filter(c => c.appId === selectedProjectId);

    const organicOpens = appEvents.filter(e => !e.attributedCampaignId && e.eventName === 'first_open').length;
    const organicSignups = appEvents.filter(e => !e.attributedCampaignId && e.eventName === 'signup_completed').length;
    if (organicOpens > 0 || organicSignups > 0) {
      rows.push({
        id: 'row_organic',
        isOrganic: true,
        isActive: true,
        name: 'Organic users',
        content: '',
        clicks: 'N/A',
        impressions: 'N/A',
        installs: organicOpens,
        signups: organicSignups,
        conversion: '—',
        revenue: '-',
        source: 'organic'
      });
    }

    for (const camp of relevantCampaigns) {
      const campLinks = trackingLinks.filter(l => l.campaignId === camp.id);
      const matchedApp = campaignApps.find(a => a.id === camp.appId);
      const projectBaseUrl = (matchedApp?.webFallbackUrl || window.location.origin).replace(/\/+$/, '');

      if (campLinks.length === 0) {
        const defaultCode = camp.utmCampaign || camp.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const defaultTrackingUrl = `${projectBaseUrl}/?c=${defaultCode}`;
        const campClicks = clickEvents.filter(c => {
          if (!isWithinDateRange(c.timestamp)) return false;
          if (!isMatchingPlatform(c)) return false;
          return c.campaignId === camp.id;
        });
        const campClickCount = campClicks.length;
        const campOpens = appEvents.filter(e => {
          if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
          const tokenMatch = e.attributionToken && campClicks.some(c => c.attributionToken === e.attributionToken);
          return (tokenMatch || e.attributedCampaignId === camp.id) && e.eventName === 'first_open';
        });
        const campSignups = appEvents.filter(e => {
          if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
          const tokenMatch = e.attributionToken && campClicks.some(c => c.attributionToken === e.attributionToken);
          return (tokenMatch || e.attributedCampaignId === camp.id) && e.eventName === 'signup_completed';
        });
        const iCount = campOpens.length;
        const sCount = campSignups.length;
        const conv = campClickCount > 0 ? `${((iCount / campClickCount) * 100).toFixed(1)}%` : '0.0%';

        const defaultTrackedRedirect = `${window.location.origin}/?c=${defaultCode}`;
        rows.push({
          id: `cmp_${camp.id}`,
          campaignId: camp.id,
          campaignName: camp.name,
          isActive: camp.status === 'active',
          folder: 'General',
          name: camp.name,
          content: defaultTrackingUrl,
          trackedUrl: defaultTrackedRedirect,
          destinationUrl: projectBaseUrl,
          clicks: campClickCount,
          impressions: '-',
          installs: iCount,
          signups: sCount,
          conversion: conv,
          revenue: '-',
          source: camp.source
        });
      } else {
        for (const link of campLinks) {
          const linkApp = campaignApps.find(a => a.id === link.appId) || matchedApp;
          const linkBaseUrl = (link.webFallbackUrl || linkApp?.webFallbackUrl || window.location.origin).replace(/\/+$/, '');
          const canonicalUrl = `${linkBaseUrl}/?c=${link.slug}`;
          const linkClicks = clickEvents.filter(c => {
            if (!isWithinDateRange(c.timestamp)) return false;
            if (!isMatchingPlatform(c)) return false;
            const idMatch = c.trackingLinkId === link.id;
            const slugMatch =
              !!link.slug &&
              (c.trackingLinkId?.toLowerCase() === link.slug.toLowerCase() ||
                (c.attributionToken && c.attributionToken.toLowerCase().includes(link.slug.toLowerCase())));
            const campMatch =
              !!link.campaignId &&
              c.campaignId === link.campaignId &&
              (!c.trackingLinkId ||
                c.trackingLinkId === link.id ||
                c.trackingLinkId.startsWith('trk_syn_') ||
                c.trackingLinkId?.toLowerCase() === link.slug?.toLowerCase());
            return idMatch || slugMatch || campMatch;
          });
          const linkOpens = appEvents.filter(e => {
            if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
            const tokenMatch = e.attributionToken && linkClicks.some(c => c.attributionToken === e.attributionToken);
            const idMatch = e.attributedLinkId === link.id;
            const campMatch = e.attributedCampaignId === camp.id;
            return (tokenMatch || idMatch || campMatch) && e.eventName === 'first_open';
          });
          const linkSignups = appEvents.filter(e => {
            if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
            const tokenMatch = e.attributionToken && linkClicks.some(c => c.attributionToken === e.attributionToken);
            const idMatch = e.attributedLinkId === link.id;
            const campMatch = e.attributedCampaignId === camp.id;
            return (tokenMatch || idMatch || campMatch) && e.eventName === 'signup_completed';
          });
          const cCount = linkClicks.length;
          const iCount = linkOpens.length;
          const sCount = linkSignups.length;
          const conv = cCount > 0 ? `${((iCount / cCount) * 100).toFixed(1)}%` : '0.0%';

          const linkTrackedRedirect = `${window.location.origin}/?c=${link.slug}`;
          const branded = link.customDomain?.trim()
            ? `${normalizeHttpUrl(link.customDomain.trim()).replace(/\/+$/, '')}/?c=${link.slug}`
            : undefined;
          rows.push({
            id: `lnk_${link.id}`,
            campaignId: camp.id,
            campaignName: camp.name,
            linkId: link.id,
            linkObj: link,
            slug: link.slug,
            isActive: link.isActive,
            folder: link.folder || 'General',
            tags: link.tags,
            name: link.title || camp.name,
            content: canonicalUrl,
            trackedUrl: linkTrackedRedirect,
            brandedUrl: branded,
            destinationUrl:
              (link.destinationRoute && /^https?:\/\//i.test(link.destinationRoute) ? link.destinationRoute : link.webFallbackUrl) ||
              linkBaseUrl,
            clicks: cCount,
            impressions: '-',
            installs: iCount,
            signups: sCount,
            conversion: conv,
            revenue: '-',
            source: camp.source,
            qrCodeDataUrl: link.qrCodeDataUrl
          });
        }
      }
    }

    // Standalone tracking links
    const listedCampIds = new Set(campaigns.map(c => c.id));
    const standaloneLinks = trackingLinks.filter(l => !listedCampIds.has(l.campaignId));
    for (const link of standaloneLinks) {
      if (selectedProjectId !== 'all' && link.appId !== selectedProjectId) {
        continue;
      }
      const matchedApp = campaignApps.find(a => a.id === link.appId);
      const linkBaseUrl = (link.webFallbackUrl || matchedApp?.webFallbackUrl || window.location.origin).replace(/\/+$/, '');
      const canonicalUrl = `${linkBaseUrl}/?c=${link.slug}`;
      const linkClicks = clickEvents.filter(c => {
        if (!isWithinDateRange(c.timestamp)) return false;
        if (!isMatchingPlatform(c)) return false;
        const idMatch = c.trackingLinkId === link.id;
        const slugMatch =
          !!link.slug &&
          (c.trackingLinkId?.toLowerCase() === link.slug.toLowerCase() ||
            (c.attributionToken && c.attributionToken.toLowerCase().includes(link.slug.toLowerCase())));
        return idMatch || slugMatch;
      });
      const linkOpens = appEvents.filter(e => {
        if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
        const tokenMatch = e.attributionToken && linkClicks.some(c => c.attributionToken === e.attributionToken);
        const idMatch = e.attributedLinkId === link.id;
        return (tokenMatch || idMatch) && e.eventName === 'first_open';
      });
      const linkSignups = appEvents.filter(e => {
        if (!isWithinDateRange(e.occurredAt || e.ingestedAt)) return false;
        const tokenMatch = e.attributionToken && linkClicks.some(c => c.attributionToken === e.attributionToken);
        const idMatch = e.attributedLinkId === link.id;
        return (tokenMatch || idMatch) && e.eventName === 'signup_completed';
      });
      const cCount = linkClicks.length;
      const iCount = linkOpens.length;
      const sCount = linkSignups.length;
      const conv = cCount > 0 ? `${((iCount / cCount) * 100).toFixed(1)}%` : '0.0%';

      const linkTrackedRedirect = `${window.location.origin}/?c=${link.slug}`;
      const branded = link.customDomain?.trim()
        ? `${normalizeHttpUrl(link.customDomain.trim()).replace(/\/+$/, '')}/?c=${link.slug}`
        : undefined;
      rows.push({
        id: `lnk_${link.id}`,
        linkId: link.id,
        linkObj: link,
        slug: link.slug,
        isActive: link.isActive,
        folder: link.folder || 'General',
        tags: link.tags,
        name: link.title || 'Tracking Link',
        content: canonicalUrl,
        trackedUrl: linkTrackedRedirect,
        brandedUrl: branded,
        destinationUrl:
          (link.destinationRoute && /^https?:\/\//i.test(link.destinationRoute) ? link.destinationRoute : link.webFallbackUrl) ||
          linkBaseUrl,
        clicks: cCount,
        impressions: '-',
        installs: iCount,
        signups: sCount,
        conversion: conv,
        revenue: '-',
        source: 'custom',
        qrCodeDataUrl: link.qrCodeDataUrl
      });
    }

    return rows;
  }, [campaigns, trackingLinks, clickEvents, appEvents, campaignApps, selectedProjectId, dateRange, selectedPlatform]);

  // Apply filters, search, folder, and sorting
  const filteredRows = useMemo(() => {
    let result = tableRows.filter(r => {
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase();
        const matchesName = r.name.toLowerCase().includes(q);
        const matchesContent = r.content.toLowerCase().includes(q);
        const matchesDest = (r.destinationUrl || '').toLowerCase().includes(q);
        const matchesTags = (r.tags || []).some(t => t.toLowerCase().includes(q));
        if (!matchesName && !matchesContent && !matchesDest && !matchesTags) return false;
      }
      if (selectedChannel !== 'all' && !r.isOrganic) {
        if (r.source && !r.source.toLowerCase().includes(selectedChannel.toLowerCase())) {
          return false;
        }
      }
      if (selectedFolder !== 'all' && !r.isOrganic) {
        if ((r.folder || 'General') !== selectedFolder) return false;
      }
      return true;
    });

    result = [...result].sort((a, b) => {
      if (a.isOrganic && !b.isOrganic) return -1;
      if (!a.isOrganic && b.isOrganic) return 1;

      if (sortBy === 'clicks') {
        const aVal = typeof a.clicks === 'number' ? a.clicks : parseInt(String(a.clicks), 10) || 0;
        const bVal = typeof b.clicks === 'number' ? b.clicks : parseInt(String(b.clicks), 10) || 0;
        return bVal - aVal;
      }
      if (sortBy === 'installs') {
        const aVal = typeof a.installs === 'number' ? a.installs : parseInt(String(a.installs), 10) || 0;
        const bVal = typeof b.installs === 'number' ? b.installs : parseInt(String(b.installs), 10) || 0;
        return bVal - aVal;
      }
      if (sortBy === 'conversion') {
        const aVal = parseFloat(String(a.conversion).replace('%', '')) || 0;
        const bVal = parseFloat(String(b.conversion).replace('%', '')) || 0;
        return bVal - aVal;
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });

    return result;
  }, [tableRows, searchQuery, selectedChannel, selectedFolder, sortBy]);

  // Export CSV
  const handleExportCsv = () => {
    sound.click();
    const headers = ['Campaign', 'Folder', 'Tracked Link', 'Destination', 'Clicks', 'Installs', 'Sign-ups', 'Conversion'];
    const rows = filteredRows.map(r => [
      `"${r.name}"`,
      `"${r.folder || 'General'}"`,
      `"${r.trackedUrl || r.content}"`,
      `"${r.destinationUrl || ''}"`,
      r.clicks,
      r.installs,
      r.signups,
      r.conversion
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `uvl_linkly_report_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4 max-w-[1400px] mx-auto pb-12 font-sans text-neutral-900">
      {/* ----------------------------------------------------------------- */}
      {/* 1. TOP HEADER                                                     */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">Links & Campaigns</h1>
          {selectedProjectId !== 'all' && (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              Project: {campaignApps.find(a => a.id === selectedProjectId)?.name || 'Filtered'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <span className="text-xs text-neutral-500 whitespace-nowrap hidden sm:inline">
            Last synced today, {lastSyncedTime}
          </span>

          <button
            onClick={handleRefresh}
            className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 transition-all cursor-pointer shadow-2xs"
            title="Refresh analytics and sync status"
          >
            <RotateCw size={14} className={isSyncing ? 'animate-spin text-blue-600' : ''} />
          </button>

          <button
            onClick={() => {
              sound.click();
              setCreateAppModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold shadow-2xs transition-all cursor-pointer whitespace-nowrap"
          >
            <Layers size={13} className="text-blue-600" />
            <span>+ Project</span>
          </button>

          <button
            onClick={() => {
              sound.click();
              setCreateCampaignModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold shadow-2xs transition-all cursor-pointer whitespace-nowrap"
          >
            <Flag size={13} className="text-emerald-600" />
            <span>+ Campaign</span>
          </button>

          <button
            onClick={() => {
              sound.click();
              setBulkStatusMsg(null);
              setBulkModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold shadow-2xs transition-all cursor-pointer whitespace-nowrap"
            title="Bulk CSV Link Importer"
          >
            <Upload size={13} className="text-violet-600" />
            <span>Bulk CSV</span>
          </button>

          <button
            onClick={() => handleOpenCreateLinkModal()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs transition-all cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
          >
            <Plus size={14} />
            <span>Create Link</span>
          </button>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* 2. SUB-NAVIGATION TABS                                            */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200">
        <div className="flex items-center gap-6 overflow-x-auto">
          <button
            onClick={() => {
              sound.click();
              setActiveTab('campaigns');
            }}
            className={`pb-2.5 text-sm font-medium transition-all cursor-pointer border-b-2 whitespace-nowrap ${
              activeTab === 'campaigns'
                ? 'border-blue-600 text-neutral-900 font-semibold'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            Links & Campaigns
          </button>

          <button
            onClick={() => {
              sound.click();
              setActiveTab('channels');
            }}
            className={`pb-2.5 text-sm font-medium transition-all cursor-pointer border-b-2 whitespace-nowrap ${
              activeTab === 'channels'
                ? 'border-blue-600 text-neutral-900 font-semibold'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            Channels
          </button>

          <button
            onClick={() => {
              sound.click();
              setActiveTab('projects');
            }}
            className={`pb-2.5 text-sm font-medium transition-all cursor-pointer border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'projects'
                ? 'border-blue-600 text-neutral-900 font-semibold'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <span>Projects (Apps & Websites)</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-neutral-100 text-neutral-600 font-mono">
              {campaignApps.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 pb-2 text-[11px] font-medium">
          <button
            onClick={() => {
              sound.click();
              setActiveTab('overview');
            }}
            className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
              activeTab === 'overview' ? 'font-semibold' : 'hover:bg-neutral-100 text-neutral-600'
            }`}
            style={activeTab === 'overview' ? { backgroundColor: '#111111', color: '#FFFFFF' } : undefined}
          >
            Linkly Analytics
          </button>
          <button
            onClick={() => {
              sound.click();
              setActiveTab('conversions');
            }}
            className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
              activeTab === 'conversions' ? 'font-semibold' : 'hover:bg-neutral-100 text-neutral-600'
            }`}
            style={activeTab === 'conversions' ? { backgroundColor: '#111111', color: '#FFFFFF' } : undefined}
          >
            Live Conversions
          </button>
          <button
            onClick={() => {
              sound.click();
              setActiveTab('diagnostics');
            }}
            className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
              activeTab === 'diagnostics' ? 'font-semibold' : 'hover:bg-neutral-100 text-neutral-600'
            }`}
            style={activeTab === 'diagnostics' ? { backgroundColor: '#111111', color: '#FFFFFF' } : undefined}
          >
            Diagnostics
          </button>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* 2B. QUICK URL SHORTENER BAR (Linkly One-Line Generator)           */}
      {/* ----------------------------------------------------------------- */}
      {(activeTab === 'campaigns' || activeTab === 'channels') && (
        <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 space-y-2">
          <form onSubmit={handleQuickShortenSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex-1 flex items-center bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5 focus-within:ring-1 focus-within:ring-blue-500">
              <Globe size={14} className="text-neutral-400 mr-2 shrink-0" />
              <input
                type="text"
                placeholder="Paste any long destination URL to shorten (e.g. https://docs.company.com/pitch)"
                value={quickDestUrl}
                onChange={e => setQuickDestUrl(e.target.value)}
                className="w-full text-xs text-neutral-900 placeholder-neutral-400 outline-none bg-transparent"
              />
            </div>

            <div className="flex items-center bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5 sm:w-44 focus-within:ring-1 focus-within:ring-blue-500">
              <span className="text-[11px] font-mono text-neutral-400 mr-1 shrink-0">/?c=</span>
              <input
                type="text"
                placeholder="alias (opt)"
                value={quickAlias}
                onChange={e => setQuickAlias(e.target.value)}
                className="w-full text-xs font-mono text-neutral-900 placeholder-neutral-400 outline-none bg-transparent"
              />
            </div>

            <button
              type="submit"
              disabled={quickShortening || !quickDestUrl.trim()}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
            >
              <Zap size={13} />
              <span>{quickShortening ? 'Creating...' : 'Shorten & Copy'}</span>
            </button>
          </form>

          {quickError && (
            <div className="text-[11px] text-red-600 font-medium px-1">{quickError}</div>
          )}

          {quickCreatedUrl && (
            <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 text-[11px] text-emerald-800">
              <div className="flex items-center gap-1.5 truncate">
                <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                <span>Short link ready & copied:</span>
                <code className="font-mono font-semibold truncate">{quickCreatedUrl}</code>
              </div>
              <button
                type="button"
                onClick={() => handleCopyLink(quickCreatedUrl)}
                className="text-emerald-700 hover:underline font-semibold shrink-0 cursor-pointer"
              >
                Copy again
              </button>
            </div>
          )}
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 3. FILTER BAR                                                     */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search links, tags, URLs"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-44 sm:w-52 pl-8 pr-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-800 placeholder-neutral-400 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all shadow-2xs"
            />
          </div>

          {/* Project Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                sound.click();
                setProjectDropdownOpen(!projectDropdownOpen);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 shadow-2xs transition-all cursor-pointer"
            >
              <Layers size={13} className="text-blue-600" />
              <span>
                {selectedProjectId === 'all'
                  ? 'All Projects'
                  : campaignApps.find(a => a.id === selectedProjectId)?.name || 'Project'}
              </span>
              <ChevronDown size={13} className="text-neutral-400 ml-0.5" />
            </button>

            {projectDropdownOpen && (
              <div className="absolute left-0 mt-1 w-52 rounded-xl border border-neutral-200 bg-white shadow-lg py-1 z-30 text-xs">
                <button
                  onClick={() => {
                    setSelectedProjectId('all');
                    setProjectDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                    selectedProjectId === 'all' ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                  }`}
                >
                  <span>All Projects</span>
                  {selectedProjectId === 'all' && <Check size={12} />}
                </button>
                {campaignApps.map(app => (
                  <button
                    key={app.id}
                    onClick={() => {
                      setSelectedProjectId(app.id);
                      setProjectDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                      selectedProjectId === app.id ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                    }`}
                  >
                    <div className="truncate">
                      <span className="font-medium">{app.name}</span>
                      <span className="text-[10px] text-neutral-400 block truncate font-mono">{app.webFallbackUrl}</span>
                    </div>
                    {selectedProjectId === app.id && <Check size={12} className="shrink-0" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Folder Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                sound.click();
                setFolderDropdownOpen(!folderDropdownOpen);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 shadow-2xs transition-all cursor-pointer"
            >
              <Folder size={13} className="text-amber-600" />
              <span>{selectedFolder === 'all' ? 'All Folders' : selectedFolder}</span>
              <ChevronDown size={13} className="text-neutral-400 ml-0.5" />
            </button>

            {folderDropdownOpen && (
              <div className="absolute left-0 mt-1 w-44 rounded-xl border border-neutral-200 bg-white shadow-lg py-1 z-30 text-xs">
                {availableFolders.map(folder => (
                  <button
                    key={folder}
                    onClick={() => {
                      setSelectedFolder(folder);
                      setFolderDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                      selectedFolder === folder ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                    }`}
                  >
                    <span>{folder === 'all' ? 'All Folders' : folder}</span>
                    {selectedFolder === folder && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Channel Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                sound.click();
                setChannelDropdownOpen(!channelDropdownOpen);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 shadow-2xs transition-all cursor-pointer"
            >
              <Flag size={13} className="text-neutral-500" />
              <span>{selectedChannel === 'all' ? 'All Channels' : selectedChannel}</span>
              <ChevronDown size={13} className="text-neutral-400 ml-0.5" />
            </button>

            {channelDropdownOpen && (
              <div className="absolute left-0 mt-1 w-44 rounded-xl border border-neutral-200 bg-white shadow-lg py-1 z-30 text-xs">
                {['all', 'instagram', 'meta_ads', 'google_ads', 'whatsapp', 'qr_code', 'custom'].map(ch => (
                  <button
                    key={ch}
                    onClick={() => {
                      setSelectedChannel(ch);
                      setChannelDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                      selectedChannel === ch ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                    }`}
                  >
                    <span className="capitalize">{ch === 'all' ? 'All Channels' : ch.replace('_', ' ')}</span>
                    {selectedChannel === ch && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Segmented Platform Toggle */}
          <div className="flex items-center bg-neutral-100 p-0.5 rounded-lg border border-neutral-200 shadow-2xs">
            <button
              onClick={() => {
                sound.click();
                setSelectedPlatform('all');
              }}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                selectedPlatform === 'all' ? 'bg-white text-neutral-900 shadow-xs font-semibold' : 'text-neutral-500 hover:text-neutral-800'
              }`}
            >
              All
            </button>
            <button
              onClick={() => {
                sound.click();
                setSelectedPlatform('android');
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                selectedPlatform === 'android' ? 'bg-white text-neutral-900 shadow-xs font-semibold' : 'text-neutral-500 hover:text-neutral-800'
              }`}
              title="Filter by Android"
            >
              <AndroidIcon size={14} />
            </button>
            <button
              onClick={() => {
                sound.click();
                setSelectedPlatform('ios');
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                selectedPlatform === 'ios' ? 'bg-white text-neutral-900 shadow-xs font-semibold' : 'text-neutral-500 hover:text-neutral-800'
              }`}
              title="Filter by Apple iOS"
            >
              <AppleIcon size={14} />
            </button>
          </div>

          {/* Date Picker */}
          <div className="relative">
            <button
              onClick={() => {
                sound.click();
                setDateDropdownOpen(!dateDropdownOpen);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 shadow-2xs transition-all cursor-pointer"
            >
              <span className="capitalize">{dateRange === 'all' ? 'All Time' : dateRange === 'today' ? 'Today' : dateRange}</span>
              <ChevronDown size={13} className="text-neutral-400" />
            </button>

            {dateDropdownOpen && (
              <div className="absolute left-0 mt-1 w-36 rounded-xl border border-neutral-200 bg-white shadow-lg py-1 z-30 text-xs">
                {(['today', '7d', '30d', 'all'] as const).map(d => (
                  <button
                    key={d}
                    onClick={() => {
                      setDateRange(d);
                      setDateDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                      dateRange === d ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                    }`}
                  >
                    <span>{d === 'today' ? 'Today' : d === '7d' ? 'Last 7 Days' : d === '30d' ? 'Last 30 Days' : 'All Time'}</span>
                    {dateRange === d && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Attribution Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                sound.click();
                setAttributionDropdownOpen(!attributionDropdownOpen);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 shadow-2xs transition-all cursor-pointer"
            >
              <span>
                {attributionType === 'install'
                  ? 'Install Attribution'
                  : attributionType === 'cohort'
                  ? 'Cohort Attribution'
                  : 'Event-Time Attribution'}
              </span>
              <ChevronDown size={13} className="text-neutral-400 ml-0.5" />
            </button>

            {attributionDropdownOpen && (
              <div className="absolute left-0 mt-1 w-48 rounded-xl border border-neutral-200 bg-white shadow-lg py-1 z-30 text-xs">
                {(['install', 'cohort', 'event_time'] as const).map(attr => (
                  <button
                    key={attr}
                    onClick={() => {
                      setAttributionType(attr);
                      setAttributionDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                      attributionType === attr ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                    }`}
                  >
                    <span>
                      {attr === 'install'
                        ? 'Install Attribution'
                        : attr === 'cohort'
                        ? 'Cohort Attribution'
                        : 'Event-Time Attribution'}
                    </span>
                    {attributionType === attr && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sort By Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                sound.click();
                setSortDropdownOpen(!sortDropdownOpen);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 shadow-2xs transition-all cursor-pointer"
            >
              <span>Sort by</span>
              <ChevronDown size={13} className="text-neutral-400 ml-0.5" />
            </button>

            {sortDropdownOpen && (
              <div className="absolute left-0 mt-1 w-36 rounded-xl border border-neutral-200 bg-white shadow-lg py-1 z-30 text-xs">
                {(['clicks', 'installs', 'conversion', 'name'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => {
                      setSortBy(s);
                      setSortDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-neutral-100 flex items-center justify-between ${
                      sortBy === s ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-neutral-700'
                    }`}
                  >
                    <span className="capitalize">{s}</span>
                    {sortBy === s && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Far Right Action Icons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleExportCsv}
            className="p-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 transition-all cursor-pointer shadow-2xs"
            title="Download CSV Export"
          >
            <Download size={14} />
          </button>

          <button
            onClick={() => setShowKpiCards(!showKpiCards)}
            className={`p-2 rounded-lg border border-neutral-200 bg-white transition-all cursor-pointer shadow-2xs ${
              showKpiCards ? 'bg-neutral-100 text-neutral-900 border-neutral-400' : 'hover:bg-neutral-50 text-neutral-600'
            }`}
            title="Toggle Detailed KPI Cards"
          >
            <SlidersHorizontal size={14} />
          </button>

          <button
            onClick={() => {
              sound.click();
              setMcpGuideModalOpen(true);
            }}
            className="p-1.5 px-2.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-medium text-blue-700 transition-all cursor-pointer shadow-2xs flex items-center gap-1.5"
            title="Connect MCP Server or In-App Web SDK for Live Tracking"
          >
            <Cpu size={13} className="text-blue-600" />
            <span>Connect MCP / SDK</span>
          </button>
        </div>
      </div>

      {/* Optional Detailed KPI Cards */}
      {showKpiCards && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1 animate-fadeIn">
          <div className="p-3 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block">Raw Clicks</span>
            <span className="text-xl font-bold text-neutral-900 mt-0.5 block">{totals.rawClicks}</span>
            <span className="text-[10px] text-neutral-400">{totals.suspectedBots} bot filters</span>
          </div>
          <div className="p-3 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block">Human Clicks</span>
            <span className="text-xl font-bold text-blue-600 mt-0.5 block">{totals.filteredClicks}</span>
            <span className="text-[10px] text-neutral-400">{totals.uniqueClicks} unique visitors</span>
          </div>
          <div className="p-3 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block">Installs (1st Open)</span>
            <span className="text-xl font-bold text-emerald-600 mt-0.5 block">{totals.firstOpens}</span>
            <span className="text-[10px] text-neutral-400">Measured on first-open</span>
          </div>
          <div className="p-3 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block">Sign-ups</span>
            <span className="text-xl font-bold text-neutral-900 mt-0.5 block">{totals.signups}</span>
            <span className="text-[10px] text-neutral-400">Onboarding finished</span>
          </div>
          <div className="p-3 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block">Conversions</span>
            <span className="text-xl font-bold text-neutral-900 mt-0.5 block">{totals.verifiedConversions}</span>
            <span className="text-[10px] text-neutral-400">KYC / Purchases</span>
          </div>
          <div className="p-3 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block">Conv. Rate</span>
            <span className="text-xl font-bold text-neutral-900 mt-0.5 block">{totals.overallConversionRate}%</span>
            <span className="text-[10px] text-neutral-400">Click to first-open</span>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 4. MAIN CAMPAIGNS & LINKLY LINKS TABLE                            */}
      {/* ----------------------------------------------------------------- */}
      {(activeTab === 'campaigns' || activeTab === 'channels') && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50/50 text-neutral-600 font-medium">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Flag size={13} className="text-neutral-500" />
                      <span>Link / Campaign</span>
                    </div>
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Tracked URL & Rules</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <MousePointerClick size={13} className="text-neutral-500" />
                      <span>Clicks</span>
                    </div>
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Eye size={13} className="text-neutral-500" />
                      <span>Impressions</span>
                    </div>
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Download size={13} className="text-neutral-500" />
                      <span>Installs</span>
                    </div>
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <UserPlus size={13} className="text-neutral-500" />
                      <span>Sign-ups</span>
                    </div>
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">Conversion</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-xs text-neutral-500 bg-neutral-50/30">
                      <div className="flex flex-col items-center justify-center space-y-2 max-w-sm mx-auto">
                        <div className="w-9 h-9 rounded-full bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400">
                          <Flag size={16} />
                        </div>
                        <span className="font-semibold text-neutral-800">No tracking links match these filters</span>
                        <p className="text-[11px] text-neutral-500">
                          Use the Quick Shortener bar above or click "+ Create Link" to open the full Linkly Studio.
                        </p>
                        <button
                          onClick={() => handleOpenCreateLinkModal()}
                          className="mt-2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs cursor-pointer"
                          style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                        >
                          <Plus size={13} />
                          <span>Create Link</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(row => {
                    const isOrganic = row.isOrganic;
                    const lObj = row.linkObj;
                    const hasGeo = Boolean(lObj?.countryRedirects && lObj.countryRedirects.length > 0);
                    const hasDevice = Boolean(lObj?.deviceRedirects && Object.values(lObj.deviceRedirects).some(Boolean));
                    const hasRotator = Boolean(lObj?.rotatorRules?.enabled && lObj.rotatorRules.variants.length > 0);
                    const hasPixels = Boolean(
                      lObj?.retargetingPixels && Object.values(lObj.retargetingPixels).some(Boolean)
                    );
                    const hasWebhook = Boolean(lObj?.webhookUrl);

                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-neutral-50/70 transition-colors ${
                          isOrganic ? 'bg-neutral-50/30' : ''
                        } ${row.isActive === false ? 'opacity-65' : ''}`}
                      >
                        {/* Campaign / Link Column */}
                        <td className="py-3 px-4 font-normal text-neutral-900">
                          <div className="flex items-start gap-2">
                            {isOrganic ? (
                              <Leaf size={14} className="text-neutral-700 shrink-0 mt-0.5" />
                            ) : (
                              <div
                                className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${
                                  row.isActive === false ? 'bg-amber-500' : 'bg-blue-600'
                                }`}
                              />
                            )}
                            <div className="min-w-0 max-w-[230px]">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`truncate ${
                                    isOrganic
                                      ? 'border-b border-dotted border-neutral-400 font-medium'
                                      : 'font-semibold text-neutral-900'
                                  }`}
                                >
                                  {row.name}
                                </span>
                                {row.isActive === false && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                                    PAUSED
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                {row.folder && row.folder !== 'General' && (
                                  <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[9px] font-medium">
                                    {row.folder}
                                  </span>
                                )}
                                {row.campaignName && row.campaignName !== row.name && (
                                  <span className="text-[10px] text-neutral-400 truncate">
                                    {row.campaignName}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Link & Destination + Feature Badges Column */}
                        <td className="py-3 px-4 text-neutral-600 font-mono text-[11px]">
                          {row.content ? (
                            <div className="flex flex-col gap-1 max-w-[360px]">
                              <div className="flex items-center gap-1.5 group">
                                <span
                                  className="truncate font-semibold text-neutral-900"
                                  title={row.trackedUrl || row.content}
                                >
                                  {row.trackedUrl || row.content}
                                </span>
                                <button
                                  onClick={() => handleCopyLink(row.trackedUrl || row.content)}
                                  className="opacity-0 group-hover:opacity-100 p-1 hover:bg-neutral-200 rounded text-neutral-500 transition-opacity cursor-pointer shrink-0"
                                  title="Copy Live Tracked Link"
                                >
                                  {copiedSlug === (row.trackedUrl || row.content) ? (
                                    <Check size={11} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={11} />
                                  )}
                                </button>
                              </div>

                              {row.brandedUrl && (
                                <div className="text-[10px] text-blue-600 truncate">
                                  Branded: {row.brandedUrl}
                                </div>
                              )}

                              {row.destinationUrl && (
                                <div className="flex items-center gap-1 text-[10px] text-neutral-400 font-sans truncate">
                                  <span className="shrink-0">↳ Target:</span>
                                  <span className="truncate font-mono text-neutral-500" title={row.destinationUrl}>
                                    {row.destinationUrl}
                                  </span>
                                </div>
                              )}

                              {(hasGeo ||
                                hasDevice ||
                                hasRotator ||
                                lObj?.cloakingEnabled ||
                                lObj?.passwordProtected ||
                                lObj?.maxClicks ||
                                hasPixels ||
                                hasWebhook) && (
                                <div className="flex items-center gap-1 flex-wrap pt-0.5 font-sans">
                                  {hasGeo && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-semibold">
                                      GEO ({lObj!.countryRedirects!.length})
                                    </span>
                                  )}
                                  {hasDevice && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-semibold">
                                      DEVICE
                                    </span>
                                  )}
                                  {hasRotator && (
                                    <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-semibold">
                                      ROTATOR
                                    </span>
                                  )}
                                  {lObj?.cloakingEnabled && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-semibold">
                                      CLOAKED
                                    </span>
                                  )}
                                  {lObj?.passwordProtected && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold">
                                      PASS
                                    </span>
                                  )}
                                  {typeof lObj?.maxClicks === 'number' && lObj.maxClicks > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 border border-neutral-200 text-[9px] font-semibold">
                                      CAP: {lObj.maxClicks}
                                    </span>
                                  )}
                                  {hasPixels && (
                                    <span className="px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 border border-pink-200 text-[9px] font-semibold">
                                      PIXELS
                                    </span>
                                  )}
                                  {hasWebhook && (
                                    <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 text-[9px] font-semibold">
                                      WEBHOOK
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>

                        {/* Clicks */}
                        <td className="py-3 px-4 font-mono text-right text-neutral-700 font-semibold">{row.clicks}</td>

                        {/* Impressions */}
                        <td className="py-3 px-4 font-mono text-right text-neutral-700">{row.impressions}</td>

                        {/* Installs */}
                        <td className="py-3 px-4 font-mono text-right text-neutral-800 font-medium">{row.installs}</td>

                        {/* Sign-ups */}
                        <td className="py-3 px-4 font-mono text-right text-neutral-800 font-medium">{row.signups}</td>

                        {/* Conversion */}
                        <td className="py-3 px-4 font-mono text-right text-neutral-800 font-medium">{row.conversion}</td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {row.content && (
                              <>
                                <button
                                  onClick={() => handleCopyLink(row.trackedUrl || row.content)}
                                  className="p-1 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer"
                                  title="Copy Live Tracked Link"
                                >
                                  {copiedSlug === (row.trackedUrl || row.content) ? (
                                    <Check size={13} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={13} />
                                  )}
                                </button>

                                <button
                                  onClick={() =>
                                    handleOpenRowQrModal(
                                      row.name,
                                      row.trackedUrl || row.content,
                                      lObj?.qrConfig,
                                      row.qrCodeDataUrl
                                    )
                                  }
                                  className="p-1 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer"
                                  title="Open QR Code Studio (PNG & SVG)"
                                >
                                  <QrCode size={13} />
                                </button>

                                <a
                                  href={
                                    row.trackedUrl ||
                                    (row.slug ? `${window.location.origin}/?c=${row.slug}` : row.content)
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1 rounded hover:bg-blue-50 text-neutral-500 hover:text-blue-600 transition-colors cursor-pointer"
                                  title={`Test live tracking redirect (Records click & routes to ${row.destinationUrl || 'destination'})`}
                                >
                                  <ExternalLink size={13} />
                                </a>
                              </>
                            )}

                            {lObj && (
                              <>
                                <button
                                  onClick={() => handleOpenEditLinkModal(lObj)}
                                  className="p-1 rounded hover:bg-neutral-100 text-neutral-500 hover:text-blue-600 transition-colors cursor-pointer"
                                  title="Edit Link in Linkly Studio"
                                >
                                  <Pencil size={13} />
                                </button>

                                <button
                                  onClick={() => handleDuplicateTrackingLink(lObj.id)}
                                  className="p-1 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer"
                                  title="Duplicate Link"
                                >
                                  <CopyPlus size={13} />
                                </button>

                                <button
                                  onClick={() => handleToggleLinkActive(lObj)}
                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                    lObj.isActive
                                      ? 'hover:bg-amber-50 text-neutral-500 hover:text-amber-700'
                                      : 'hover:bg-emerald-50 text-amber-600 hover:text-emerald-700'
                                  }`}
                                  title={lObj.isActive ? 'Pause Link' : 'Resume Link'}
                                >
                                  {lObj.isActive ? <Pause size={13} /> : <Play size={13} />}
                                </button>
                              </>
                            )}

                            {row.linkId && (
                              <button
                                onClick={() => handleDeleteTrackingLink(row.linkId!, row.name)}
                                className="p-1 rounded hover:bg-red-50 text-neutral-400 hover:text-red-600 transition-colors cursor-pointer"
                                title="Delete tracking link"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}

                            {row.campaignId && !row.linkId && (
                              <button
                                onClick={() => handleDeleteCampaign(row.campaignId!, row.name)}
                                className="p-1 rounded hover:bg-red-50 text-neutral-400 hover:text-red-600 transition-colors cursor-pointer"
                                title="Delete campaign"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}

                            {isOrganic && <span className="text-[10px] text-neutral-400 font-mono">System</span>}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 5A. LINKLY ANALYTICS OVERVIEW TAB                                 */}
      {/* ----------------------------------------------------------------- */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Top KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl border border-neutral-200 bg-white shadow-2xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase">Total Filtered Clicks</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">{overviewAnalytics.totalClicks}</div>
              <span className="text-[11px] text-neutral-500">{overviewAnalytics.humanClicks} human · {overviewAnalytics.botClicks} bots</span>
            </div>
            <div className="p-4 rounded-xl border border-neutral-200 bg-white shadow-2xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase">Unique Visitors</span>
              <div className="text-2xl font-bold text-blue-600 mt-1">{overviewAnalytics.uniqueVisitors}</div>
              <span className="text-[11px] text-neutral-500">Distinct non-bot IP hashes</span>
            </div>
            <div className="p-4 rounded-xl border border-neutral-200 bg-white shadow-2xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase">Active Smart Links</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">
                {trackingLinks.filter(l => l.isActive).length}
                <span className="text-xs font-normal text-neutral-400 ml-1">/ {trackingLinks.length}</span>
              </div>
              <span className="text-[11px] text-neutral-500">{campaignApps.length} connected projects</span>
            </div>
            <div className="p-4 rounded-xl border border-neutral-200 bg-white shadow-2xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase">Click → 1st Open</span>
              <div className="text-2xl font-bold text-emerald-600 mt-1">{totals.overallConversionRate}%</div>
              <span className="text-[11px] text-neutral-500">{totals.firstOpens} attributed opens</span>
            </div>
          </div>

          {/* 14-Day Click Volume Bar Chart */}
          <div className="p-5 rounded-xl border border-neutral-200 bg-white shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">14-Day Click Volume</h3>
                <p className="text-[11px] text-neutral-500">Daily click traffic separated into verified human visits vs filtered bots.</p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-neutral-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> Human
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-neutral-300 inline-block" /> Bots
                </span>
              </div>
            </div>

            {(() => {
              const maxDay = Math.max(1, ...overviewAnalytics.dailySeries.map(d => d.total));
              return (
                <div
                  className="grid gap-1.5 items-end h-36 pt-4 px-1"
                  style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}
                >
                  {overviewAnalytics.dailySeries.map(day => {
                    const humanH = Math.round((day.human / maxDay) * 100);
                    const botCount = day.total - day.human;
                    const botH = Math.round((botCount / maxDay) * 100);
                    return (
                      <div key={day.date} className="flex flex-col items-center justify-end h-full group">
                        <div className="w-full max-w-[24px] flex flex-col justify-end h-28 bg-neutral-50 rounded-t overflow-hidden">
                          {botH > 0 && (
                            <div
                              style={{ height: `${botH}%` }}
                              className="w-full bg-neutral-300"
                              title={`${day.date}: ${botCount} bot clicks`}
                            />
                          )}
                          {humanH > 0 && (
                            <div
                              style={{ height: `${humanH}%` }}
                              className="w-full bg-blue-600"
                              title={`${day.date}: ${day.human} human clicks`}
                            />
                          )}
                        </div>
                        <span className="text-[9px] font-mono text-neutral-400 mt-1">{day.date.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* 6 Breakdown Panels: Country, Device, OS, Browser, Referrer, Rotator */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { title: 'Countries (Geo)', items: overviewAnalytics.byCountry, color: 'bg-blue-600' },
              { title: 'Device Types', items: overviewAnalytics.byDevice, color: 'bg-indigo-600' },
              { title: 'Operating Systems', items: overviewAnalytics.byOs, color: 'bg-emerald-600' },
              { title: 'Browsers', items: overviewAnalytics.byBrowser, color: 'bg-amber-600' },
              { title: 'Top Referrers', items: overviewAnalytics.byReferrer, color: 'bg-violet-600' },
              { title: 'Rotator A/B Variants', items: overviewAnalytics.byRotatorVariant, color: 'bg-rose-600' }
            ].map(panel => (
              <div key={panel.title} className="p-4 rounded-xl border border-neutral-200 bg-white shadow-2xs space-y-2.5">
                <h4 className="text-xs font-bold text-neutral-900">{panel.title}</h4>
                {panel.items.length === 0 ? (
                  <p className="text-[11px] text-neutral-400 py-4 text-center">No click data recorded yet</p>
                ) : (
                  <div className="space-y-2">
                    {panel.items.map(item => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-neutral-800 truncate pr-2">{item.label}</span>
                          <span className="font-mono text-neutral-500 shrink-0">
                            {item.count} ({item.percent}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                          <div className={`h-full rounded-full ${panel.color}`} style={{ width: `${item.percent}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 5B. PROJECTS VIEW                                                 */}
      {/* ----------------------------------------------------------------- */}
      {activeTab === 'projects' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Projects (Applications & Websites)</h2>
              <p className="text-xs text-neutral-500">
                Every project directs to its configured application or website (e.g.{' '}
                <span className="font-mono text-neutral-800">https://app.ziggers.in</span>).
              </p>
            </div>

            <button
              onClick={() => {
                sound.click();
                setCreateAppModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm self-start sm:self-auto cursor-pointer"
              style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
            >
              <Plus size={13} />
              <span>Create Project</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {campaignApps.length === 0 ? (
              <div className="col-span-full p-8 text-center bg-neutral-50 rounded-xl text-xs text-neutral-500 border border-neutral-200">
                <div className="max-w-xs mx-auto space-y-2">
                  <Layers size={24} className="mx-auto text-neutral-400" />
                  <p className="font-semibold text-neutral-800">No Projects Created Yet</p>
                  <p className="text-[11px] text-neutral-500">
                    Create your first project to organize custom domains, deep links, and campaigns.
                  </p>
                  <button
                    onClick={() => {
                      sound.click();
                      setCreateAppModalOpen(true);
                    }}
                    className="mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                  >
                    + Create Project
                  </button>
                </div>
              </div>
            ) : (
              campaignApps.map(app => {
                const appCampaigns = campaigns.filter(c => c.appId === app.id);
                const appLinks = trackingLinks.filter(l => l.appId === app.id);
                const projectBase = app.webFallbackUrl.replace(/\/+$/, '');
                return (
                  <div key={app.id} className="p-4 rounded-xl border border-neutral-200 bg-white shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-[10px] font-mono text-neutral-800 font-semibold uppercase">
                        {app.platform}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 font-semibold px-2 py-0.5 rounded-full border border-emerald-200">
                          {app.integrationStatus.toUpperCase()}
                        </span>
                        <button
                          onClick={() => handleDeleteProject(app.id, app.name)}
                          className="p-1 hover:bg-red-50 text-neutral-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                          title="Delete Project"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-neutral-900">{app.name}</h3>
                      <div className="text-xs font-mono text-blue-600 mt-1 flex items-center gap-1 truncate">
                        <ExternalLink size={11} className="shrink-0" />
                        <span className="truncate">{app.webFallbackUrl}</span>
                      </div>
                    </div>

                    <div className="p-2.5 bg-neutral-50 rounded-lg text-[11px] space-y-1 border border-neutral-100 font-mono">
                      <div className="text-neutral-500 text-[10px] uppercase font-sans font-semibold">Generated Link Structure</div>
                      <div className="text-emerald-700 font-bold truncate">{projectBase}/?c=WPkAs</div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-neutral-500 pt-1 border-t border-neutral-100">
                      <span>
                        {appCampaigns.length} campaigns · {appLinks.length} links
                      </span>
                      <button
                        onClick={() => handleOpenCreateLinkModal(app.id)}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={12} />
                        <span>Create Link</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 5C. LIVE CONVERSIONS STREAM                                       */}
      {/* ----------------------------------------------------------------- */}
      {activeTab === 'conversions' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-neutral-900">Conversions & App Events Stream</h3>
              <p className="text-xs text-neutral-500">
                Live attribution stream matching first-opens, signups, and purchases back to campaigns.
              </p>
            </div>

            <button
              onClick={() => setSimModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 shadow-2xs cursor-pointer flex items-center gap-1.5"
            >
              <Activity size={13} className="text-blue-600" />
              <span>Simulate Event</span>
            </button>
          </div>

          {appEvents.length === 0 ? (
            <div className="p-8 text-center bg-neutral-50 rounded-xl text-xs text-neutral-500 border border-neutral-200">
              No events ingested yet. Use the "Simulate Event" button to test attribution matching.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-neutral-500 font-medium">
                    <th className="pb-2 pl-2">Event</th>
                    <th className="pb-2">Attribution Source</th>
                    <th className="pb-2">Attributed Campaign</th>
                    <th className="pb-2">Confidence</th>
                    <th className="pb-2">App Instance</th>
                    <th className="pb-2 text-right pr-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {appEvents.map(evt => {
                    const camp = campaigns.find(c => c.id === evt.attributedCampaignId);
                    return (
                      <tr key={evt.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="py-2.5 pl-2 font-mono font-bold text-neutral-900">{evt.eventName}</td>
                        <td className="py-2.5 font-mono text-neutral-600">{evt.attributionSource}</td>
                        <td className="py-2.5 font-medium text-neutral-900">{camp?.name || 'Organic / Direct'}</td>
                        <td className="py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              evt.attributionConfidence === 'high'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : evt.attributionConfidence === 'medium'
                                ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                : 'bg-neutral-100 text-neutral-600'
                            }`}
                          >
                            {evt.attributionConfidence.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-2.5 font-mono text-neutral-500">{evt.appInstanceId}</td>
                        <td className="py-2.5 text-neutral-500 text-right pr-2">
                          {new Date(evt.ingestedAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 5D. DIAGNOSTICS VIEW                                              */}
      {/* ----------------------------------------------------------------- */}
      {activeTab === 'diagnostics' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-2xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-neutral-900">Mobile Deep Linking & Security Diagnostics</h3>
            <p className="text-xs text-neutral-500">
              Apple Universal Links, Android App Links, SHA-256 Passcodes, and SSRF security filters verification.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                <CheckCircle2 size={15} />
                <span>iOS Universal Links & Android App Links</span>
              </div>
              <p className="text-[11px] text-neutral-600">
                Paths supported: <span className="font-mono text-neutral-900">/r/:slug, /c/:slug, ?c=:slug</span>
              </p>
              <div className="text-[10px] text-emerald-700 bg-white p-2 rounded-lg font-mono border border-emerald-200">
                Routing Precedence: Active → Expiry/Cap → Passcode → Geo → OS/Device → A/B Rotator → Fallback + UTMs
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                <Shield size={15} />
                <span>SSRF, Scheme & Pixel XSS Hardening</span>
              </div>
              <p className="text-[11px] text-neutral-600">
                Blocks loopback, RFC1918 private IPs, metadata hosts, and <span className="font-mono">javascript:/data:/file:</span> schemes across primary, geo, device, rotator, and webhook URLs.
              </p>
              <div className="text-[10px] text-emerald-700 bg-white p-2 rounded-lg font-mono border border-emerald-200">
                Status: Enforced on client UI, routing engine, and MCP server tools
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 6A. MODAL: 5-TAB LINKLY LINK STUDIO (CREATE / EDIT)               */}
      {/* ----------------------------------------------------------------- */}
      {linkStudioModalOpen &&
        (() => {
          const activeProj = campaignApps.find(a => a.id === (linkAppId || campaignApps[0]?.id));
          const activeBaseDomain = (
            linkCustomDomain.trim()
              ? normalizeHttpUrl(linkCustomDomain.trim())
              : activeProj?.webFallbackUrl || window.location.origin
          ).replace(/\/+$/, '');
          const codeVal = (linkCustomSlug.trim() || 'WPkAs').replace(/^\/+|\/+$/g, '');
          const liveRedirectUrl = `${window.location.origin}/?c=${codeVal}`;

          return (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
              <div className="bg-white rounded-2xl max-w-3xl w-full border border-neutral-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
                {/* Header */}
                <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50/60">
                  <div>
                    <h2 className="text-base font-bold text-neutral-900">
                      {editingLinkId ? 'Edit Smart Link (Linkly Studio)' : 'Create Smart Link (Linkly Studio)'}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Configure UTMs, Geo & Device rules, A/B Rotator, Pixels, Security Gates & Styled QR.
                    </p>
                  </div>
                  <button
                    onClick={() => setLinkStudioModalOpen(false)}
                    className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* Live Preview Banner */}
                <div
                  className="mx-6 mt-4 p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-300">
                      Live Tracked Redirect URL
                    </div>
                    <div className="font-mono text-xs text-emerald-300 truncate">{liveRedirectUrl}</div>
                    {linkCustomDomain.trim() && (
                      <div className="font-mono text-[10px] text-neutral-300 truncate">
                        Branded QR Display: {activeBaseDomain}/?c={codeVal}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyLink(liveRedirectUrl)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer flex items-center gap-1"
                    style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                  >
                    <Copy size={11} />
                    <span>{copiedSlug === liveRedirectUrl ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>

                {/* 5 Studio Tabs */}
                <div className="flex items-center gap-1 px-6 pt-3 border-b border-neutral-200 overflow-x-auto text-xs">
                  {[
                    { id: 'destination', label: '1. Destination & UTMs', icon: Globe },
                    { id: 'routing', label: '2. Geo / Device / Rotator', icon: Split },
                    { id: 'pixels', label: '3. Pixels & Webhooks', icon: Sparkles },
                    { id: 'security', label: '4. Passcode, Cap & Cloak', icon: Shield },
                    { id: 'qr', label: '5. QR Studio & vCard', icon: QrCode }
                  ].map(tab => {
                    const Icon = tab.icon;
                    const active = studioTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          sound.click();
                          setStudioTab(tab.id as any);
                        }}
                        className={`pb-2.5 px-2.5 font-medium border-b-2 transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                          active
                            ? 'border-blue-600 text-blue-600 font-semibold'
                            : 'border-transparent text-neutral-500 hover:text-neutral-900'
                        }`}
                      >
                        <Icon size={13} />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Form Content */}
                <form onSubmit={handleSaveLinkStudioSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
                  {studioError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
                      {studioError}
                    </div>
                  )}

                  {/* TAB 1: DESTINATION & UTMs */}
                  {studioTab === 'destination' && (
                    <div className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Link Title / Label</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Investor Deck LinkedIn Ad"
                            value={linkTitle}
                            onChange={e => setLinkTitle(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-semibold text-neutral-800">Short Code (?c=)</label>
                            <button
                              type="button"
                              onClick={() => setLinkCustomSlug(generateCampaignCode())}
                              className="text-[11px] text-blue-600 hover:underline font-medium cursor-pointer"
                            >
                              Randomize
                            </button>
                          </div>
                          <input
                            type="text"
                            required
                            value={linkCustomSlug}
                            onChange={e => setLinkCustomSlug(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono font-bold text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="font-semibold text-neutral-800 block mb-1">
                          Primary Destination URL
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="https://example.com/landing-page"
                          value={linkDestUrl}
                          onChange={e => setLinkDestUrl(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Project (App / Site)</label>
                          <select
                            value={linkAppId}
                            onChange={e => setLinkAppId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:bg-white"
                          >
                            {campaignApps.length === 0 ? (
                              <option value="">Auto-create Default Project</option>
                            ) : (
                              campaignApps.map(a => (
                                <option key={a.id} value={a.id}>
                                  {a.name} ({a.webFallbackUrl})
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Associated Campaign</label>
                          <select
                            value={linkCampaignId}
                            onChange={e => setLinkCampaignId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:bg-white"
                          >
                            {campaigns.length === 0 ? (
                              <option value="">Auto-create General Campaign</option>
                            ) : (
                              campaigns.map(c => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.source})
                                </option>
                              ))
                            )}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Custom Branded Domain (Opt.)</label>
                          <input
                            type="text"
                            placeholder="https://go.yourbrand.com"
                            value={linkCustomDomain}
                            onChange={e => setLinkCustomDomain(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono text-neutral-900 outline-none focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Folder</label>
                          <input
                            type="text"
                            placeholder="General"
                            value={linkFolder}
                            onChange={e => setLinkFolder(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Tags (comma-separated)</label>
                          <input
                            type="text"
                            placeholder="launch, social, q4"
                            value={linkTagsRaw}
                            onChange={e => setLinkTagsRaw(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:bg-white"
                          />
                        </div>
                      </div>

                      {/* UTM Parameters */}
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2.5">
                        <div className="flex items-center gap-1.5 font-semibold text-neutral-800">
                          <Tag size={13} className="text-blue-600" />
                          <span>Automatic UTM Builder</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {(
                            [
                              ['source', 'utm_source'],
                              ['medium', 'utm_medium'],
                              ['campaign', 'utm_campaign'],
                              ['term', 'utm_term'],
                              ['content', 'utm_content']
                            ] as const
                          ).map(([key, label]) => (
                            <div key={key}>
                              <label className="text-[10px] font-mono text-neutral-500 block mb-1">{label}</label>
                              <input
                                type="text"
                                placeholder={key}
                                value={linkUtms[key] || ''}
                                onChange={e => setLinkUtms(prev => ({ ...prev, [key]: e.target.value }))}
                                className="w-full px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-[11px] font-mono text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-neutral-700 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={linkDeepLink}
                          onChange={e => setLinkDeepLink(e.target.checked)}
                          className="rounded border-neutral-300"
                        />
                        <span>Enable mobile deep-linking fallback for iOS/Android registered apps</span>
                      </label>
                    </div>
                  )}

                  {/* TAB 2: SMART ROUTING, ROTATOR & WHATSAPP */}
                  {studioTab === 'routing' && (
                    <div className="space-y-4">
                      {/* Geo Country Redirects */}
                      <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-neutral-900 flex items-center gap-1.5">
                            <Globe size={13} className="text-blue-600" />
                            Country / Geo Targeting
                          </span>
                          <span className="text-[10px] text-neutral-500">Evaluated before device & fallback</span>
                        </div>

                        {linkCountryRedirects.map((rule, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <span className="px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200 font-mono font-bold text-neutral-900 w-16 text-center">
                              {rule.country}
                            </span>
                            <input
                              type="text"
                              value={rule.url}
                              onChange={e =>
                                setLinkCountryRedirects(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, url: e.target.value } : r))
                                )
                              }
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                            />
                            <button
                              type="button"
                              onClick={() => setLinkCountryRedirects(prev => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}

                        <div className="flex items-center gap-2 pt-1">
                          <select
                            value={newCountryCode}
                            onChange={e => setNewCountryCode(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-900 w-40"
                          >
                            {COMMON_COUNTRY_OPTIONS.map(c => (
                              <option key={c.code} value={c.code}>
                                {c.code} — {c.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="https://in.example.com"
                            value={newCountryUrl}
                            onChange={e => setNewCountryUrl(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!newCountryUrl.trim()) return;
                              const info = COMMON_COUNTRY_OPTIONS.find(c => c.code === newCountryCode);
                              setLinkCountryRedirects(prev => [
                                ...prev.filter(r => r.country !== newCountryCode),
                                { country: newCountryCode, countryName: info?.name, url: newCountryUrl.trim() }
                              ]);
                              setNewCountryUrl('');
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                          >
                            + Add Geo Rule
                          </button>
                        </div>
                      </div>

                      {/* Device & OS Redirects */}
                      <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2.5">
                        <span className="font-bold text-neutral-900 flex items-center gap-1.5">
                          <Smartphone size={13} className="text-indigo-600" />
                          Device & OS Overrides
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {(
                            [
                              ['ios', 'iOS (App Store / iPhone)'],
                              ['android', 'Android (Play Store)'],
                              ['desktop', 'Desktop (Any)'],
                              ['macos', 'macOS'],
                              ['windows', 'Windows'],
                              ['linux', 'Linux']
                            ] as const
                          ).map(([osKey, osLabel]) => (
                            <div key={osKey}>
                              <label className="text-[10px] font-semibold text-neutral-600 block mb-1">{osLabel}</label>
                              <input
                                type="text"
                                placeholder="Optional target URL"
                                value={linkDeviceRedirects[osKey] || ''}
                                onChange={e =>
                                  setLinkDeviceRedirects(prev => ({ ...prev, [osKey]: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* A/B Rotator */}
                      <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 font-bold text-neutral-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={linkRotator.enabled}
                              onChange={e => setLinkRotator(prev => ({ ...prev, enabled: e.target.checked }))}
                            />
                            <Split size={13} className="text-purple-600" />
                            <span>Enable A/B Split Link Rotator</span>
                          </label>

                          <select
                            value={linkRotator.mode}
                            onChange={e =>
                              setLinkRotator(prev => ({ ...prev, mode: e.target.value as 'weighted' | 'sequential' }))
                            }
                            className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white text-xs font-medium text-neutral-900"
                          >
                            <option value="weighted">Weighted Random</option>
                            <option value="sequential">Sequential Round-Robin</option>
                          </select>
                        </div>

                        {linkRotator.enabled && (
                          <div className="space-y-2 pt-1">
                            {linkRotator.variants.map((v, idx) => (
                              <div key={v.id} className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={v.label}
                                  placeholder="Label"
                                  onChange={e =>
                                    setLinkRotator(prev => ({
                                      ...prev,
                                      variants: prev.variants.map((item, i) =>
                                        i === idx ? { ...item, label: e.target.value } : item
                                      )
                                    }))
                                  }
                                  className="w-28 px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-900"
                                />
                                <input
                                  type="text"
                                  value={v.url}
                                  placeholder="https://variant.example.com"
                                  onChange={e =>
                                    setLinkRotator(prev => ({
                                      ...prev,
                                      variants: prev.variants.map((item, i) =>
                                        i === idx ? { ...item, url: e.target.value } : item
                                      )
                                    }))
                                  }
                                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  value={v.weight}
                                  onChange={e =>
                                    setLinkRotator(prev => ({
                                      ...prev,
                                      variants: prev.variants.map((item, i) =>
                                        i === idx ? { ...item, weight: Number(e.target.value) || 1 } : item
                                      )
                                    }))
                                  }
                                  className="w-16 px-2 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900 text-right"
                                  title="Weight"
                                />
                                {linkRotator.variants.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLinkRotator(prev => ({
                                        ...prev,
                                        variants: prev.variants.filter((_, i) => i !== idx)
                                      }))
                                    }
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                setLinkRotator(prev => ({
                                  ...prev,
                                  variants: [
                                    ...prev.variants,
                                    {
                                      id: 'var_' + Date.now(),
                                      label: `Variant ${String.fromCharCode(65 + prev.variants.length)}`,
                                      url: '',
                                      weight: 50
                                    }
                                  ]
                                }))
                              }
                              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                            >
                              + Add Variant
                            </button>
                          </div>
                        )}
                      </div>

                      {/* WhatsApp Click-to-Chat Builder */}
                      <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
                        <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                          <MessageCircle size={13} className="text-emerald-600" />
                          WhatsApp Click-to-Chat Generator (wa.me)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Phone with country code (e.g. 919876543210)"
                            value={waPhone}
                            onChange={e => setWaPhone(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono text-neutral-900"
                          />
                          <input
                            type="text"
                            placeholder="Pre-filled message (optional)"
                            value={waMessage}
                            onChange={e => setWaMessage(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-900"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const url = buildWhatsAppUrl(waPhone, waMessage);
                            if (url) {
                              setLinkDestUrl(url);
                              setStudioTab('destination');
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                        >
                          Apply wa.me Link as Primary Destination
                        </button>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: PIXELS & WEBHOOKS */}
                  {studioTab === 'pixels' && (
                    <div className="space-y-4">
                      <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-3">
                        <div>
                          <span className="font-bold text-neutral-900 block">Retargeting Pixels (Alphanumeric IDs Only)</span>
                          <p className="text-[11px] text-neutral-500">
                            Fires strictly validated pixel tags on the redirect interstitial before forwarding visitors.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(
                            [
                              ['metaPixelId', 'Meta / Facebook Pixel ID', 'e.g. 123456789012345'],
                              ['googleAdsId', 'Google Ads Conversion ID', 'e.g. AW-123456789'],
                              ['ga4MeasurementId', 'Google Analytics 4 ID', 'e.g. G-XXXXXXXXXX'],
                              ['tiktokPixelId', 'TikTok Pixel ID', 'e.g. CXXXXXXXXXXXXX'],
                              ['linkedinPartnerId', 'LinkedIn Partner ID', 'e.g. 1234567'],
                              ['twitterPixelId', 'X / Twitter Pixel ID', 'e.g. o1234']
                            ] as const
                          ).map(([key, label, ph]) => (
                            <div key={key}>
                              <label className="text-[11px] font-semibold text-neutral-700 block mb-1">{label}</label>
                              <input
                                type="text"
                                placeholder={ph}
                                value={linkPixels[key] || ''}
                                onChange={e => setLinkPixels(prev => ({ ...prev, [key]: e.target.value }))}
                                className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2">
                        <label className="font-bold text-neutral-900 block">Real-Time Click Webhook URL</label>
                        <input
                          type="text"
                          placeholder="https://hooks.yourbackend.com/uvl-click"
                          value={linkWebhookUrl}
                          onChange={e => setLinkWebhookUrl(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                        />
                        <p className="text-[10px] text-neutral-500">
                          Sends a non-blocking JSON POST on confirmed non-blocked clicks. Private/loopback hosts are automatically blocked.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* TAB 4: SECURITY, LIMITS, CLOAKING & SOCIAL OG */}
                  {studioTab === 'security' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2">
                          <label className="font-bold text-neutral-900 block">Passcode Lock (SHA-256)</label>
                          <input
                            type="password"
                            placeholder={
                              linkHasExistingPassword
                                ? 'Leave blank to keep existing passcode'
                                : 'Optional visitor passcode'
                            }
                            value={linkPasscode}
                            onChange={e => setLinkPasscode(e.target.value)}
                            disabled={linkClearPassword}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-900 disabled:opacity-50"
                          />
                          {linkHasExistingPassword && (
                            <label className="flex items-center gap-1.5 text-[11px] text-amber-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={linkClearPassword}
                                onChange={e => setLinkClearPassword(e.target.checked)}
                              />
                              <span>Remove existing passcode protection</span>
                            </label>
                          )}
                        </div>

                        <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2">
                          <label className="font-bold text-neutral-900 block">Maximum Click Cap</label>
                          <input
                            type="number"
                            min={1}
                            placeholder="Unlimited"
                            value={linkMaxClicks}
                            onChange={e => setLinkMaxClicks(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                          />
                          <span className="text-[10px] text-neutral-500 block">
                            Redirects to Expired Fallback (or shows Click Cap notice) once reached.
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Expiration Date & Time</label>
                          <input
                            type="datetime-local"
                            value={linkExpiresAt}
                            onChange={e => setLinkExpiresAt(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 font-mono text-xs text-neutral-900"
                          />
                        </div>

                        <div>
                          <label className="font-semibold text-neutral-800 block mb-1">Expired / Max-Clicks Fallback URL</label>
                          <input
                            type="text"
                            placeholder="https://example.com/offer-ended"
                            value={linkExpiredRedirectUrl}
                            onChange={e => setLinkExpiredRedirectUrl(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 font-mono text-xs text-neutral-900"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 p-3 rounded-xl border border-neutral-200 bg-neutral-50/60 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={linkCloakingEnabled}
                          onChange={e => setLinkCloakingEnabled(e.target.checked)}
                        />
                        <div>
                          <span className="font-bold text-neutral-900 block">Enable URL Cloaking (Embedded Frame)</span>
                          <span className="text-[10px] text-neutral-500">
                            Keeps the UVL short URL visible in the browser bar while rendering destination content (targets disallowing framing retain an Open Directly bar).
                          </span>
                        </div>
                      </label>

                      <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2.5">
                        <span className="font-bold text-neutral-900 block">Social OpenGraph Card Metadata</span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            placeholder="OG Title (e.g. Launch Special)"
                            value={linkSocialPreview.title || ''}
                            onChange={e => setLinkSocialPreview(prev => ({ ...prev, title: e.target.value }))}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-900"
                          />
                          <input
                            type="text"
                            placeholder="OG Image URL (https://...)"
                            value={linkSocialPreview.imageUrl || ''}
                            onChange={e => setLinkSocialPreview(prev => ({ ...prev, imageUrl: e.target.value }))}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs text-neutral-900"
                          />
                        </div>
                        <textarea
                          rows={2}
                          placeholder="OG Description..."
                          value={linkSocialPreview.description || ''}
                          onChange={e => setLinkSocialPreview(prev => ({ ...prev, description: e.target.value }))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-900"
                        />
                      </div>
                    </div>
                  )}

                  {/* TAB 5: CUSTOM QR STUDIO & VCARD 3.0 */}
                  {studioTab === 'qr' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 bg-neutral-100 p-1 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setQrMode('link')}
                            className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                              qrMode === 'link' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                            }`}
                          >
                            Tracking Link QR
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrMode('vcard')}
                            className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                              qrMode === 'vcard' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                            }`}
                          >
                            <Contact size={12} />
                            <span>vCard 3.0 QR</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-[11px] font-semibold text-neutral-700 block mb-1">Foreground Color</label>
                            <input
                              type="color"
                              value={linkQrConfig.fgColor || '#111111'}
                              onChange={e => setLinkQrConfig(prev => ({ ...prev, fgColor: e.target.value }))}
                              className="w-full h-9 rounded-lg border border-neutral-200 cursor-pointer"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-neutral-700 block mb-1">Background Color</label>
                            <input
                              type="color"
                              value={linkQrConfig.bgColor || '#FFFFFF'}
                              onChange={e => setLinkQrConfig(prev => ({ ...prev, bgColor: e.target.value }))}
                              className="w-full h-9 rounded-lg border border-neutral-200 cursor-pointer"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-neutral-700 block mb-1">Module Pattern</label>
                          <div className="flex items-center gap-2">
                            {(['square', 'dots'] as const).map(st => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setLinkQrConfig(prev => ({ ...prev, style: st }))}
                                className={`flex-1 py-1.5 rounded-lg border text-xs font-semibold capitalize cursor-pointer ${
                                  (linkQrConfig.style || 'square') === st
                                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                                    : 'border-neutral-200 bg-white text-neutral-700'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-neutral-700 block mb-1">Center Brand Logo (Opt.)</label>
                          <div className="flex items-center gap-2">
                            <label className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer">
                              Upload PNG / SVG
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={e => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const reader = new FileReader();
                                  reader.onload = () => {
                                    setLinkQrConfig(prev => ({ ...prev, logoDataUrl: String(reader.result || '') }));
                                  };
                                  reader.readAsDataURL(f);
                                }}
                              />
                            </label>
                            {linkQrConfig.logoDataUrl && (
                              <button
                                type="button"
                                onClick={() => setLinkQrConfig(prev => ({ ...prev, logoDataUrl: undefined }))}
                                className="text-[11px] text-red-600 hover:underline cursor-pointer"
                              >
                                Remove Logo
                              </button>
                            )}
                          </div>
                        </div>

                        {qrMode === 'vcard' && (
                          <div className="p-3 rounded-xl border border-neutral-200 bg-neutral-50 space-y-2">
                            <span className="font-bold text-neutral-800 block">vCard 3.0 Contact Details</span>
                            <input
                              type="text"
                              placeholder="Full Name"
                              value={vcardName}
                              onChange={e => setVcardName(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="Organization"
                                value={vcardOrg}
                                onChange={e => setVcardOrg(e.target.value)}
                                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                              />
                              <input
                                type="text"
                                placeholder="Title / Role"
                                value={vcardTitle}
                                onChange={e => setVcardTitle(e.target.value)}
                                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="Phone"
                                value={vcardPhone}
                                onChange={e => setVcardPhone(e.target.value)}
                                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                              />
                              <input
                                type="email"
                                placeholder="Email"
                                value={vcardEmail}
                                onChange={e => setVcardEmail(e.target.value)}
                                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="Website (defaults to this tracking link)"
                              value={vcardWebsite}
                              onChange={e => setVcardWebsite(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-neutral-200 bg-neutral-50 space-y-3">
                        {studioQrPreviewPng ? (
                          <img src={studioQrPreviewPng} alt="Custom QR Preview" className="w-48 h-48 rounded-lg border border-neutral-200 bg-white p-2" />
                        ) : (
                          <div className="w-48 h-48 rounded-lg bg-neutral-200 animate-pulse" />
                        )}

                        <div className="flex items-center gap-2">
                          {studioQrPreviewPng && (
                            <a
                              href={studioQrPreviewPng}
                              download={`uvl-qr-${codeVal}.png`}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1"
                              style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                            >
                              <Download size={12} />
                              <span>PNG</span>
                            </a>
                          )}
                          {studioQrPreviewSvg && (
                            <button
                              type="button"
                              onClick={() => downloadSvgFile(studioQrPreviewSvg, `uvl-qr-${codeVal}.svg`)}
                              className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-neutral-800 hover:bg-neutral-100 flex items-center gap-1 cursor-pointer"
                            >
                              <Download size={12} />
                              <span>SVG</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200">
                    <button
                      type="button"
                      onClick={() => setLinkStudioModalOpen(false)}
                      className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={studioSaving}
                      className="px-4 py-2 rounded-lg text-xs font-semibold shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                      style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                    >
                      <Check size={13} />
                      <span>{studioSaving ? 'Saving...' : editingLinkId ? 'Save Changes' : 'Create Smart Link & QR'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}

      {/* ----------------------------------------------------------------- */}
      {/* 6B. MODAL: BULK CSV IMPORTER                                      */}
      {/* ----------------------------------------------------------------- */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 border border-neutral-200 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-neutral-900">Bulk CSV Link Importer</h2>
                <p className="text-xs text-neutral-500">
                  Paste URLs or CSV rows (`title,destination,slug,folder,utm_source,utm_medium,utm_campaign`). Unsafe hosts/schemes are rejected automatically.
                </p>
              </div>
              <button onClick={() => setBulkModalOpen(false)} className="text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleBulkImportSubmit} className="space-y-3 flex-1 overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <label className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-800 cursor-pointer">
                  Load .CSV / .TXT File
                  <input
                    type="file"
                    accept=".csv,.txt"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const txt = await f.text();
                      setBulkCsvText(txt);
                    }}
                  />
                </label>

                <div className="flex items-center gap-2">
                  <select
                    value={bulkAppId}
                    onChange={e => setBulkAppId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-800"
                  >
                    <option value="">Default / Auto Project</option>
                    {campaignApps.map(a => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  <select
                    value={bulkCampId}
                    onChange={e => setBulkCampId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-800"
                  >
                    <option value="">Default / Auto Campaign</option>
                    {campaigns.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <textarea
                rows={6}
                placeholder={'https://product.com/launch\ntitle,destination,slug,folder,utm_source\nProduct Hunt,https://product.com/ph,ph26,Launch,producthunt'}
                value={bulkCsvText}
                onChange={e => setBulkCsvText(e.target.value)}
                className="w-full p-3 rounded-xl border border-neutral-200 bg-neutral-50 font-mono text-xs text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500"
              />

              {parsedBulkRows.length > 0 && (
                <div className="border border-neutral-200 rounded-xl overflow-hidden max-h-44 overflow-y-auto text-[11px]">
                  <table className="w-full text-left">
                    <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                      <tr>
                        <th className="py-1.5 px-2.5">Status</th>
                        <th className="py-1.5 px-2.5">Title</th>
                        <th className="py-1.5 px-2.5">Destination</th>
                        <th className="py-1.5 px-2.5">Slug</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {parsedBulkRows.map((row, idx) => (
                        <tr key={idx} className={row.valid ? '' : 'bg-red-50/60'}>
                          <td className="py-1.5 px-2.5 font-semibold">
                            {row.valid ? (
                              <span className="text-emerald-700">Valid</span>
                            ) : (
                              <span className="text-red-600" title={row.error}>Rejected</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 truncate max-w-[120px]">{row.title}</td>
                          <td className="py-1.5 px-2.5 font-mono truncate max-w-[200px]">{row.destinationUrl || row.error}</td>
                          <td className="py-1.5 px-2.5 font-mono">{row.customSlug || 'auto'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {bulkStatusMsg && (
                <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
                  {bulkStatusMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={bulkImporting || parsedBulkRows.filter(r => r.valid).length === 0}
                  className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                >
                  {bulkImporting ? 'Importing...' : `Import ${parsedBulkRows.filter(r => r.valid).length} Valid Links`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 6C. MODAL: CREATE CAMPAIGN                                        */}
      {/* ----------------------------------------------------------------- */}
      {createCampaignModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-neutral-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-neutral-900">Create Marketing Campaign</h2>
              <button
                onClick={() => setCreateCampaignModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-800 text-sm font-semibold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCampaignSubmit} className="space-y-3.5">
              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">Campaign Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Campus Ambassadors Fall 2026"
                  value={campName}
                  onChange={e => setCampName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-neutral-800 block mb-1">Source / Channel</label>
                  <select
                    value={campSource}
                    onChange={e => setCampSource(e.target.value as CampaignSource)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                  >
                    <option value="whatsapp">WhatsApp Direct</option>
                    <option value="meta_ads">Meta Ads</option>
                    <option value="instagram">Instagram Ads</option>
                    <option value="google_ads">Google Ads</option>
                    <option value="qr_code">Physical Poster QR</option>
                    <option value="custom">Custom Channel</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-neutral-800 block mb-1">Budget Spend (INR)</label>
                  <input
                    type="number"
                    value={campSpend}
                    onChange={e => setCampSpend(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">UTM Campaign Tag</label>
                <input
                  type="text"
                  placeholder="e.g. campus_2026"
                  value={campUtmCampaign}
                  onChange={e => setCampUtmCampaign(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none font-mono focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setCreateCampaignModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                  style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                >
                  Save Campaign
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 6D. MODAL: CREATE PROJECT (APP / WEBSITE)                         */}
      {/* ----------------------------------------------------------------- */}
      {createAppModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-neutral-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-neutral-900">Create Project (App / Website)</h2>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Links under this project default to <span className="font-mono font-medium text-blue-600">https://&lt;domain&gt;/?c=&lt;code&gt;</span>
                </p>
              </div>
              <button
                onClick={() => setCreateAppModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-800 text-sm font-semibold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAppSubmit} className="space-y-3.5">
              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ziggers or Loop Student"
                  value={appName}
                  onChange={e => setAppName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">Project Website / App Destination URL</label>
                <input
                  type="url"
                  required
                  placeholder="https://app.ziggers.in"
                  value={appWebFallback}
                  onChange={e => setAppWebFallback(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none font-mono focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-neutral-800 block mb-1">Platform</label>
                  <select
                    value={appPlatform}
                    onChange={e => setAppPlatform(e.target.value as AppPlatform)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none"
                  >
                    <option value="flutter">Flutter</option>
                    <option value="web_pwa">Web / PWA</option>
                    <option value="android">Native Android</option>
                    <option value="ios">Native iOS</option>
                    <option value="react_native">React Native</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-neutral-800 block mb-1">Environment</label>
                  <select
                    value={appEnv}
                    onChange={e => setAppEnv(e.target.value as AppEnvironment)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none"
                  >
                    <option value="production">Production</option>
                    <option value="staging">Staging</option>
                    <option value="development">Development</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">Android Package Name (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. in.ziggers.app"
                  value={appPkg}
                  onChange={e => setAppPkg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setCreateAppModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                  style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                >
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 6E. MODAL: ENHANCED QR CODE PREVIEW (PNG + SVG)                   */}
      {/* ----------------------------------------------------------------- */}
      {qrModalState && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center border border-neutral-200 shadow-2xl space-y-4">
            <div>
              <h3 className="text-sm font-bold text-neutral-900">{qrModalState.title}</h3>
              <p className="text-[11px] font-mono text-neutral-500 truncate mt-0.5">{qrModalState.targetUrl}</p>
            </div>

            <div className="p-3 bg-white border border-neutral-200 rounded-xl shadow-xs inline-block mx-auto">
              <img src={qrModalState.pngDataUrl} alt="High Res QR" className="w-52 h-52 mx-auto" />
            </div>

            <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
              <a
                href={qrModalState.pngDataUrl}
                download="uvl-tracking-qr.png"
                className="px-3.5 py-2 rounded-lg text-xs font-semibold shadow-xs flex items-center gap-1.5"
                style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
              >
                <Download size={13} />
                <span>Download PNG</span>
              </a>

              {qrModalState.svgMarkup && (
                <button
                  onClick={() => downloadSvgFile(qrModalState.svgMarkup, 'uvl-tracking-qr.svg')}
                  className="px-3.5 py-2 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-800 hover:bg-neutral-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={13} />
                  <span>SVG</span>
                </button>
              )}

              <button
                onClick={() => setQrModalState(null)}
                className="px-3.5 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 6F. MODAL: SIMULATE EVENT                                         */}
      {/* ----------------------------------------------------------------- */}
      {simModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-2xl space-y-3.5">
            <h3 className="text-sm font-bold text-neutral-900">Simulate Mobile Event Ingestion</h3>
            <p className="text-xs text-neutral-500">
              Simulate an SDK conversion event (first open, signup, purchase) to verify deterministic attribution matching.
            </p>

            <form onSubmit={handleSimulateEvent} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">Event Type</label>
                <select
                  value={simEventName}
                  onChange={e => setSimEventName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none"
                >
                  <option value="first_open">first_open (Measured Install)</option>
                  <option value="signup_completed">signup_completed</option>
                  <option value="kyc_verified">kyc_verified</option>
                  <option value="purchase_completed">purchase_completed</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-neutral-800 block mb-1">Attribution Token (Optional)</label>
                <input
                  type="text"
                  placeholder="Paste uvl_attr_... token from click"
                  value={simToken}
                  onChange={e => setSimToken(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setSimModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                  style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                >
                  Ingest Simulated Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 6G. MODAL: MCP SERVER & LIVE TRACKING GUIDE                       */}
      {/* ----------------------------------------------------------------- */}
      {mcpGuideModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-neutral-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-fadeIn">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Cpu size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">Connect MCP Server & Live Tracking Guide</h3>
                  <p className="text-[11px] text-neutral-500">Click attribution, MCP Linkly rules API, and live test runner</p>
                </div>
              </div>
              <button
                onClick={() => setMcpGuideModalOpen(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-200/50 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex border-b border-neutral-200 bg-neutral-100/50 px-6 gap-2 pt-2 text-xs">
              <button
                onClick={() => setMcpModalTab('explanation')}
                className={`pb-2.5 px-2 font-medium border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                  mcpModalTab === 'explanation'
                    ? 'border-blue-600 text-blue-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                <HelpCircle size={13} />
                <span>How Tracking Works</span>
              </button>
              <button
                onClick={() => setMcpModalTab('mcp')}
                className={`pb-2.5 px-2 font-medium border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                  mcpModalTab === 'mcp'
                    ? 'border-blue-600 text-blue-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                <Terminal size={13} />
                <span>MCP Server Config</span>
              </button>
              <button
                onClick={() => setMcpModalTab('snippet')}
                className={`pb-2.5 px-2 font-medium border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                  mcpModalTab === 'snippet'
                    ? 'border-blue-600 text-blue-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                <Code size={13} />
                <span>Direct Web Snippet</span>
              </button>
              <button
                onClick={() => setMcpModalTab('tester')}
                className={`pb-2.5 px-2 font-medium border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                  mcpModalTab === 'tester'
                    ? 'border-blue-600 text-blue-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                <Zap size={13} />
                <span>Live Test Click</span>
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs text-neutral-700 leading-relaxed flex-1">
              {mcpModalTab === 'explanation' && (
                <div className="space-y-4">
                  <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 space-y-2">
                    <div className="font-semibold text-blue-900 flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-blue-600" />
                      <span>Tracked Redirect Precedence (Linkly Engine):</span>
                    </div>
                    <p className="text-neutral-700 text-[11px] leading-relaxed">
                      Every tracked link <code className="bg-white/80 px-1 py-0.5 rounded font-mono">{window.location.origin}/?c=WPkAs</code> enforces active status, expiry date & click cap limits, SHA-256 passcode locks, Geo country routing, Device/OS targeting, A/B rotator selection, UTM injection, retargeting pixels, webhooks, and cloaking before forwarding visitors.
                    </p>
                  </div>
                </div>
              )}

              {mcpModalTab === 'mcp' && (
                <div className="space-y-3.5">
                  <p className="text-neutral-600">
                    The UVL MCP Server exposes 26 tools including <code className="font-mono text-neutral-900 font-semibold">update_link_rules</code>,{' '}
                    <code className="font-mono text-neutral-900 font-semibold">ingest_click</code>,{' '}
                    <code className="font-mono text-neutral-900 font-semibold">get_link_metrics</code>, and{' '}
                    <code className="font-mono text-neutral-900 font-semibold">diagnose_tracking_link</code>.
                  </p>
                  <pre className="p-3 bg-neutral-900 text-neutral-100 rounded-xl font-mono text-[11px] overflow-x-auto">
{`{
  "mcpServers": {
    "uvl-tracker": {
      "command": "npx",
      "args": [
        "-y",
        "tsx",
        "c:/Users/HP/Desktop/UVL/src/mcp/uvl-mcp-server.ts"
      ]
    }
  }
}`}
                  </pre>
                </div>
              )}

              {mcpModalTab === 'snippet' && (
                <div className="space-y-3.5">
                  <p className="text-neutral-600">
                    Paste this script on external landing pages to ingest conversion / click attribution directly into Supabase:
                  </p>
                  <pre className="p-3 bg-neutral-900 text-neutral-100 rounded-xl font-mono text-[11px] overflow-x-auto leading-normal">
{`(function() {
  const code = new URLSearchParams(window.location.search).get('c');
  if (code) {
    fetch('https://winapknggfwotdazsqla.supabase.co/rest/v1/campaign_clicks', {
      method: 'POST',
      headers: {
        'apikey': 'YOUR_SUPABASE_ANON_KEY',
        'Authorization': 'Bearer YOUR_SUPABASE_ANON_KEY',
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        id: 'clk_' + Date.now(),
        tracking_link_id: code,
        timestamp: new Date().toISOString(),
        platform: /iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'web',
        user_agent: navigator.userAgent
      })
    }).catch(function() {});
  }
})();`}
                  </pre>
                </div>
              )}

              {mcpModalTab === 'tester' && (
                <div className="space-y-4">
                  <p className="text-neutral-600">
                    Test live Linkly routing & click ingestion immediately for any slug:
                  </p>

                  <form
                    onSubmit={async e => {
                      e.preventDefault();
                      if (!testSlugInput.trim()) return;
                      setTestIsLoading(true);
                      setTestStatus(null);
                      try {
                        const res = await ingestClick(testSlugInput.trim(), {
                          userAgent: navigator.userAgent,
                          referrer: document.referrer
                        });
                        if (res.error) {
                          setTestStatus(`Error: ${res.error}`);
                        } else {
                          sound.patchStamp();
                          setTestStatus(
                            `Success! Recorded click for "${testSlugInput.trim()}". Target: ${res.redirectUrl || 'N/A'}`
                          );
                          await refreshAnalytics();
                        }
                      } catch (err: any) {
                        setTestStatus(`Error: ${err?.message || 'Failed to record click'}`);
                      } finally {
                        setTestIsLoading(false);
                      }
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <label className="text-xs font-semibold text-neutral-800 block mb-1">
                        Campaign Code / Slug to Click
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. WPkAs"
                        value={testSlugInput}
                        onChange={e => setTestSlugInput(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 outline-none font-mono focus:ring-1 focus:ring-blue-500 focus:bg-white"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={testIsLoading || !testSlugInput.trim()}
                      className="px-4 py-2 rounded-lg disabled:opacity-50 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                    >
                      <Send size={13} />
                      <span>{testIsLoading ? 'Sending...' : 'Send Test Click'}</span>
                    </button>
                  </form>

                  {testStatus && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-mono break-all ${
                        testStatus.startsWith('Success')
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {testStatus}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-3 border-t border-neutral-100 bg-neutral-50/50 flex items-center justify-end">
              <button
                onClick={() => setMcpGuideModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
