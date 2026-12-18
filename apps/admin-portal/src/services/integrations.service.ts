import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '../lib/supabase';
import type { CalendarSessionEvent, PayrollExportRow } from '../lib/exportPresets';

export type WebhookProvider = 'slack' | 'ms_teams' | 'discord' | 'google_chat' | 'webhook';

export type ProjectSyncProvider =
    | 'github'
    | 'jira'
    | 'linear'
    | 'trello'
    | 'clickup'
    | 'asana'
    | 'gitlab';

export type IntegrationProvider = WebhookProvider | ProjectSyncProvider;

export interface ProjectSyncResult {
    ok: boolean;
    projectsCreated: number;
    projectsUpdated: number;
    tasksCreated: number;
    tasksUpdated: number;
    tasksClosed: number;
    projectsFetched: number;
    tasksFetched: number;
}

const SAFE_INTEGRATION_COLUMNS =
    'id, organization_id, provider, category, display_name, enabled, config, last_synced_at, last_status, last_error, created_at, updated_at';

export type IntegrationEventType =
    | 'owl_lens.flagged'
    | 'shift.not_started'
    | 'timesheet.summary';

export interface OrgIntegration {
    id: string;
    organization_id: string;
    provider: IntegrationProvider;
    category: 'alerts' | 'automation' | 'project_management';
    display_name: string;
    enabled: boolean;
    config: {
        webhook_url?: string;
        events?: IntegrationEventType[];
        signing_secret?: string;
        [key: string]: unknown;
    };
    last_synced_at: string | null;
    last_status: 'ok' | 'error' | 'pending' | null;
    last_error: string | null;
    created_at: string;
    updated_at: string;
}

export interface IntegrationDeliveryLog {
    id: string;
    integration_id: string;
    event_type: string;
    status_code: number | null;
    success: boolean;
    response_excerpt: string | null;
    created_at: string;
}

export function generateSigningSecret(): string {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return (
        'whsec_' +
        Array.from(bytes)
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('')
    );
}

