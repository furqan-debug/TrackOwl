import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertCircle,
    ArrowRight,
    Check,
    CheckCircle2,
    ChevronDown,
    Copy,
    Download,
    ExternalLink,
    KeyRound,
    Loader2,
    Plus,
    RefreshCw,
    Search,
    Send,
    Trash2,
    X,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../context/AuthContext';
import { LoadingState, Modal, PageLayout, RefreshButton } from '../components/ui';
import {
    IntegrationBrandIcon,
    type BrandIconKey,
} from '../components/integrations/IntegrationBrandIcon';
import {
    generateSigningSecret,
    integrationsService,
    type IntegrationDeliveryLog,
    type IntegrationEventType,
    type OrgIntegration,
    type ProjectSyncProvider,
    type WebhookProvider,
} from '../services/integrations.service';
import {
    exportPayrollCsv,
    exportSessionsIcs,
    type PayrollPresetId,
} from '../lib/exportPresets';

type TabKey = 'all' | 'alerts' | 'projects' | 'automation' | 'exports';
type DatePresetKey = '7d' | '14d' | 'this_month' | 'last_month';

interface WebhookCatalogEntry {
    provider: WebhookProvider;
    name: string;
    category: 'alerts' | 'automation';
    tagline: string;
    urlPlaceholder: string;
    steps: string[];
    docsUrl?: string;
}

const WEBHOOK_CATALOG: WebhookCatalogEntry[] = [
    {
        provider: 'slack',
        name: 'Slack',
        category: 'alerts',
        tagline: 'Post formatted Owl Lens alerts and shift summaries into any Slack channel.',
        urlPlaceholder: 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXX',
        steps: [
            'Open Slack App Directory and enable Incoming Webhooks on a Slack App.',
            'Choose your destination channel (e.g. #ops-alerts) and copy the Webhook URL.',
            'Paste the URL below, choose your events, save, and click Send Test.',
        ],
        docsUrl: 'https://api.slack.com/messaging/webhooks',
    },
    {
        provider: 'ms_teams',
        name: 'Microsoft Teams',
        category: 'alerts',
        tagline: 'Deliver Adaptive Card notifications for anomalies and attendance into Teams.',
        urlPlaceholder: 'https://prod-00.westus.logic.azure.com:443/workflows/...',
        steps: [
            'In Microsoft Teams, open your channel and choose Workflows → "Post to a channel when a webhook request is received".',
            'Name the workflow "TrackOwl Alerts" and copy the generated HTTPS URL.',
            'Paste the URL below, save, and verify with Send Test.',
        ],
    },
    {
        provider: 'discord',
        name: 'Discord',
        category: 'alerts',
        tagline: 'Send embed alerts into Discord operations channels for remote teams.',
        urlPlaceholder: 'https://discord.com/api/webhooks/1234567890/...',
        steps: [
            'Open your Discord server → Channel Settings → Integrations → Webhooks.',
            'Create a webhook named "TrackOwl" and copy its Webhook URL.',
            'Paste the URL below, save, and click Send Test.',
        ],
    },
    {
        provider: 'google_chat',
        name: 'Google Chat',
        category: 'alerts',
        tagline: 'Route TrackOwl operational alerts straight into Google Workspace spaces.',
        urlPlaceholder: 'https://chat.googleapis.com/v1/spaces/AAAA.../messages?key=...',
        steps: [
            'Open your Google Chat Space → Space menu → Apps & integrations → Webhooks.',
            'Create a webhook named "TrackOwl" and copy its HTTPS URL.',
            'Paste the URL below, select events, and send a test notification.',
        ],
    },
    {
        provider: 'webhook',
        name: 'Zapier / Make / n8n / Custom',
        category: 'automation',
        tagline: 'Connect TrackOwl to 5,000+ apps via HMAC-SHA256 signed JSON webhooks.',
        urlPlaceholder: 'https://hooks.zapier.com/hooks/catch/123456/abcdef/',
        steps: [
            'Create a "Webhooks by Zapier" (Catch Hook), Make Custom Webhook, or n8n Webhook trigger.',
            'Paste the HTTPS endpoint URL below. Every request includes X-TrackOwl-Signature (HMAC-SHA256).',
            'Save and click Send Test so your automation tool captures the sample payload.',
        ],
    },
];

const EVENT_OPTIONS: Array<{ id: IntegrationEventType; label: string; description: string }> = [
    {
        id: 'owl_lens.flagged',
        label: 'Owl Lens anomaly flagged',
        description: 'Fires when Owl Lens flags critical or warning activity patterns.',
    },
    {
        id: 'shift.not_started',
        label: 'Workday not started',
        description: 'Fires when a scheduled member has not started tracking on time.',
    },
    {
        id: 'timesheet.summary',
        label: 'Daily timesheet summary',
        description: 'Fires with daily tracked hour rollups for operations leads.',
    },
];

interface ProjectSyncField {
    key: string;
    label: string;
    placeholder: string;
    required?: boolean;
    type?: 'text' | 'email' | 'url' | 'password';
}

interface ProjectSyncCatalogEntry {
    provider: ProjectSyncProvider;
    name: string;
    tagline: string;
    syncsLabel: string;
    docsUrl: string;
    steps: string[];
    configFields: ProjectSyncField[];
    secretFields: ProjectSyncField[];
}

