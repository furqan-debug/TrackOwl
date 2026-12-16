import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertCircle,
    Bell,
    Calendar,
    Check,
    CheckCircle2,
    Copy,
    Download,
    ExternalLink,
    FileSpreadsheet,
    FolderGit2,
    KeyRound,
    Loader2,
    MessageSquare,
    Plus,
    RefreshCw,
    Send,
    Trash2,
    Webhook,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../context/AuthContext';
import { Card, LoadingState, Modal, PageLayout, RefreshButton } from '../components/ui';
import {
    generateSigningSecret,
    integrationsService,
    type IntegrationDeliveryLog,
    type IntegrationEventType,
    type OrgIntegration,
    type WebhookProvider,
} from '../services/integrations.service';
import {
    exportPayrollCsv,
    exportSessionsIcs,
    type PayrollPresetId,
} from '../lib/exportPresets';

type TabKey = 'all' | 'alerts' | 'automation' | 'exports';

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
        tagline: 'Post formatted Owl Lens alerts and shift summaries directly into any Slack channel.',
        urlPlaceholder: 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXX',
        steps: [
            'Open Slack App Directory and add "Incoming WebHooks" (or create a Slack App with Incoming Webhooks enabled).',
            'Choose the destination channel (e.g. #ops-alerts) and copy the generated Webhook URL.',
            'Paste the URL below, select your events, save, and click Send Test.',
        ],
        docsUrl: 'https://api.slack.com/messaging/webhooks',
    },
    {
        provider: 'ms_teams',
        name: 'Microsoft Teams',
        category: 'alerts',
        tagline: 'Deliver Adaptive Card notifications for anomalies and attendance into Teams channels.',
        urlPlaceholder: 'https://prod-00.westus.logic.azure.com:443/workflows/...',
        steps: [
            'In Microsoft Teams, open the target channel and select Workflows → "Post to a channel when a webhook request is received".',
            'Name the workflow "TrackOwl Alerts" and copy the generated HTTPS endpoint URL.',
            'Paste the URL below, save, and send a test card.',
        ],
    },
    {
        provider: 'discord',
        name: 'Discord',
        category: 'alerts',
        tagline: 'Send clean embed alerts into Discord operations channels for remote engineering & agency teams.',
        urlPlaceholder: 'https://discord.com/api/webhooks/1234567890/...',
        steps: [
            'Open your Discord server → Channel Settings → Integrations → Webhooks.',
            'Click New Webhook, name it "TrackOwl", and click Copy Webhook URL.',
            'Paste the URL below, save, and verify with Send Test.',
        ],
    },
    {
        provider: 'google_chat',
        name: 'Google Chat',
        category: 'alerts',
        tagline: 'Route TrackOwl operational notifications straight into Google Workspace Chat spaces.',
        urlPlaceholder: 'https://chat.googleapis.com/v1/spaces/AAAA.../messages?key=...',
        steps: [
            'Open your Google Chat Space → Space menu → Apps & integrations → Webhooks.',
            'Create a webhook named "TrackOwl" and copy its HTTPS URL.',
            'Paste the URL below, choose your events, and send a test notification.',
        ],
    },
    {
        provider: 'webhook',
        name: 'Zapier / Make / n8n / Custom Webhook',
        category: 'automation',
        tagline: 'Connect TrackOwl to 5,000+ apps (HubSpot, Notion, Google Sheets, Airtable) via HMAC-signed JSON webhooks.',
        urlPlaceholder: 'https://hooks.zapier.com/hooks/catch/123456/abcdef/',
        steps: [
            'Create a "Webhooks by Zapier" (Catch Hook), Make Custom Webhook, or n8n Webhook trigger.',
            'Paste the HTTPS endpoint URL below. TrackOwl signs every request with X-TrackOwl-Signature (HMAC-SHA256).',
            'Save and click Send Test so Zapier/Make/n8n captures the sample payload schema.',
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

const PAYROLL_PRESETS: Array<{
    id: PayrollPresetId;
    name: string;
    subtitle: string;
    formatLabel: string;
}> = [
    {
        id: 'quickbooks',
        name: 'QuickBooks Online',
        subtitle: 'Daily employee & project hours formatted for QuickBooks time import.',
        formatLabel: 'CSV Import',
    },
    {
        id: 'xero',
        name: 'Xero Payroll',
        subtitle: 'Period-aggregated Ordinary & Overtime earnings rows ready for Xero.',
        formatLabel: 'CSV Import',
    },
    {
        id: 'gusto',
        name: 'Gusto Payroll',
        subtitle: 'Split first/last name, email, regular hours, and overtime hours per pay period.',
        formatLabel: 'CSV Import',
    },
    {
        id: 'adp',
        name: 'ADP Workforce',
        subtitle: 'Pay-period totals with regular, overtime, and combined hours columns.',
        formatLabel: 'CSV Import',
    },
    {
        id: 'deel',
        name: 'Deel',
        subtitle: 'Contractor & EOR daily work logs mapped by worker email and project.',
        formatLabel: 'CSV Import',
    },
];

const PHASE_2_PREVIEW = [
    'GitHub Issues',
    'Jira Cloud',
    'Linear',
    'Trello',
    'ClickUp',
    'Asana',
    'GitLab',
];

function getDefaultDateRange(): { start: string; end: string } {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 13);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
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

export function Integrations() {
    const { profile, organization } = useAuth();
    const orgId = profile?.organization_id ?? organization?.id ?? '';
    const orgName = organization?.name || 'TrackOwl Workspace';

    const [activeTab, setActiveTab] = useState<TabKey>('all');
    const [integrations, setIntegrations] = useState<OrgIntegration[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [schemaNotice, setSchemaNotice] = useState<string | null>(null);

    // Date range for Payroll CSV & Calendar .ics exports
    const defaultRange = useMemo(() => getDefaultDateRange(), []);
    const [exportStart, setExportStart] = useState(defaultRange.start);
    const [exportEnd, setExportEnd] = useState(defaultRange.end);
    const [exportingKey, setExportingKey] = useState<string | null>(null);
    const [exportFeedback, setExportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // Config modal state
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
                        'Run migration 20261216000001_native_integrations.sql in Supabase SQL Editor to enable saving webhook configurations. Payroll CSV and Calendar .ics exports already work immediately below.'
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
                // Non-blocking if logs cannot load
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
                message: 'Configuration saved. Click "Send Test" to verify live delivery.',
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
            const res = await integrationsService.sendTestWebhook(orgId, editingId);
            setTestResult({
                success: res.success,
                message: res.success
                    ? `Test delivered successfully (HTTP ${res.statusCode ?? 200}).`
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

    const customWebhooks = useMemo(
        () => integrations.filter((i) => i.provider === 'webhook'),
        [integrations]
    );

    const connectedCount = useMemo(
        () => integrations.filter((i) => i.enabled).length,
        [integrations]
    );

    const activeCatalogMeta = useMemo(
        () => WEBHOOK_CATALOG.find((c) => c.provider === modalProvider)!,
        [modalProvider]
    );

    const showAlerts = activeTab === 'all' || activeTab === 'alerts';
    const showAutomation = activeTab === 'all' || activeTab === 'automation';
    const showExports = activeTab === 'all' || activeTab === 'exports';

    return (
        <PageLayout
            title="Integrations"
            description="Connect TrackOwl alerts, automation webhooks, payroll exports, and calendar feeds — included in Premium."
            actions={
                <div className="flex items-center gap-3">
                    <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-muted tabular-nums">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        {connectedCount} active
                    </span>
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
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3.5 flex items-start gap-3 text-sm text-text-main">
                            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            <p className="leading-relaxed">{schemaNotice}</p>
                        </div>
                    )}

                    {/* Category Filter Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                            {(
                                [
                                    { id: 'all', label: 'All Integrations' },
                                    { id: 'alerts', label: 'Alerts & Chat (4)' },
                                    { id: 'automation', label: 'Webhooks & Zapier' },
                                    { id: 'exports', label: 'Payroll & Calendar (6)' },
                                ] as Array<{ id: TabKey; label: string }>
                            ).map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={clsx(
                                        'px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer',
                                        activeTab === tab.id
                                            ? 'bg-primary text-white dark:text-slate-950'
                                            : 'text-text-muted hover:text-text-main hover:bg-surface-hover'
                                    )}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={() => openConfigModal('webhook')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-medium text-text-main transition-colors cursor-pointer"
                        >
                            <Plus className="w-4 h-4" />
                            Add Custom Webhook
                        </button>
                    </div>

                    {/* SECTION 1: ALERTS & CHAT WEBHOOKS */}
                    {showAlerts && (
                        <section className="space-y-4">
                            <div className="flex items-center gap-2">
                                <Bell className="w-4 h-4 text-text-muted" />
                                <h2 className="text-base font-semibold text-text-main">
                                    Alerts &amp; Team Chat
                                </h2>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {WEBHOOK_CATALOG.filter((c) => c.category === 'alerts').map((item) => {
                                    const existing = integrations.find(
                                        (i) => i.provider === item.provider
                                    );
                                    const isConnected = Boolean(existing?.enabled);
                                    const hasError = existing?.last_status === 'error';

                                    return (
                                        <Card key={item.provider} className="p-5 flex flex-col justify-between gap-4">
                                            <div className="space-y-2.5">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-xl bg-main border border-border flex items-center justify-center text-text-main shrink-0">
                                                            <MessageSquare className="w-4 h-4" />
                                                        </div>
                                                        <div>
                                                            <h3 className="text-[15px] font-semibold text-text-main">
                                                                {item.name}
                                                            </h3>
                                                            <span className="text-xs text-text-muted">
                                                                Incoming Webhook
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {existing ? (
                                                        <span
                                                            className={clsx(
                                                                'px-2.5 py-0.5 rounded-full text-xs font-medium border',
                                                                hasError
                                                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                                                    : isConnected
                                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                                                    : 'bg-surface-hover text-text-muted border-border'
                                                            )}
                                                        >
                                                            {hasError
                                                                ? 'Delivery error'
                                                                : isConnected
                                                                ? 'Connected'
                                                                : 'Paused'}
                                                        </span>
                                                    ) : (
                                                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-hover text-text-muted border border-border">
                                                            Not connected
                                                        </span>
                                                    )}
                                                </div>

                                                <p className="text-sm text-text-muted leading-relaxed">
                                                    {item.tagline}
                                                </p>
                                            </div>

                                            <div className="pt-3 border-t border-border flex items-center justify-between gap-3">
                                                <span className="text-xs text-text-muted tabular-nums">
                                                    {existing?.last_synced_at
                                                        ? `Last delivery ${formatRelativeTime(existing.last_synced_at)}`
                                                        : 'Zero setup cost · Instant test'}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => openConfigModal(item.provider, existing)}
                                                    className="px-3.5 py-1.5 rounded-lg border border-border bg-main hover:bg-surface-hover text-xs font-semibold text-text-main transition-colors cursor-pointer"
                                                >
                                                    {existing ? 'Configure' : 'Connect'}
                                                </button>
                                            </div>
                                        </Card>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {/* SECTION 2: ZAPIER / MAKE / N8N / CUSTOM SIGNED WEBHOOKS */}
                    {showAutomation && (
                        <section className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                    <Webhook className="w-4 h-4 text-text-muted" />
                                    <h2 className="text-base font-semibold text-text-main">
                                        Automation &amp; Custom Webhooks (Zapier, Make, n8n)
                                    </h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => openConfigModal('webhook')}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    New Webhook Endpoint
                                </button>
                            </div>

                            {customWebhooks.length === 0 ? (
                                <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="space-y-1 max-w-xl">
                                        <h3 className="text-[15px] font-semibold text-text-main">
                                            Connect 5,000+ apps with signed JSON webhooks
                                        </h3>
                                        <p className="text-sm text-text-muted leading-relaxed">
                                            Send HMAC-SHA256 signed TrackOwl events directly to Zapier, Make, n8n, or your own internal API to automate Notion, HubSpot, Google Sheets, and Airtable workflows.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openConfigModal('webhook')}
                                        className="px-4 py-2 rounded-lg bg-primary text-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
                                    >
                                        Add Webhook
                                    </button>
                                </Card>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {customWebhooks.map((hook) => (
                                        <Card key={hook.id} className="p-5 flex flex-col justify-between gap-4">
                                            <div className="space-y-2">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <h3 className="text-[15px] font-semibold text-text-main truncate">
                                                            {hook.display_name}
                                                        </h3>
                                                        <p className="text-xs text-text-muted truncate mt-0.5 font-mono">
                                                            {hook.config?.webhook_url || 'No URL'}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={clsx(
                                                            'px-2.5 py-0.5 rounded-full text-xs font-medium border shrink-0',
                                                            hook.last_status === 'error'
                                                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                                                : hook.enabled
                                                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                                                : 'bg-surface-hover text-text-muted border-border'
                                                        )}
                                                    >
                                                        {hook.last_status === 'error'
                                                            ? 'Error'
                                                            : hook.enabled
                                                            ? 'Active'
                                                            : 'Paused'}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5 pt-1">
                                                    {(hook.config?.events || []).map((ev) => (
                                                        <span
                                                            key={ev}
                                                            className="px-2 py-0.5 rounded bg-surface-hover border border-border text-[11px] font-medium text-text-muted font-mono"
                                                        >
                                                            {ev}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="pt-3 border-t border-border flex items-center justify-between gap-3">
                                                <span className="text-xs text-text-muted tabular-nums">
                                                    Last sent {formatRelativeTime(hook.last_synced_at)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => openConfigModal('webhook', hook)}
                                                    className="px-3.5 py-1.5 rounded-lg border border-border bg-main hover:bg-surface-hover text-xs font-semibold text-text-main transition-colors cursor-pointer"
                                                >
                                                    Manage
                                                </button>
                                            </div>
                                        </Card>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {/* SECTION 3: PAYROLL, ACCOUNTING & CALENDAR BRIDGES (PHASE 3) */}
                    {showExports && (
                        <section className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-2">
                                    <FileSpreadsheet className="w-4 h-4 text-text-muted" />
                                    <h2 className="text-base font-semibold text-text-main">
                                        Payroll, Accounting &amp; Calendar Exports
                                    </h2>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <label className="flex items-center gap-1.5 text-text-muted">
                                        <span>From</span>
                                        <input
                                            type="date"
                                            value={exportStart}
                                            onChange={(e) => setExportStart(e.target.value)}
                                            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main tabular-nums focus:outline-none focus:border-primary"
                                        />
                                    </label>
                                    <label className="flex items-center gap-1.5 text-text-muted">
                                        <span>To</span>
                                        <input
                                            type="date"
                                            value={exportEnd}
                                            onChange={(e) => setExportEnd(e.target.value)}
                                            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main tabular-nums focus:outline-none focus:border-primary"
                                        />
                                    </label>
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

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {PAYROLL_PRESETS.map((preset) => (
                                    <Card key={preset.id} className="p-5 flex flex-col justify-between gap-4">
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <h3 className="text-[15px] font-semibold text-text-main">
                                                    {preset.name}
                                                </h3>
                                                <span className="px-2 py-0.5 rounded bg-surface-hover border border-border text-[11px] font-medium text-text-muted">
                                                    {preset.formatLabel}
                                                </span>
                                            </div>
                                            <p className="text-sm text-text-muted leading-relaxed">
                                                {preset.subtitle}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={exportingKey === preset.id}
                                            onClick={() => handlePayrollExport(preset.id, preset.name)}
                                            className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-main hover:bg-surface-hover text-xs font-semibold text-text-main transition-colors disabled:opacity-60 cursor-pointer"
                                        >
                                            {exportingKey === preset.id ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Download className="w-3.5 h-3.5" />
                                            )}
                                            Export {preset.name} CSV
                                        </button>
                                    </Card>
                                ))}

                                {/* Calendar .ics Card */}
                                <Card className="p-5 flex flex-col justify-between gap-4">
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <Calendar className="w-4 h-4 text-text-muted" />
                                                <h3 className="text-[15px] font-semibold text-text-main">
                                                    Google / Outlook / Apple Calendar
                                                </h3>
                                            </div>
                                            <span className="px-2 py-0.5 rounded bg-surface-hover border border-border text-[11px] font-medium text-text-muted">
                                                .ics
                                            </span>
                                        </div>
                                        <p className="text-sm text-text-muted leading-relaxed">
                                            Download tracked work sessions for the selected period as a standard RFC 5545 calendar file.
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={exportingKey === 'ical'}
                                        onClick={handleCalendarExport}
                                        className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-main hover:bg-surface-hover text-xs font-semibold text-text-main transition-colors disabled:opacity-60 cursor-pointer"
                                    >
                                        {exportingKey === 'ical' ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                            <Download className="w-3.5 h-3.5" />
                                        )}
                                        Download Calendar (.ics)
                                    </button>
                                </Card>
                            </div>
                        </section>
                    )}

                    {/* PHASE 2 PREVIEW STRIP */}
                    {activeTab === 'all' && (
                        <section className="pt-4 border-t border-border">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5">
                                    <FolderGit2 className="w-4 h-4 text-text-muted shrink-0" />
                                    <p className="text-sm text-text-muted">
                                        <span className="font-semibold text-text-main">
                                            Phase 2 — Project &amp; Issue Sync (Next):
                                        </span>{' '}
                                        Direct API token sync into TrackOwl Projects &amp; Todos.
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {PHASE_2_PREVIEW.map((tool) => (
                                        <span
                                            key={tool}
                                            className="px-2.5 py-0.5 rounded-full bg-surface-hover border border-border text-xs text-text-muted"
                                        >
                                            {tool}
                                        </span>
                                    ))}
                                </div>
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
                        <div className="flex items-center gap-2">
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
                        <div className="flex items-center gap-2.5">
                            {editingId && (
                                <button
                                    type="button"
                                    onClick={handleSendTest}
                                    disabled={testing || saving}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-medium text-text-main transition-colors disabled:opacity-60 cursor-pointer"
                                >
                                    {testing ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5" />
                                    )}
                                    Send Test
                                </button>
                            )}
                            <button
                                type="submit"
                                form="webhook-integration-form"
                                disabled={saving || testing}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer"
                            >
                                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                Save Configuration
                            </button>
                        </div>
                    </div>
                }
            >
                <form id="webhook-integration-form" onSubmit={handleSaveWebhook} className="space-y-5">
                    {/* 3-Step Setup Guide */}
                    <div className="rounded-xl border border-border bg-main p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-text-main">Quick setup</p>
                            {activeCatalogMeta.docsUrl && (
                                <a
                                    href={activeCatalogMeta.docsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                >
                                    Docs <ExternalLink className="w-3 h-3" />
                                </a>
                            )}
                        </div>
                        <ol className="list-decimal list-inside space-y-1 text-xs text-text-muted leading-relaxed">
                            {activeCatalogMeta.steps.map((step, i) => (
                                <li key={i}>{step}</li>
                            ))}
                        </ol>
                    </div>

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
                                Verify incoming requests using the <code>X-TrackOwl-Signature</code> header.
                            </p>
                        </div>
                    )}

                    {/* Event Subscriptions */}
                    <div className="space-y-2">
                        <p className="text-xs font-medium text-text-main">Events to send</p>
                        <div className="space-y-2">
                            {EVENT_OPTIONS.map((ev) => {
                                const checked = selectedEvents.includes(ev.id);
                                return (
                                    <label
                                        key={ev.id}
                                        className="flex items-start gap-3 rounded-lg border border-border bg-main px-3.5 py-2.5 cursor-pointer hover:bg-surface-hover transition-colors"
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

                    {/* Active Toggle */}
                    <label className="flex items-center justify-between rounded-lg border border-border bg-main px-3.5 py-2.5 cursor-pointer">
                        <span className="text-xs font-medium text-text-main">
                            Enable active deliveries
                        </span>
                        <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) => setEnabled(e.target.checked)}
                            className="accent-primary"
                        />
                    </label>

                    {/* Recent Delivery Logs */}
                    {deliveryLogs.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-border">
                            <p className="text-xs font-semibold text-text-main">
                                Recent deliveries
                            </p>
                            <div className="divide-y divide-border rounded-lg border border-border bg-main max-h-40 overflow-y-auto slim-scrollbar">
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
        </PageLayout>
    );
}
