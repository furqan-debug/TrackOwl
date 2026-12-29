import type {
    IntegrationEventType,
    ProjectSyncProvider,
    WebhookProvider,
} from '../../services/integrations.service';
import type { PayrollPresetId } from '../../lib/exportPresets';

export type TabKey = 'all' | 'alerts' | 'projects' | 'automation' | 'exports';
export type DatePresetKey = '7d' | '14d' | 'this_month' | 'last_month';

export interface WebhookCatalogEntry {
    provider: WebhookProvider;
    name: string;
    category: 'alerts' | 'automation';
    tagline: string;
    urlPlaceholder: string;
    steps: string[];
    docsUrl?: string;
}

export const WEBHOOK_CATALOG: WebhookCatalogEntry[] = [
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

export const EVENT_OPTIONS: Array<{ id: IntegrationEventType; label: string; description: string }> = [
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

export interface ProjectSyncField {
    key: string;
    label: string;
    placeholder: string;
    required?: boolean;
    type?: 'text' | 'email' | 'url' | 'password';
}

export interface ProjectSyncCatalogEntry {
    provider: ProjectSyncProvider;
    name: string;
    tagline: string;
    syncsLabel: string;
    docsUrl: string;
    steps: string[];
    configFields: ProjectSyncField[];
    secretFields: ProjectSyncField[];
}

export const PROJECT_SYNC_CATALOG: ProjectSyncCatalogEntry[] = [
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

export const PAYROLL_PRESETS: Array<{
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

export function computeDatePreset(preset: DatePresetKey): { start: string; end: string } {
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

export function formatRelativeTime(iso: string | null): string {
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

export const PRIMARY_BTN =
    'bg-[#001B4D] hover:bg-[#002766] text-white dark:bg-[#FFD700] dark:hover:bg-[#FDE047] dark:text-[#001B4D]';
export const SECONDARY_BTN =
    'border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.12] text-slate-900 dark:text-slate-100';
export const CARD_SURFACE =
    'rounded-2xl border border-slate-200/90 dark:border-white/12 bg-surface hover:border-slate-300 dark:hover:border-white/25 transition-colors';
export const INPUT_BASE =
    'rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:border-[#001B4D] dark:focus:border-[#FFD700] focus:outline-none transition-colors';