const PROJECT_SYNC_CATALOG: ProjectSyncCatalogEntry[] = [
    {
        provider: 'github',
        name: 'GitHub',
        tagline: 'Import active repositories as Projects and open issues as To-Dos.',
        syncsLabel: 'Repos → Projects · Issues → To-Dos',
        docsUrl: 'https://github.com/settings/tokens?type=beta',
        steps: [
            'Open GitHub Settings → Developer settings → Personal access tokens (Fine-grained).',
            'Grant Read-only access to Repository Metadata and Issues.',
            'Paste the token below (plus optional Org/Username), save to verify, then click Sync.',
        ],
        configFields: [
            {
                key: 'owner',
                label: 'Organization or username (optional)',
                placeholder: 'e.g. my-org (leave blank for all accessible repos)',
            },
        ],
        secretFields: [
            {
                key: 'token',
                label: 'Personal Access Token',
                placeholder: 'github_pat_...',
                required: true,
                type: 'password',
            },
        ],
    },
    {
        provider: 'jira',
        name: 'Jira Cloud',
        tagline: 'Sync Jira Cloud projects and open issues directly into TrackOwl.',
        syncsLabel: 'Projects → Projects · Issues → To-Dos',
        docsUrl: 'https://id.atlassian.com/manage-profile/security/api-tokens',
        steps: [
            'Open Atlassian Account Security → API tokens and click Create API token.',
            'Enter your Jira Cloud site URL (https://yourteam.atlassian.net) and account email.',
            'Paste the API token below, save to verify, and click Sync.',
        ],
        configFields: [
            {
                key: 'site_url',
                label: 'Jira Cloud site URL',
                placeholder: 'https://yourteam.atlassian.net',
                required: true,
                type: 'url',
            },
            {
                key: 'email',
                label: 'Atlassian account email',
                placeholder: 'ops@company.com',
                required: true,
                type: 'email',
            },
        ],
        secretFields: [
            {
                key: 'token',
                label: 'Atlassian API Token',
                placeholder: 'ATATT3xFfGF0...',
                required: true,
                type: 'password',
            },
        ],
    },
    {
        provider: 'linear',
        name: 'Linear',
        tagline: 'Pull Linear teams as Projects and active issues into TrackOwl To-Dos.',
        syncsLabel: 'Teams → Projects · Issues → To-Dos',
        docsUrl: 'https://linear.app/settings/api',
        steps: [
            'In Linear, go to Settings → Account → Security & Access → Personal API keys.',
            'Create a read-only API key named "TrackOwl".',
            'Paste the key below, verify your account, and sync.',
        ],
        configFields: [],
        secretFields: [
            {
                key: 'token',
                label: 'Linear Personal API Key',
                placeholder: 'lin_api_...',
                required: true,
                type: 'password',
            },
        ],
    },
    {
        provider: 'trello',
        name: 'Trello',
        tagline: 'Import open Trello boards as Projects and cards as TrackOwl To-Dos.',
        syncsLabel: 'Boards → Projects · Cards → To-Dos',
        docsUrl: 'https://trello.com/power-ups/admin',
        steps: [
            'Open Trello Power-Up Admin Portal and copy your API Key.',
            'Click the Token link on the API Key page to generate a free read token.',
            'Paste both values below, verify, and run Sync.',
        ],
        configFields: [],
        secretFields: [
            {
                key: 'api_key',
                label: 'Trello API Key',
                placeholder: '32-character API key',
                required: true,
                type: 'password',
            },
            {
                key: 'token',
                label: 'Trello Token',
                placeholder: 'ATTA...',
                required: true,
                type: 'password',
            },
        ],
    },
    {
        provider: 'clickup',
        name: 'ClickUp',
        tagline: 'Sync ClickUp Lists as Projects and open tasks into TrackOwl To-Dos.',
        syncsLabel: 'Lists → Projects · Tasks → To-Dos',
        docsUrl: 'https://app.clickup.com/settings/apps',
        steps: [
            'In ClickUp, go to Settings → Apps and generate a Personal API Token.',
            'Paste the token below (Workspace ID is optional — defaults to your primary workspace).',
            'Save to verify your account, then click Sync.',
        ],
        configFields: [
            {
                key: 'workspace_id',
                label: 'Workspace / Team ID (optional)',
                placeholder: 'Leave blank to use your first ClickUp workspace',
            },
        ],
        secretFields: [
            {
                key: 'token',
                label: 'Personal API Token',
                placeholder: 'pk_...',
                required: true,
                type: 'password',
            },
        ],
    },
    {
        provider: 'asana',
        name: 'Asana',
        tagline: 'Import active Asana projects and incomplete tasks into TrackOwl.',
        syncsLabel: 'Projects → Projects · Tasks → To-Dos',
        docsUrl: 'https://app.asana.com/0/my-apps',
        steps: [
            'Open Asana Developer Console (My Apps) and create a Personal Access Token.',
            'Paste the token below (Workspace GID is optional — defaults to your primary workspace).',
            'Save to verify and click Sync.',
        ],
        configFields: [
            {
                key: 'workspace_id',
                label: 'Workspace GID (optional)',
                placeholder: 'Leave blank to use your first Asana workspace',
            },
        ],
        secretFields: [
            {
                key: 'token',
                label: 'Personal Access Token',
                placeholder: '2/120...',
                required: true,
                type: 'password',
            },
        ],
    },
    {
        provider: 'gitlab',
        name: 'GitLab',
        tagline: 'Sync GitLab projects and open issues from GitLab.com or self-managed.',
        syncsLabel: 'Projects → Projects · Issues → To-Dos',
        docsUrl: 'https://gitlab.com/-/user_settings/personal_access_tokens',
        steps: [
            'In GitLab, open Preferences → Access Tokens and create a token with read_api scope.',
            'Optional: enter a Group path or custom HTTPS GitLab base URL.',
            'Save to verify your account, then click Sync.',
        ],
        configFields: [
            {
                key: 'group',
                label: 'Group / Namespace (optional)',
                placeholder: 'e.g. my-company (leave blank for all member projects)',
            },
            {
                key: 'base_url',
                label: 'GitLab Base URL (optional)',
                placeholder: 'https://gitlab.com',
                type: 'url',
            },
        ],
        secretFields: [
            {
                key: 'token',
                label: 'Personal Access Token (read_api)',
                placeholder: 'glpat-...',
                required: true,
                type: 'password',
            },
        ],
    },
];

const PAYROLL_PRESETS: Array<{
    id: PayrollPresetId;
    name: string;
    subtitle: string;
    formatLabel: string;
}> = [
    {
        id: 'quickbooks',
        name: 'QuickBooks Online',
        subtitle: 'Daily employee & project hours formatted for QuickBooks import.',
        formatLabel: 'CSV',
    },
    {
        id: 'xero',
        name: 'Xero Payroll',
        subtitle: 'Period-aggregated Ordinary & Overtime rows ready for Xero.',
        formatLabel: 'CSV',
    },
    {
        id: 'gusto',
        name: 'Gusto Payroll',
        subtitle: 'Split first/last name, regular hours, and overtime per pay period.',
        formatLabel: 'CSV',
    },
    {
        id: 'adp',
        name: 'ADP Workforce',
        subtitle: 'Pay-period totals with regular, overtime, and combined hours.',
        formatLabel: 'CSV',
    },
    {
        id: 'deel',
        name: 'Deel',
        subtitle: 'Contractor & EOR daily work logs mapped by worker email.',
        formatLabel: 'CSV',
    },
];

function computeDatePreset(preset: DatePresetKey): { start: string; end: string } {
    const today = new Date();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    if (preset === '7d') {
        const start = new Date(today);
        start.setDate(today.getDate() - 6);
        return { start: fmt(start), end: fmt(today) };
    }
    if (preset === '14d') {
        const start = new Date(today);
        start.setDate(today.getDate() - 13);
        return { start: fmt(start), end: fmt(today) };
    }
    if (preset === 'this_month') {
        const start = new Date(today.getFullYear(), today.getMonth(), 1);
        return { start: fmt(start), end: fmt(today) };
    }
    // last_month
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0);
    return { start: fmt(start), end: fmt(end) };
}

function formatRelativeTime(iso: string | null): string {
    if (!iso) return 'Never';
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
}

function StatusIndicator({
    status,
    enabled,
}: {
    status: OrgIntegration['last_status'];
    enabled: boolean;
}) {
    if (status === 'error') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                Error
            </span>
        );
    }
    if (enabled) {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Connected
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            Paused
        </span>
    );
}

const PRIMARY_BTN =
    'bg-[#001B4D] hover:bg-[#002766] text-white dark:bg-[#FFD700] dark:hover:bg-[#FDE047] dark:text-[#001B4D]';
const SECONDARY_BTN =
    'border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.12] text-slate-900 dark:text-slate-100';
const CARD_SURFACE =
    'rounded-2xl border border-slate-200/90 dark:border-white/12 bg-surface hover:border-slate-300 dark:hover:border-white/25 transition-colors';
const INPUT_BASE =
    'rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:border-[#001B4D] dark:focus:border-[#FFD700] focus:outline-none transition-colors';