export const integrationsService = {
    async listIntegrations(organizationId: string): Promise<OrgIntegration[]> {
        const { data, error } = await supabase
            .from('org_integrations')
            .select(SAFE_INTEGRATION_COLUMNS)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: true });
        if (error) throw error;
        return (data || []) as OrgIntegration[];
    },

    async listDeliveryLogs(
        organizationId: string,
        integrationId?: string,
        limit = 20
    ): Promise<IntegrationDeliveryLog[]> {
        let query = supabase
            .from('integration_delivery_logs')
            .select('id, integration_id, event_type, status_code, success, response_excerpt, created_at')
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (integrationId) {
            query = query.eq('integration_id', integrationId);
        }

        const { data, error } = await query;
        if (error) throw error;
        return (data || []) as IntegrationDeliveryLog[];
    },

    async saveWebhookIntegration(params: {
        id?: string;
        organizationId: string;
        provider: WebhookProvider;
        displayName: string;
        webhookUrl: string;
        events: IntegrationEventType[];
        enabled: boolean;
        signingSecret?: string;
        createdBy?: string | null;
    }): Promise<OrgIntegration> {
        const category = params.provider === 'webhook' ? 'automation' : 'alerts';
        const config: Record<string, unknown> = {
            webhook_url: params.webhookUrl.trim(),
            events: params.events,
        };
        if (params.provider === 'webhook') {
            config.signing_secret = params.signingSecret || generateSigningSecret();
        }

        if (params.id) {
            const { data, error } = await supabase
                .from('org_integrations')
                .update({
                    display_name: params.displayName.trim(),
                    enabled: params.enabled,
                    config,
                })
                .eq('id', params.id)
                .eq('organization_id', params.organizationId)
                .select(SAFE_INTEGRATION_COLUMNS)
                .single();
            if (error) throw error;
            return data as OrgIntegration;
        }

        const { data, error } = await supabase
            .from('org_integrations')
            .insert({
                organization_id: params.organizationId,
                provider: params.provider,
                category,
                display_name: params.displayName.trim(),
                enabled: params.enabled,
                config,
                created_by: params.createdBy ?? null,
            })
            .select(SAFE_INTEGRATION_COLUMNS)
            .single();
        if (error) throw error;
        return data as OrgIntegration;
    },

    async toggleIntegration(organizationId: string, id: string, enabled: boolean): Promise<void> {
        const { error } = await supabase
            .from('org_integrations')
            .update({ enabled })
            .eq('id', id)
            .eq('organization_id', organizationId);
        if (error) throw error;
    },

    async deleteIntegration(organizationId: string, id: string): Promise<void> {
        const { error } = await supabase
            .from('org_integrations')
            .delete()
            .eq('id', id)
            .eq('organization_id', organizationId);
        if (error) throw error;
    },

    async sendTestWebhook(
        organizationId: string,
        integrationId: string,
        sampleEventType: 'test.ping' | IntegrationEventType = 'test.ping'
    ): Promise<{ success: boolean; statusCode: number | null; error?: string }> {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error('You must be signed in to test integrations.');

        const resp = await fetch(`${SUPABASE_URL}/functions/v1/dispatch-integration-webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                apikey: SUPABASE_ANON_KEY,
            },
            body: JSON.stringify({
                action: 'test',
                organizationId,
                integrationId,
                sampleEventType,
            }),
        });

        const json = (await resp.json().catch(() => ({}))) as {
            error?: string;
            message?: string;
            results?: Array<{ success: boolean; statusCode: number | null; error?: string }>;
        };

        if (!resp.ok) {
            throw new Error(json.error || json.message || `Edge Function returned HTTP ${resp.status}`);
        }

        const first = json.results?.[0];
        if (!first) {
            throw new Error('No delivery result returned by webhook dispatcher.');
        }
        return first;
    },

    async connectProjectIntegration(params: {
        organizationId: string;
        provider: ProjectSyncProvider;
        config: Record<string, string>;
        secrets: Record<string, string>;
        enabled?: boolean;
    }): Promise<{ integrationId: string; accountLabel: string }> {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error('You must be signed in to connect integrations.');

        const resp = await fetch(`${SUPABASE_URL}/functions/v1/sync-project-integration`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                apikey: SUPABASE_ANON_KEY,
            },
            body: JSON.stringify({
                action: 'connect',
                organizationId: params.organizationId,
                provider: params.provider,
                config: params.config,
                secrets: params.secrets,
                ...(typeof params.enabled === 'boolean' ? { enabled: params.enabled } : {}),
            }),
        });

        const json = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            integrationId?: string;
            accountLabel?: string;
            error?: string;
            message?: string;
        };

        if (!resp.ok || !json.integrationId) {
            throw new Error(json.error || json.message || `Edge Function returned HTTP ${resp.status}`);
        }

        return {
            integrationId: json.integrationId,
            accountLabel: json.accountLabel || '',
        };
    },

    async syncProjectIntegration(
        organizationId: string,
        integrationId: string
    ): Promise<ProjectSyncResult> {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error('You must be signed in to sync integrations.');

        const resp = await fetch(`${SUPABASE_URL}/functions/v1/sync-project-integration`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                apikey: SUPABASE_ANON_KEY,
            },
            body: JSON.stringify({
                action: 'sync',
                organizationId,
                integrationId,
            }),
        });

        const json = (await resp.json().catch(() => ({}))) as Partial<ProjectSyncResult> & {
            error?: string;
            message?: string;
        };

        if (!resp.ok || !json.ok) {
            throw new Error(json.error || json.message || `Sync failed with HTTP ${resp.status}`);
        }

        return {
            ok: true,
            projectsCreated: json.projectsCreated ?? 0,
            projectsUpdated: json.projectsUpdated ?? 0,
            tasksCreated: json.tasksCreated ?? 0,
            tasksUpdated: json.tasksUpdated ?? 0,
            tasksClosed: json.tasksClosed ?? 0,
            projectsFetched: json.projectsFetched ?? 0,
            tasksFetched: json.tasksFetched ?? 0,
        };
    },

    async fetchPayrollExportRows(
        organizationId: string,
        startDate: string,
        endDate: string
    ): Promise<PayrollExportRow[]> {
        const [orgRes, membersRes, projectsRes, sessionsRes] = await Promise.all([
            supabase
                .from('organizations')
                .select('settings')
                .eq('id', organizationId)
                .maybeSingle(),
            supabase
                .from('members')
                .select('id, auth_user_id, full_name, email')
                .eq('organization_id', organizationId)
                .neq('status', 'Deleted'),
            supabase
                .from('projects')
                .select('id, name')
                .eq('organization_id', organizationId),
            supabase
                .from('sessions')
                .select('id, user_id, project_id, started_at, ended_at')
                .eq('organization_id', organizationId)
                .gte('started_at', `${startDate}T00:00:00.000Z`)
                .lte('started_at', `${endDate}T23:59:59.999Z`)
                .not('ended_at', 'is', null),
        ]);

        if (membersRes.error) throw membersRes.error;
        if (projectsRes.error) throw projectsRes.error;
        if (sessionsRes.error) throw sessionsRes.error;

        const orgTz =
            (orgRes.data?.settings as { orgTimezone?: string } | null)?.orgTimezone || 'UTC';
        const formatWorkDate = (iso: string): string => {
            try {
                return new Intl.DateTimeFormat('en-CA', {
                    timeZone: orgTz,
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                }).format(new Date(iso));
            } catch {
                return iso.slice(0, 10);
            }
        };

        const memberByUserId = new Map<string, { name: string; email: string }>();
        for (const m of membersRes.data || []) {
            const info = { name: m.full_name || m.email || 'Unknown', email: m.email || '' };
            memberByUserId.set(m.id, info);
            if (m.auth_user_id) memberByUserId.set(m.auth_user_id, info);
        }

        const projectById = new Map<string, string>();
        for (const p of projectsRes.data || []) {
            projectById.set(p.id, p.name);
        }

        // Group sessions by (member, project, workspace-timezone workDate)
        const grouped = new Map<string, PayrollExportRow>();
        for (const s of sessionsRes.data || []) {
            if (!s.started_at || !s.ended_at) continue;
            const ms = new Date(s.ended_at).getTime() - new Date(s.started_at).getTime();
            if (ms <= 0) continue;
            const hours = ms / (1000 * 60 * 60);
            const workDate = formatWorkDate(s.started_at);
            const member = memberByUserId.get(s.user_id) || { name: 'Unknown Member', email: '' };
            const projectName = s.project_id ? projectById.get(s.project_id) || 'General' : 'General';
            const key = `${member.email || member.name}::${projectName}::${workDate}`;

            const prev = grouped.get(key);
            if (prev) {
                prev.hours += hours;
                prev.regularHours = prev.hours;
            } else {
                grouped.set(key, {
                    memberName: member.name,
                    memberEmail: member.email,
                    projectName,
                    workDate,
                    hours,
                    regularHours: hours,
                    overtimeHours: 0,
                });
            }
        }

        return Array.from(grouped.values()).sort((a, b) =>
            a.workDate.localeCompare(b.workDate) || a.memberName.localeCompare(b.memberName)
        );
    },

    async fetchCalendarSessions(
        organizationId: string,
        startDate: string,
        endDate: string
    ): Promise<CalendarSessionEvent[]> {
        const [membersRes, projectsRes, sessionsRes] = await Promise.all([
            supabase
                .from('members')
                .select('id, auth_user_id, full_name, email')
                .eq('organization_id', organizationId)
                .neq('status', 'Deleted'),
            supabase
                .from('projects')
                .select('id, name')
                .eq('organization_id', organizationId),
            supabase
                .from('sessions')
                .select('id, user_id, project_id, started_at, ended_at')
                .eq('organization_id', organizationId)
                .gte('started_at', `${startDate}T00:00:00.000Z`)
                .lte('started_at', `${endDate}T23:59:59.999Z`)
                .not('ended_at', 'is', null)
                .order('started_at', { ascending: true })
                .limit(500),
        ]);

        if (membersRes.error) throw membersRes.error;
        if (projectsRes.error) throw projectsRes.error;
        if (sessionsRes.error) throw sessionsRes.error;

        const memberByUserId = new Map<string, string>();
        for (const m of membersRes.data || []) {
            const label = m.full_name || m.email || 'Unknown';
            memberByUserId.set(m.id, label);
            if (m.auth_user_id) memberByUserId.set(m.auth_user_id, label);
        }

        const projectById = new Map<string, string>();
        for (const p of projectsRes.data || []) {
            projectById.set(p.id, p.name);
        }

        return (sessionsRes.data || [])
            .filter((s) => s.started_at && s.ended_at)
            .map((s) => ({
                id: s.id,
                memberName: memberByUserId.get(s.user_id) || 'Team Member',
                projectName: s.project_id ? projectById.get(s.project_id) || 'Tracked Session' : 'Tracked Session',
                startedAt: s.started_at,
                endedAt: s.ended_at,
            }));
    },
};