export function Integrations() {
    const { profile, organization } = useAuth();
    const orgId = profile?.organization_id ?? organization?.id ?? '';
    const orgName = organization?.name || 'TrackOwl Workspace';

    const [activeTab, setActiveTab] = useState<TabKey>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [integrations, setIntegrations] = useState<OrgIntegration[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [schemaNotice, setSchemaNotice] = useState<string | null>(null);

    // Date range & presets for Payroll CSV & Calendar .ics exports
    const initialRange = useMemo(() => computeDatePreset('14d'), []);
    const [activeDatePreset, setActiveDatePreset] = useState<DatePresetKey | 'custom'>('14d');
    const [exportStart, setExportStart] = useState(initialRange.start);
    const [exportEnd, setExportEnd] = useState(initialRange.end);
    const [exportingKey, setExportingKey] = useState<string | null>(null);
    const [exportFeedback, setExportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // Webhook modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [modalProvider, setModalProvider] = useState<WebhookProvider>('slack');
    const [editingId, setEditingId] = useState<string | undefined>(undefined);
    const [displayName, setDisplayName] = useState('');
    const [webhookUrl, setWebhookUrl] = useState('');
    const [signingSecret, setSigningSecret] = useState('');
    const [selectedEvents, setSelectedEvents] = useState<IntegrationEventType[]>([
        'owl_lens.flagged',
        'shift.not_started',
    ]);
    const [enabled, setEnabled] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
    const [copiedSecret, setCopiedSecret] = useState(false);
    const [deliveryLogs, setDeliveryLogs] = useState<IntegrationDeliveryLog[]>([]);
    const [sampleEventType, setSampleEventType] = useState<'test.ping' | IntegrationEventType>('test.ping');

    // Project Sync modal & quick-sync state
    const [pmModalOpen, setPmModalOpen] = useState(false);
    const [pmProvider, setPmProvider] = useState<ProjectSyncProvider>('github');
    const [pmEditingId, setPmEditingId] = useState<string | undefined>(undefined);
    const [pmConfig, setPmConfig] = useState<Record<string, string>>({});
    const [pmSecrets, setPmSecrets] = useState<Record<string, string>>({});
    const [pmEnabled, setPmEnabled] = useState(true);
    const [pmSaving, setPmSaving] = useState(false);
    const [pmSyncingId, setPmSyncingId] = useState<string | null>(null);
    const [pmError, setPmError] = useState<string | null>(null);
    const [pmFeedback, setPmFeedback] = useState<{ success: boolean; message: string } | null>(null);
    const [pmLogs, setPmLogs] = useState<IntegrationDeliveryLog[]>([]);
    const [pmBanner, setPmBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const loadIntegrations = useCallback(
        async (isManual = false) => {
            if (!orgId) {
                setLoading(false);
                return;
            }
            if (isManual) setRefreshing(true);
            else setLoading(true);
            setSchemaNotice(null);

            try {
                const list = await integrationsService.listIntegrations(orgId);
                setIntegrations(list);
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                if (msg.includes('org_integrations') || msg.includes('does not exist')) {
                    setSchemaNotice(
                        'Run migration 20261216000002_integrations_project_sync.sql in Supabase SQL Editor to enable saving integration configurations. Payroll CSV and Calendar .ics exports work immediately below.'
                    );
                } else {
                    setSchemaNotice(msg);
                }
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [orgId]
    );

    useEffect(() => {
        loadIntegrations();
    }, [loadIntegrations]);

    const applyDatePreset = (preset: DatePresetKey) => {
        const range = computeDatePreset(preset);
        setActiveDatePreset(preset);
        setExportStart(range.start);
        setExportEnd(range.end);
    };

    const openConfigModal = async (provider: WebhookProvider, existing?: OrgIntegration) => {
        const meta = WEBHOOK_CATALOG.find((c) => c.provider === provider)!;
        setModalProvider(provider);
        setEditingId(existing?.id);
        setDisplayName(existing?.display_name || meta.name);
        setWebhookUrl(existing?.config?.webhook_url || '');
        setSigningSecret(
            existing?.config?.signing_secret || (provider === 'webhook' ? generateSigningSecret() : '')
        );
        setSelectedEvents(
            existing?.config?.events && existing.config.events.length > 0
                ? existing.config.events
                : ['owl_lens.flagged', 'shift.not_started']
        );
        setEnabled(existing ? existing.enabled : true);
        setModalError(null);
        setTestResult(null);
        setDeliveryLogs([]);
        setModalOpen(true);

        if (existing?.id && orgId) {
            try {
                const logs = await integrationsService.listDeliveryLogs(orgId, existing.id, 10);
                setDeliveryLogs(logs);
            } catch {
                // Non-blocking
            }
        }
    };

    const openPmModal = async (provider: ProjectSyncProvider, existing?: OrgIntegration) => {
        const meta = PROJECT_SYNC_CATALOG.find((c) => c.provider === provider)!;
        const cfg: Record<string, string> = {};
        for (const f of meta.configFields) {
            cfg[f.key] = String(existing?.config?.[f.key] ?? '');
        }
        setPmProvider(provider);
        setPmEditingId(existing?.id);
        setPmConfig(cfg);
        setPmSecrets({});
        setPmEnabled(existing ? existing.enabled : true);
        setPmError(null);
        setPmFeedback(null);
        setPmLogs([]);
        setPmModalOpen(true);

        if (existing?.id && orgId) {
            try {
                const logs = await integrationsService.listDeliveryLogs(orgId, existing.id, 8);
                setPmLogs(logs);
            } catch {
                // Non-blocking
            }
        }
    };

    const toggleEvent = (eventId: IntegrationEventType) => {
        setSelectedEvents((prev) =>
            prev.includes(eventId) ? prev.filter((e) => e !== eventId) : [...prev, eventId]
        );
    };

    const handleSaveWebhook = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!orgId) return;
        const trimmedUrl = webhookUrl.trim();
        if (!trimmedUrl.startsWith('https://')) {
            setModalError('Webhook URL must start with https://');
            return;
        }
        if (selectedEvents.length === 0) {
            setModalError('Select at least one event to deliver.');
            return;
        }

        setSaving(true);
        setModalError(null);
        setTestResult(null);

        try {
            const saved = await integrationsService.saveWebhookIntegration({
                id: editingId,
                organizationId: orgId,
                provider: modalProvider,
                displayName: displayName.trim() || modalProvider,
                webhookUrl: trimmedUrl,
                events: selectedEvents,
                enabled,
                signingSecret: modalProvider === 'webhook' ? signingSecret : undefined,
                createdBy: profile?.id ?? null,
            });
            setEditingId(saved.id);
            await loadIntegrations(true);
            setTestResult({
                success: true,
                message: 'Saved. Click "Send Test" to verify live delivery.',
            });
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Failed to save integration.');
        } finally {
            setSaving(false);
        }
    };

    const handleSendTest = async () => {
        if (!orgId || !editingId) {
            setModalError('Save the integration first before sending a test ping.');
            return;
        }
        setTesting(true);
        setModalError(null);
        setTestResult(null);
        try {
            const res = await integrationsService.sendTestWebhook(
                orgId,
                editingId,
                sampleEventType
            );
            setTestResult({
                success: res.success,
                message: res.success
                    ? `Test delivered (HTTP ${res.statusCode ?? 200}).`
                    : `Delivery failed: ${res.error || `HTTP ${res.statusCode}`}`,
            });
            const [logs] = await Promise.all([
                integrationsService.listDeliveryLogs(orgId, editingId, 10),
                loadIntegrations(true),
            ]);
            setDeliveryLogs(logs);
        } catch (err) {
            setTestResult({
                success: false,
                message:
                    err instanceof Error
                        ? err.message
                        : 'Could not reach dispatch-integration-webhook Edge Function.',
            });
        } finally {
            setTesting(false);
        }
    };

    const handleDeleteIntegration = async () => {
        if (!orgId || !editingId) return;
        if (!window.confirm(`Disconnect "${displayName}"?`)) return;
        setSaving(true);
        try {
            await integrationsService.deleteIntegration(orgId, editingId);
            setModalOpen(false);
            await loadIntegrations(true);
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Failed to disconnect.');
        } finally {
            setSaving(false);
        }
    };

    const handleSavePm = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!orgId) return;
        setPmSaving(true);
        setPmError(null);
        setPmFeedback(null);

        try {
            const res = await integrationsService.connectProjectIntegration({
                organizationId: orgId,
                provider: pmProvider,
                config: pmConfig,
                secrets: pmSecrets,
                enabled: pmEnabled,
            });
            setPmEditingId(res.integrationId);
            setPmSecrets({});
            await loadIntegrations(true);
            setPmFeedback({
                success: true,
                message: `Verified as ${res.accountLabel || activePmMeta.name}. Click "Sync Now" to import projects & tasks.`,
            });
        } catch (err) {
            setPmError(err instanceof Error ? err.message : 'Could not verify credentials.');
        } finally {
            setPmSaving(false);
        }
    };

    const handleRunPmSync = async (integrationId: string, providerName: string, inModal = false) => {
        if (!orgId) return;
        setPmSyncingId(integrationId);
        if (inModal) {
            setPmError(null);
            setPmFeedback(null);
        } else {
            setPmBanner(null);
        }

        try {
            const res = await integrationsService.syncProjectIntegration(orgId, integrationId);
            const summary = `${providerName} synced: ${res.projectsCreated} new / ${res.projectsUpdated} updated projects, ${res.tasksCreated} new / ${res.tasksUpdated} updated / ${res.tasksClosed} closed tasks.`;
            if (inModal) {
                setPmFeedback({ success: true, message: summary });
                const logs = await integrationsService.listDeliveryLogs(orgId, integrationId, 8);
                setPmLogs(logs);
            } else {
                setPmBanner({ type: 'ok', text: summary });
            }
            await loadIntegrations(true);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Sync failed.';
            if (inModal) {
                setPmFeedback({ success: false, message: msg });
            } else {
                setPmBanner({ type: 'err', text: `${providerName}: ${msg}` });
            }
            await loadIntegrations(true);
        } finally {
            setPmSyncingId(null);
        }
    };

    const handleDeletePm = async () => {
        if (!orgId || !pmEditingId) return;
        if (
            !window.confirm(
                `Disconnect ${activePmMeta.name}? Previously imported projects and tasks in TrackOwl will remain.`
            )
        ) {
            return;
        }
        setPmSaving(true);
        try {
            await integrationsService.deleteIntegration(orgId, pmEditingId);
            setPmModalOpen(false);
            await loadIntegrations(true);
        } catch (err) {
            setPmError(err instanceof Error ? err.message : 'Failed to disconnect.');
        } finally {
            setPmSaving(false);
        }
    };

    const handlePayrollExport = async (presetId: PayrollPresetId, presetName: string) => {
        if (!orgId) return;
        setExportingKey(presetId);
        setExportFeedback(null);
        try {
            const rows = await integrationsService.fetchPayrollExportRows(
                orgId,
                exportStart,
                exportEnd
            );
            if (rows.length === 0) {
                setExportFeedback({
                    type: 'err',
                    text: `No completed sessions found between ${exportStart} and ${exportEnd}.`,
                });
                return;
            }
            const count = exportPayrollCsv(presetId, rows, exportStart, exportEnd);
            setExportFeedback({
                type: 'ok',
                text: `Exported ${count} ${presetName} rows (${exportStart} to ${exportEnd}).`,
            });
        } catch (err) {
            setExportFeedback({
                type: 'err',
                text: err instanceof Error ? err.message : 'Export failed.',
            });
        } finally {
            setExportingKey(null);
        }
    };

    const handleCalendarExport = async () => {
        if (!orgId) return;
        setExportingKey('ical');
        setExportFeedback(null);
        try {
            const events = await integrationsService.fetchCalendarSessions(
                orgId,
                exportStart,
                exportEnd
            );
            if (events.length === 0) {
                setExportFeedback({
                    type: 'err',
                    text: `No completed sessions found between ${exportStart} and ${exportEnd}.`,
                });
                return;
            }
            const count = exportSessionsIcs(events, orgName, exportStart, exportEnd);
            setExportFeedback({
                type: 'ok',
                text: `Downloaded .ics calendar with ${count} tracked sessions (Google Calendar, Outlook, Apple Calendar).`,
            });
        } catch (err) {
            setExportFeedback({
                type: 'err',
                text: err instanceof Error ? err.message : 'Calendar export failed.',
            });
        } finally {
            setExportingKey(null);
        }
    };

    const query = searchQuery.trim().toLowerCase();

    const filteredAlerts = useMemo(
        () =>
            WEBHOOK_CATALOG.filter(
                (c) =>
                    c.category === 'alerts' &&
                    (!query ||
                        c.name.toLowerCase().includes(query) ||
                        c.tagline.toLowerCase().includes(query))
            ),
        [query]
    );

    const filteredProjects = useMemo(
        () =>
            PROJECT_SYNC_CATALOG.filter(
                (c) =>
                    !query ||
                    c.name.toLowerCase().includes(query) ||
                    c.tagline.toLowerCase().includes(query) ||
                    c.syncsLabel.toLowerCase().includes(query)
            ),
        [query]
    );

    const customWebhooks = useMemo(
        () =>
            integrations.filter(
                (i) =>
                    i.provider === 'webhook' &&
                    (!query ||
                        i.display_name.toLowerCase().includes(query) ||
                        String(i.config?.webhook_url || '')
                            .toLowerCase()
                            .includes(query) ||
                        'zapier make n8n webhook'.includes(query))
            ),
        [integrations, query]
    );

    const filteredPayroll = useMemo(
        () =>
            PAYROLL_PRESETS.filter(
                (p) =>
                    !query ||
                    p.name.toLowerCase().includes(query) ||
                    p.subtitle.toLowerCase().includes(query) ||
                    'payroll csv accounting'.includes(query)
            ),
        [query]
    );

    const showCalendarCard =
        !query ||
        'google calendar outlook apple ical ics schedule'.includes(query) ||
        query.includes('cal');

    const connectedCount = useMemo(
        () => integrations.filter((i) => i.enabled).length,
        [integrations]
    );

    const activeCatalogMeta = useMemo(
        () => WEBHOOK_CATALOG.find((c) => c.provider === modalProvider)!,
        [modalProvider]
    );

    const activePmMeta = useMemo(
        () => PROJECT_SYNC_CATALOG.find((c) => c.provider === pmProvider)!,
        [pmProvider]
    );

    const showAlerts = (activeTab === 'all' || activeTab === 'alerts') && filteredAlerts.length > 0;
    const showProjects =
        (activeTab === 'all' || activeTab === 'projects') && filteredProjects.length > 0;
    const showAutomation =
        (activeTab === 'all' || activeTab === 'automation') &&
        (!query || customWebhooks.length > 0 || 'zapier make n8n webhook'.includes(query));
    const showExports =
        (activeTab === 'all' || activeTab === 'exports') &&
        (filteredPayroll.length > 0 || showCalendarCard);

    const hasNoSearchMatches =
        Boolean(query) && !showAlerts && !showProjects && !showAutomation && !showExports;

    const isPmProvider = (p: string): p is ProjectSyncProvider =>
        PROJECT_SYNC_CATALOG.some((c) => c.provider === p);

    return (
        <PageLayout
            title="Integrations"
            description="Connect chat alerts, issue trackers, automation webhooks, and payroll exports."
            actions={
                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => openConfigModal('webhook')}
                        className={clsx(
                            'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer',
                            SECONDARY_BTN
                        )}
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Add Webhook
                    </button>
                    <RefreshButton
                        onClick={() => loadIntegrations(true)}
                        refreshing={refreshing}
                        label="Refresh integrations"
                    />
                </div>
            }
        >
            {loading ? (
                <div className="min-h-[50vh] flex items-center justify-center">
                    <LoadingState />
                </div>
            ) : (
                <div className="space-y-8 pb-20">
                    {schemaNotice && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-sm text-text-main">
                            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            <p className="leading-relaxed">{schemaNotice}</p>
                        </div>
                    )}

                    {/* ACTIVE CONNECTIONS STRIP (Only visible when org has configured integrations) */}
                    {integrations.length > 0 && !query && activeTab === 'all' && (
                        <section className="rounded-2xl border border-slate-200/90 dark:border-white/12 bg-surface p-5 space-y-3.5">
                            <div className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2.5">
                                    <h2 className="text-[14px] font-semibold text-text-main">
                                        Active connections
                                    </h2>
                                    <span className="px-2 py-0.5 rounded-full bg-surface-hover border border-border text-[11px] font-semibold text-text-muted tabular-nums">
                                        {connectedCount}
                                    </span>
                                </div>
                                <span className="text-xs text-text-muted hidden sm:inline">
                                    Quick sync &amp; status overview
                                </span>
                            </div>

                            <div className="divide-y divide-border border-t border-border">
                                {integrations.map((conn) => {
                                    const pm = isPmProvider(conn.provider);
                                    const isSyncing = pmSyncingId === conn.id;
                                    const accountLabel =
                                        typeof conn.config?.account_label === 'string'
                                            ? conn.config.account_label
                                            : '';

                                    return (
                                        <div
                                            key={conn.id}
                                            className="py-3 first:pt-3 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <IntegrationBrandIcon
                                                    brand={conn.provider as BrandIconKey}
                                                    size="sm"
                                                />
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2.5 flex-wrap">
                                                        <span className="text-[14px] font-semibold text-text-main truncate">
                                                            {conn.display_name}
                                                        </span>
                                                        <StatusIndicator
                                                            status={conn.last_status}
                                                            enabled={conn.enabled}
                                                        />
                                                    </div>
                                                    <p className="text-xs text-text-muted truncate tabular-nums">
                                                        {accountLabel ? `${accountLabel} · ` : ''}
                                                        {conn.last_synced_at
                                                            ? `Last activity ${formatRelativeTime(conn.last_synced_at)}`
                                                            : 'Not yet synced'}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                {pm && conn.enabled && (
                                                    <button
                                                        type="button"
                                                        disabled={isSyncing}
                                                        onClick={() =>
                                                            handleRunPmSync(
                                                                conn.id,
                                                                conn.display_name
                                                            )
                                                        }
                                                        className={clsx(
                                                            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer',
                                                            PRIMARY_BTN
                                                        )}
                                                    >
                                                        {isSyncing ? (
                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                        ) : (
                                                            <RefreshCw className="w-3 h-3" />
                                                        )}
                                                        Sync now
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        pm
                                                            ? openPmModal(
                                                                  conn.provider as ProjectSyncProvider,
                                                                  conn
                                                              )
                                                            : openConfigModal(
                                                                  conn.provider as WebhookProvider,
                                                                  conn
                                                              )
                                                    }
                                                    className={clsx(
                                                        'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                                                        SECONDARY_BTN
                                                    )}
                                                >
                                                    Configure
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {/* UNIFIED FILTER TABS + INSTANT SEARCH TOOLBAR */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-3">
                        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                            {(
                                [
                                    { id: 'all', label: 'All' },
                                    { id: 'alerts', label: 'Alerts & Chat' },
                                    { id: 'projects', label: 'Project Sync' },
                                    { id: 'automation', label: 'Webhooks' },
                                    { id: 'exports', label: 'Payroll & Calendar' },
                                ] as Array<{ id: TabKey; label: string }>
                            ).map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={clsx(
                                        'shrink-0 px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        activeTab === tab.id
                                            ? clsx(PRIMARY_BTN, 'font-semibold')
                                            : 'text-text-muted hover:text-text-main hover:bg-surface-hover'
                                    )}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        <div className="relative w-full lg:w-64 shrink-0">
                            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search integrations..."
                                aria-label="Search integrations"
                                className={clsx('w-full pl-9 pr-8 py-1.5 text-[13.5px]', INPUT_BASE)}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear search"
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* SYNC RESULT BANNER (With direct View Projects / View To-Dos links) */}
                    {pmBanner && (
                        <div
                            className={clsx(
                                'rounded-xl border px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3',
                                pmBanner.type === 'ok'
                                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            )}
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                {pmBanner.type === 'ok' ? (
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                ) : (
                                    <AlertCircle className="w-4 h-4 shrink-0" />
                                )}
                                <span>{pmBanner.text}</span>
                            </div>
                            {pmBanner.type === 'ok' && (
                                <div className="flex items-center gap-4 text-xs font-semibold shrink-0">
                                    <Link
                                        to="/dashboard/projects"
                                        className="inline-flex items-center gap-1 underline underline-offset-2 hover:opacity-80"
                                    >
                                        View Projects <ArrowRight className="w-3 h-3" />
                                    </Link>
                                    <Link
                                        to="/dashboard/projects/todos"
                                        className="inline-flex items-center gap-1 underline underline-offset-2 hover:opacity-80"
                                    >
                                        View To-Dos <ArrowRight className="w-3 h-3" />
                                    </Link>
                                </div>
                            )}
                        </div>
                    )}

                    {/* EMPTY SEARCH STATE */}
                    {hasNoSearchMatches && (
                        <div className="rounded-2xl border border-border bg-surface py-14 px-6 text-center space-y-2">
                            <p className="text-[15px] font-semibold text-text-main">
                                No integrations match &ldquo;{searchQuery}&rdquo;
                            </p>
                            <p className="text-sm text-text-muted">
                                Try searching for Slack, GitHub, Jira, QuickBooks, or clear your filter.
                            </p>
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setActiveTab('all');
                                }}
                                className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline cursor-pointer"
                            >
                                Reset filters
                            </button>
                        </div>
                    )}

                    {/* SECTION 1: ALERTS & CHAT */}
                    {showAlerts && (
                        <section className="space-y-3.5">
                            <div>
                                <h2 className="text-[15px] font-semibold text-text-main">
                                    Alerts &amp; team chat
                                </h2>
                                <p className="text-[13px] text-text-muted mt-0.5">
                                    Route Owl Lens flags and missed-shift alerts to your team channels via incoming webhooks.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {filteredAlerts.map((item) => {
                                    const existing = integrations.find(
                                        (i) => i.provider === item.provider
                                    );
                                    return (
                                        <div
                                            key={item.provider}
                                            className={clsx(CARD_SURFACE, 'p-5 flex flex-col justify-between gap-4')}
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <IntegrationBrandIcon brand={item.provider} />
                                                        <div className="min-w-0">
                                                            <h3 className="text-[15px] font-semibold text-text-main truncate">
                                                                {item.name}
                                                            </h3>
                                                            <span className="text-xs text-text-muted">
                                                                Incoming webhook
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {existing && (
                                                        <StatusIndicator
                                                            status={existing.last_status}
                                                            enabled={existing.enabled}
                                                        />
                                                    )}
                                                </div>
                                                <p className="text-[13.5px] text-text-muted leading-relaxed">
                                                    {item.tagline}
                                                </p>
                                            </div>

                                            <div className="pt-3.5 border-t border-border flex items-center justify-between gap-3">
                                                <span className="text-xs text-text-muted tabular-nums">
                                                    {existing?.last_synced_at
                                                        ? `Sent ${formatRelativeTime(existing.last_synced_at)}`
                                                        : 'Instant setup'}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => openConfigModal(item.provider, existing)}
                                                    className={clsx(
                                                        'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                                                        existing ? SECONDARY_BTN : PRIMARY_BTN
                                                    )}
                                                >
                                                    {existing ? 'Configure' : 'Connect'}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {/* SECTION 2: PROJECT & ISSUE SYNC */}
                    {showProjects && (
                        <section className="space-y-3.5">
                            <div>
                                <h2 className="text-[15px] font-semibold text-text-main">
                                    Project &amp; issue sync
                                </h2>
                                <p className="text-[13px] text-text-muted mt-0.5">
                                    Import active projects and open tasks into TrackOwl using read-only personal or workspace API tokens.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {filteredProjects.map((item) => {
                                    const existing = integrations.find(
                                        (i) => i.provider === item.provider
                                    );
                                    const isConnected = Boolean(existing?.enabled);
                                    const accountLabel =
                                        typeof existing?.config?.account_label === 'string'
                                            ? existing.config.account_label
                                            : '';
                                    const isSyncing = Boolean(
                                        existing && pmSyncingId === existing.id
                                    );

                                    return (
                                        <div
                                            key={item.provider}
                                            className={clsx(CARD_SURFACE, 'p-5 flex flex-col justify-between gap-4')}
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <IntegrationBrandIcon brand={item.provider} />
                                                        <div className="min-w-0">
                                                            <h3 className="text-[15px] font-semibold text-text-main truncate">
                                                                {item.name}
                                                            </h3>
                                                            <span className="text-xs text-text-muted block truncate">
                                                                {accountLabel || item.syncsLabel}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {existing && (
                                                        <StatusIndicator
                                                            status={existing.last_status}
                                                            enabled={existing.enabled}
                                                        />
                                                    )}
                                                </div>
                                                <p className="text-[13.5px] text-text-muted leading-relaxed">
                                                    {item.tagline}
                                                </p>
                                            </div>

                                            <div className="pt-3.5 border-t border-border flex items-center justify-between gap-2">
                                                <span className="text-xs text-text-muted tabular-nums truncate">
                                                    {existing?.last_synced_at
                                                        ? `Synced ${formatRelativeTime(existing.last_synced_at)}`
                                                        : 'API token'}
                                                </span>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    {existing && isConnected && (
                                                        <button
                                                            type="button"
                                                            disabled={isSyncing}
                                                            onClick={() =>
                                                                handleRunPmSync(existing.id, item.name)
                                                            }
                                                            className={clsx(
                                                                'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60 transition-colors cursor-pointer',
                                                                PRIMARY_BTN
                                                            )}
                                                        >
                                                            {isSyncing ? (
                                                                <Loader2 className="w-3 h-3 animate-spin" />
                                                            ) : (
                                                                <RefreshCw className="w-3 h-3" />
                                                            )}
                                                            Sync
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => openPmModal(item.provider, existing)}
                                                        className={clsx(
                                                            'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                                                            existing ? SECONDARY_BTN : PRIMARY_BTN
                                                        )}
                                                    >
                                                        {existing ? 'Configure' : 'Connect'}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {/* SECTION 3: AUTOMATION & SIGNED WEBHOOKS */}
                    {showAutomation && (
                        <section className="space-y-3.5">
                            <div className="flex flex-wrap items-end justify-between gap-3">
                                <div>
                                    <h2 className="text-[15px] font-semibold text-text-main">
                                        Automation &amp; custom webhooks
                                    </h2>
                                    <p className="text-[13px] text-text-muted mt-0.5">
                                        Send HMAC-SHA256 signed JSON events to Zapier, Make, n8n, or your internal API.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => openConfigModal('webhook')}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    New endpoint
                                </button>
                            </div>

                            {customWebhooks.length === 0 ? (
                                <div className="rounded-2xl border border-border bg-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="flex items-start gap-3.5 min-w-0">
                                        <IntegrationBrandIcon brand="webhook" />
                                        <div className="min-w-0">
                                            <h3 className="text-[15px] font-semibold text-text-main">
                                                Zapier, Make, n8n &amp; Custom Webhooks
                                            </h3>
                                            <p className="text-[13.5px] text-text-muted mt-0.5 max-w-xl leading-relaxed">
                                                Connect TrackOwl to 5,000+ tools (HubSpot, Notion, Google Sheets, Airtable) with signed JSON payloads and live delivery logs.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openConfigModal('webhook')}
                                        className={clsx(
                                            'px-4 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer',
                                            PRIMARY_BTN
                                        )}
                                    >
                                        Add Webhook
                                    </button>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                    {customWebhooks.map((hook) => (
                                        <div
                                            key={hook.id}
                                            className="rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <IntegrationBrandIcon brand="webhook" />
                                                        <div className="min-w-0">
                                                            <h3 className="text-[15px] font-semibold text-text-main truncate">
                                                                {hook.display_name}
                                                            </h3>
                                                            <p className="text-xs text-text-muted truncate font-mono">
                                                                {hook.config?.webhook_url || 'No URL'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <StatusIndicator
                                                        status={hook.last_status}
                                                        enabled={hook.enabled}
                                                    />
                                                </div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {(hook.config?.events || []).map((ev) => (
                                                        <span
                                                            key={ev}
                                                            className="px-2 py-0.5 rounded-md bg-main border border-border text-[11px] text-text-muted font-mono"
                                                        >
                                                            {ev}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="pt-3.5 border-t border-border flex items-center justify-between gap-3">
                                                <span className="text-xs text-text-muted tabular-nums">
                                                    Sent {formatRelativeTime(hook.last_synced_at)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => openConfigModal('webhook', hook)}
                                                    className={clsx(
                                                        'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                                                        SECONDARY_BTN
                                                    )}
                                                >
                                                    Configure
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {/* SECTION 4: PAYROLL, ACCOUNTING & CALENDAR EXPORTS */}
                    {showExports && (
                        <section className="space-y-4">
                            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
                                <div>
                                    <h2 className="text-[15px] font-semibold text-text-main">
                                        Payroll, accounting &amp; calendar exports
                                    </h2>
                                    <p className="text-[13px] text-text-muted mt-0.5">
                                        Download provider-formatted CSV files and RFC 5545 calendar feeds directly from tracked sessions.
                                    </p>
                                </div>

                                {/* Compact Pay-Period Selector Bar */}
                                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/12 bg-surface p-1.5">
                                    <div className="flex items-center gap-1">
                                        {(
                                            [
                                                { id: '7d', label: 'Last 7d' },
                                                { id: '14d', label: 'Last 14d' },
                                                { id: 'this_month', label: 'This month' },
                                                { id: 'last_month', label: 'Last month' },
                                            ] as Array<{ id: DatePresetKey; label: string }>
                                        ).map((p) => (
                                            <button
                                                key={p.id}
                                                type="button"
                                                onClick={() => applyDatePreset(p.id)}
                                                className={clsx(
                                                    'px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                                    activeDatePreset === p.id
                                                        ? clsx(PRIMARY_BTN, 'font-semibold')
                                                        : 'text-text-muted hover:text-text-main hover:bg-surface-hover'
                                                )}
                                            >
                                                {p.label}
                                            </button>
                                        ))}
                                    </div>
                                    <span className="hidden sm:block h-4 w-px bg-border" />
                                    <div className="flex items-center gap-1.5 px-1 text-xs">
                                        <input
                                            type="date"
                                            value={exportStart}
                                            onChange={(e) => {
                                                setExportStart(e.target.value);
                                                setActiveDatePreset('custom');
                                            }}
                                            aria-label="Export start date"
                                            className={clsx(
                                                'px-2 py-1 text-xs tabular-nums dark:[color-scheme:dark]',
                                                INPUT_BASE
                                            )}
                                        />
                                        <span className="text-text-muted">to</span>
                                        <input
                                            type="date"
                                            value={exportEnd}
                                            onChange={(e) => {
                                                setExportEnd(e.target.value);
                                                setActiveDatePreset('custom');
                                            }}
                                            aria-label="Export end date"
                                            className={clsx(
                                                'px-2 py-1 text-xs tabular-nums dark:[color-scheme:dark]',
                                                INPUT_BASE
                                            )}
                                        />
                                    </div>
                                </div>
                            </div>

                            {exportFeedback && (
                                <div
                                    className={clsx(
                                        'rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5',
                                        exportFeedback.type === 'ok'
                                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                            : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                    )}
                                >
                                    {exportFeedback.type === 'ok' ? (
                                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>{exportFeedback.text}</span>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {filteredPayroll.map((preset) => (
                                    <div
                                        key={preset.id}
                                        className={clsx(CARD_SURFACE, 'p-5 flex flex-col justify-between gap-4')}
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <IntegrationBrandIcon brand={preset.id} />
                                                    <div className="min-w-0">
                                                        <h3 className="text-[15px] font-semibold text-text-main truncate">
                                                            {preset.name}
                                                        </h3>
                                                        <span className="text-xs text-text-muted">
                                                            Payroll &amp; accounting · {preset.formatLabel}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                            <p className="text-[13.5px] text-text-muted leading-relaxed">
                                                {preset.subtitle}
                                            </p>
                                        </div>

                                        <div className="pt-3.5 border-t border-border flex items-center justify-end">
                                            <button
                                                type="button"
                                                disabled={exportingKey === preset.id}
                                                onClick={() => handlePayrollExport(preset.id, preset.name)}
                                                className={clsx(
                                                    'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer',
                                                    SECONDARY_BTN
                                                )}
                                            >
                                                {exportingKey === preset.id ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : (
                                                    <Download className="w-3.5 h-3.5" />
                                                )}
                                                Export CSV
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                {showCalendarCard && (
                                    <div className={clsx(CARD_SURFACE, 'p-5 flex flex-col justify-between gap-4')}>
                                        <div className="space-y-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <IntegrationBrandIcon brand="ical" />
                                                <div className="min-w-0">
                                                    <h3 className="text-[15px] font-semibold text-text-main truncate">
                                                        Google / Outlook / Apple Calendar
                                                    </h3>
                                                    <span className="text-xs text-text-muted">
                                                        Standard iCal feed · .ics
                                                    </span>
                                                </div>
                                            </div>
                                            <p className="text-[13.5px] text-text-muted leading-relaxed">
                                                Download tracked work sessions for the selected range as an RFC 5545 calendar file.
                                            </p>
                                        </div>

                                        <div className="pt-3.5 border-t border-border flex items-center justify-end">
                                            <button
                                                type="button"
                                                disabled={exportingKey === 'ical'}
                                                onClick={handleCalendarExport}
                                                className={clsx(
                                                    'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer',
                                                    SECONDARY_BTN
                                                )}
                                            >
                                                {exportingKey === 'ical' ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : (
                                                    <Download className="w-3.5 h-3.5" />
                                                )}
                                                Download .ics
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>
                    )}
                </div>
            )}

            {/* WEBHOOK CONFIGURATION MODAL */}
            <Modal
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                title={`${editingId ? 'Configure' : 'Connect'} ${activeCatalogMeta.name}`}
                subtitle={activeCatalogMeta.tagline}
                maxWidth="max-w-xl"
                height="h-auto"
                footer={
                    <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                        <div>
                            {editingId && (
                                <button
                                    type="button"
                                    onClick={handleDeleteIntegration}
                                    disabled={saving || testing}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Disconnect
                                </button>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {editingId && (
                                <div className="flex items-center gap-1.5">
                                    <select
                                        value={sampleEventType}
                                        onChange={(e) =>
                                            setSampleEventType(
                                                e.target.value as 'test.ping' | IntegrationEventType
                                            )
                                        }
                                        aria-label="Sample event to test"
                                        className={clsx('px-2.5 py-2 text-xs font-medium', INPUT_BASE)}
                                    >
                                        <option value="test.ping">Test ping</option>
                                        <option value="owl_lens.flagged">Owl Lens alert</option>
                                        <option value="shift.not_started">Missed shift</option>
                                        <option value="timesheet.summary">Daily summary</option>
                                    </select>
                                    <button
                                        type="button"
                                        onClick={handleSendTest}
                                        disabled={testing || saving}
                                        className={clsx(
                                            'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer',
                                            SECONDARY_BTN
                                        )}
                                    >
                                        {testing ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                            <Send className="w-3.5 h-3.5" />
                                        )}
                                        Send Test
                                    </button>
                                </div>
                            )}
                            <button
                                type="submit"
                                form="webhook-integration-form"
                                disabled={saving || testing}
                                className={clsx(
                                    'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer',
                                    PRIMARY_BTN
                                )}
                            >
                                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                Save Configuration
                            </button>
                        </div>
                    </div>
                }
            >
                <form id="webhook-integration-form" onSubmit={handleSaveWebhook} className="space-y-5">
                    {/* Brand + Collapsible Setup Guide */}
                    <details
                        open={!editingId}
                        className="group rounded-xl border border-border bg-main px-4 py-3"
                    >
                        <summary className="flex items-center justify-between gap-3 cursor-pointer list-none">
                            <div className="flex items-center gap-2.5">
                                <IntegrationBrandIcon brand={modalProvider} size="sm" />
                                <span className="text-xs font-semibold text-text-main">
                                    Setup instructions
                                </span>
                            </div>
                            <div className="flex items-center gap-3">
                                {activeCatalogMeta.docsUrl && (
                                    <a
                                        href={activeCatalogMeta.docsUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                    >
                                        Docs <ExternalLink className="w-3 h-3" />
                                    </a>
                                )}
                                <ChevronDown className="w-4 h-4 text-text-muted transition-transform group-open:rotate-180" />
                            </div>
                        </summary>
                        <ol className="mt-3 pt-3 border-t border-border list-decimal list-inside space-y-1.5 text-xs text-text-muted leading-relaxed">
                            {activeCatalogMeta.steps.map((step, i) => (
                                <li key={i}>{step}</li>
                            ))}
                        </ol>
                    </details>

                    {modalError && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
                            {modalError}
                        </div>
                    )}

                    {testResult && (
                        <div
                            className={clsx(
                                'rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2',
                                testResult.success
                                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            )}
                        >
                            {testResult.success ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                            ) : (
                                <AlertCircle className="w-4 h-4 shrink-0" />
                            )}
                            <span>{testResult.message}</span>
                        </div>
                    )}

                    {modalProvider === 'webhook' && (
                        <div>
                            <label
                                htmlFor="int-display-name"
                                className="block text-xs font-medium text-text-main mb-1.5"
                            >
                                Connection name
                            </label>
                            <input
                                id="int-display-name"
                                type="text"
                                required
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                placeholder="e.g. Zapier — Operations Sheet"
                                className="w-full rounded-lg border border-border bg-main px-3 py-2 text-sm text-text-main focus:border-primary focus:outline-none"
                            />
                        </div>
                    )}

                    <div>
                        <label
                            htmlFor="int-webhook-url"
                            className="block text-xs font-medium text-text-main mb-1.5"
                        >
                            Webhook URL (HTTPS)
                        </label>
                        <input
                            id="int-webhook-url"
                            type="url"
                            required
                            value={webhookUrl}
                            onChange={(e) => setWebhookUrl(e.target.value)}
                            placeholder={activeCatalogMeta.urlPlaceholder}
                            className="w-full rounded-lg border border-border bg-main px-3 py-2 text-sm text-text-main font-mono focus:border-primary focus:outline-none"
                        />
                    </div>

                    {modalProvider === 'webhook' && (
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-medium text-text-main flex items-center gap-1.5">
                                    <KeyRound className="w-3.5 h-3.5 text-text-muted" />
                                    HMAC-SHA256 Signing Secret
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setSigningSecret(generateSigningSecret())}
                                    className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-main cursor-pointer"
                                >
                                    <RefreshCw className="w-3 h-3" />
                                    Regenerate
                                </button>
                            </div>
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    readOnly
                                    value={signingSecret}
                                    className="flex-1 rounded-lg border border-border bg-surface-hover px-3 py-2 text-xs text-text-main font-mono"
                                />
                                <button
                                    type="button"
                                    onClick={async () => {
                                        try {
                                            await navigator.clipboard.writeText(signingSecret);
                                            setCopiedSecret(true);
                                            window.setTimeout(() => setCopiedSecret(false), 1800);
                                        } catch {
                                            // Ignore clipboard restrictions
                                        }
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border bg-main hover:bg-surface-hover text-xs font-medium text-text-main cursor-pointer"
                                >
                                    {copiedSecret ? (
                                        <>
                                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                                            Copied
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-3.5 h-3.5" />
                                            Copy
                                        </>
                                    )}
                                </button>
                            </div>
                            <p className="mt-1 text-[11px] text-text-muted">
                                Verify incoming requests with the <code>X-TrackOwl-Signature</code> header.
                            </p>
                        </div>
                    )}

                    {/* Event Subscriptions */}
                    <div className="space-y-2">
                        <p className="text-xs font-medium text-text-main">Events to deliver</p>
                        <div className="divide-y divide-border rounded-xl border border-border bg-main overflow-hidden">
                            {EVENT_OPTIONS.map((ev) => {
                                const checked = selectedEvents.includes(ev.id);
                                return (
                                    <label
                                        key={ev.id}
                                        className="flex items-start gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-surface-hover transition-colors"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleEvent(ev.id)}
                                            className="mt-0.5 rounded border-border accent-primary"
                                        />
                                        <div className="min-w-0">
                                            <div className="text-xs font-semibold text-text-main">
                                                {ev.label}
                                            </div>
                                            <div className="text-[11px] text-text-muted">
                                                {ev.description}
                                            </div>
                                        </div>
                                    </label>
                                );
                            })}
                        </div>
                    </div>

                    {/* Tactile Active Switch */}
                    <div className="flex items-center justify-between rounded-xl border border-border bg-main px-3.5 py-2.5">
                        <span className="text-xs font-medium text-text-main">
                            Active deliveries
                        </span>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            onClick={() => setEnabled((v) => !v)}
                            className={clsx(
                                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer',
                                enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                            )}
                        >
                            <span
                                className={clsx(
                                    'inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform',
                                    enabled ? 'translate-x-4.5' : 'translate-x-1'
                                )}
                            />
                        </button>
                    </div>

                    {/* Recent Delivery Logs */}
                    {deliveryLogs.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-border">
                            <p className="text-xs font-semibold text-text-main">
                                Recent deliveries
                            </p>
                            <div className="divide-y divide-border rounded-xl border border-border bg-main max-h-40 overflow-y-auto slim-scrollbar">
                                {deliveryLogs.map((log) => (
                                    <div
                                        key={log.id}
                                        className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span
                                                className={clsx(
                                                    'w-2 h-2 rounded-full shrink-0',
                                                    log.success ? 'bg-emerald-500' : 'bg-amber-500'
                                                )}
                                            />
                                            <span className="font-mono text-text-main truncate">
                                                {log.event_type}
                                            </span>
                                            {log.status_code && (
                                                <span className="text-text-muted tabular-nums">
                                                    HTTP {log.status_code}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-text-muted tabular-nums shrink-0">
                                            {formatRelativeTime(log.created_at)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </form>
            </Modal>

            {/* PROJECT & TASK SYNC CONFIGURATION MODAL */}
            <Modal
                isOpen={pmModalOpen}
                onClose={() => setPmModalOpen(false)}
                title={`${pmEditingId ? 'Configure' : 'Connect'} ${activePmMeta.name}`}
                subtitle={activePmMeta.tagline}
                maxWidth="max-w-xl"
                height="h-auto"
                footer={
                    <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                        <div>
                            {pmEditingId && (
                                <button
                                    type="button"
                                    onClick={handleDeletePm}
                                    disabled={pmSaving || pmSyncingId === pmEditingId}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Disconnect
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-2.5">
                            {pmEditingId && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        handleRunPmSync(pmEditingId, activePmMeta.name, true)
                                    }
                                    disabled={pmSyncingId === pmEditingId || pmSaving}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-medium text-text-main transition-colors disabled:opacity-60 cursor-pointer"
                                >
                                    {pmSyncingId === pmEditingId ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <RefreshCw className="w-3.5 h-3.5" />
                                    )}
                                    Sync Now
                                </button>
                            )}
                            <button
                                type="submit"
                                form="pm-sync-integration-form"
                                disabled={pmSaving || pmSyncingId === pmEditingId}
                                className={clsx(
                                    'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer',
                                    PRIMARY_BTN
                                )}
                            >
                                {pmSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                Save &amp; Verify
                            </button>
                        </div>
                    </div>
                }
            >
                <form id="pm-sync-integration-form" onSubmit={handleSavePm} className="space-y-5">
                    {/* Brand + Collapsible Setup Guide */}
                    <details
                        open={!pmEditingId}
                        className="group rounded-xl border border-border bg-main px-4 py-3"
                    >
                        <summary className="flex items-center justify-between gap-3 cursor-pointer list-none">
                            <div className="flex items-center gap-2.5">
                                <IntegrationBrandIcon brand={pmProvider} size="sm" />
                                <span className="text-xs font-semibold text-text-main">
                                    Setup instructions
                                </span>
                            </div>
                            <div className="flex items-center gap-3">
                                <a
                                    href={activePmMeta.docsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                >
                                    Get token <ExternalLink className="w-3 h-3" />
                                </a>
                                <ChevronDown className="w-4 h-4 text-text-muted transition-transform group-open:rotate-180" />
                            </div>
                        </summary>
                        <ol className="mt-3 pt-3 border-t border-border list-decimal list-inside space-y-1.5 text-xs text-text-muted leading-relaxed">
                            {activePmMeta.steps.map((step, i) => (
                                <li key={i}>{step}</li>
                            ))}
                        </ol>
                    </details>

                    {pmError && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
                            {pmError}
                        </div>
                    )}

                    {pmFeedback && (
                        <div
                            className={clsx(
                                'rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2',
                                pmFeedback.success
                                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            )}
                        >
                            {pmFeedback.success ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                            ) : (
                                <AlertCircle className="w-4 h-4 shrink-0" />
                            )}
                            <span>{pmFeedback.message}</span>
                        </div>
                    )}

                    {activePmMeta.configFields.map((field) => (
                        <div key={field.key}>
                            <label
                                htmlFor={`pm-cfg-${field.key}`}
                                className="block text-xs font-medium text-text-main mb-1.5"
                            >
                                {field.label}
                            </label>
                            <input
                                id={`pm-cfg-${field.key}`}
                                type={field.type || 'text'}
                                required={field.required}
                                value={pmConfig[field.key] ?? ''}
                                onChange={(e) =>
                                    setPmConfig((prev) => ({
                                        ...prev,
                                        [field.key]: e.target.value,
                                    }))
                                }
                                placeholder={field.placeholder}
                                className="w-full rounded-lg border border-border bg-main px-3 py-2 text-sm text-text-main focus:border-primary focus:outline-none"
                            />
                        </div>
                    ))}

                    {activePmMeta.secretFields.map((field) => (
                        <div key={field.key}>
                            <label
                                htmlFor={`pm-sec-${field.key}`}
                                className="block text-xs font-medium text-text-main mb-1.5 flex items-center gap-1.5"
                            >
                                <KeyRound className="w-3.5 h-3.5 text-text-muted" />
                                {field.label}
                            </label>
                            <input
                                id={`pm-sec-${field.key}`}
                                type="password"
                                autoComplete="off"
                                required={field.required && !pmEditingId}
                                value={pmSecrets[field.key] ?? ''}
                                onChange={(e) =>
                                    setPmSecrets((prev) => ({
                                        ...prev,
                                        [field.key]: e.target.value,
                                    }))
                                }
                                placeholder={
                                    pmEditingId
                                        ? 'Stored securely — leave blank to keep existing token'
                                        : field.placeholder
                                }
                                className="w-full rounded-lg border border-border bg-main px-3 py-2 text-sm text-text-main font-mono focus:border-primary focus:outline-none"
                            />
                        </div>
                    ))}

                    {/* Active Sync Toggle */}
                    <div className="flex items-center justify-between rounded-xl border border-slate-200/90 dark:border-white/12 bg-main px-3.5 py-2.5">
                        <span className="text-xs font-medium text-text-main">
                            Active sync
                        </span>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={pmEnabled}
                            onClick={() => setPmEnabled((v) => !v)}
                            className={clsx(
                                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer',
                                pmEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                            )}
                        >
                            <span
                                className={clsx(
                                    'inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform',
                                    pmEnabled ? 'translate-x-4.5' : 'translate-x-1'
                                )}
                            />
                        </button>
                    </div>

                    <p className="text-[11px] text-text-muted leading-relaxed">
                        API tokens are stored write-only on the server and never returned to the browser. Re-syncing refreshes titles and marks closed items Done without creating duplicates.
                    </p>

                    {pmLogs.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-border">
                            <p className="text-xs font-semibold text-text-main">Recent syncs</p>
                            <div className="divide-y divide-border rounded-xl border border-border bg-main max-h-36 overflow-y-auto slim-scrollbar">
                                {pmLogs.map((log) => (
                                    <div
                                        key={log.id}
                                        className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span
                                                className={clsx(
                                                    'w-2 h-2 rounded-full shrink-0',
                                                    log.success ? 'bg-emerald-500' : 'bg-amber-500'
                                                )}
                                            />
                                            <span className="text-text-main truncate">
                                                {log.response_excerpt || log.event_type}
                                            </span>
                                        </div>
                                        <span className="text-text-muted tabular-nums shrink-0">
                                            {formatRelativeTime(log.created_at)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </form>
            </Modal>
        </PageLayout>
    );
}
