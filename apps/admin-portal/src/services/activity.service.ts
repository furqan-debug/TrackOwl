import { supabase } from '../lib/supabase';
import { fetchAllActivitySamples } from '../lib/dataUtils';
import type { ActivitySample, AppSupabaseClient } from '../types';

export interface ActivityMemberRef {
    id: string;
    auth_user_id?: string | null;
    full_name?: string;
    email?: string;
    avatar_url?: string | null;
    idle_limit?: number | null;
}

export interface ScreenshotEntry {
    id: number;
    session_id: string;
    recorded_at: string;
    file_url: string;
    user_id?: string;
}

interface RawAppUsageRow {
    app: string;
    raw_app: string;
    domain: string;
    window_title: string;
    count: number;
}

interface SessionActivityStatsRow {
    session_id: string;
    duration_mins?: number | string;
    sample_count?: string;
}

export interface AppEntry {
    app: string;
    raw_app: string;
    domain: string;
    window_title: string;
    count: number;
    percent: number;
    category: string;
}

export interface DomainEntry {
    domain: string;
    count: number;
    percent: number;
    category: string;
}

export interface ActivityData {
    samples: ActivitySample[];
    screenshots: ScreenshotEntry[];
    sessionMinutes: number;
    hasMoreScreenshots: boolean;
}

const CATEGORIES: Record<string, string> = {
    'github.com': 'Development', 'stackoverflow.com': 'Development', 'localhost': 'Development',
    'google.com': 'Search', 'bing.com': 'Search',
    'youtube.com': 'Media', 'netflix.com': 'Media',
    'slack.com': 'Communication', 'teams.microsoft.com': 'Communication', 'discord.com': 'Communication',
    'notion.so': 'Productivity', 'figma.com': 'Productivity', 'linear.app': 'Productivity',
    'twitter.com': 'Social', 'x.com': 'Social', 'linkedin.com': 'Social', 'facebook.com': 'Social',
};

function categorizeDomain(domain: string): string {
    const match = Object.keys(CATEGORIES).find(k => domain.includes(k));
    return match ? CATEGORIES[match]! : 'Other';
}

function categorizeApp(appName: string) {
    const l = appName.toLowerCase();
    if (l.includes('code') || l.includes('studio') || l.includes('intellij')) return 'Dev';
    if (l.includes('chrome') || l.includes('edge') || l.includes('firefox') || l.includes('safari')) return 'Web';
    if (l.includes('slack') || l.includes('teams') || l.includes('discord') || l.includes('zoom')) return 'Chat';
    if (l.includes('word') || l.includes('excel') || l.includes('powerpoint') || l.includes('office')) return 'Ops';
    if (l.includes('figma') || l.includes('photoshop') || l.includes('illustrator')) return 'Art';
    return 'Misc';
}

export const activityService = {
    async fetchAppUsage(
        organizationId: string,
        start: string,
        end: string,
        members: ActivityMemberRef[],
        selectedMemberId: string
    ): Promise<AppEntry[]> {
        const minifiedMembers = members.map(m => ({ id: m.id, auth_user_id: m.auth_user_id, idle_limit: m.idle_limit }));

        const { data, error } = await supabase.functions.invoke('get-app-usage', {
            body: { organizationId, start, end, members: minifiedMembers, selectedMemberId }
        });

        if (error || !data) {
            console.error("Error invoking get-app-usage function:", error);
            return [];
        }

        const rows = data as RawAppUsageRow[];
        let total = 0;
        const mapped = rows.map((r) => {
            total += r.count;
            return {
                ...r,
                category: categorizeApp(r.raw_app)
            };
        });

        return mapped.map((r) => ({
            ...r,
            percent: total > 0 ? (r.count / total) * 100 : 0
        })).sort((a, b) => b.count - a.count);
    },

    async fetchDomains(
        organizationId: string,
        start: string,
        end: string,
        members: ActivityMemberRef[],
        selectedMemberId: string
    ): Promise<{ domains: DomainEntry[], hourlyData: { hour: string; count: number }[] }> {
        const selectedMember = members.find(m => m.id === selectedMemberId);
        
        const scopedUserIds = selectedMemberId.toLowerCase() !== 'all'
            ? Array.from(new Set([selectedMember?.id, selectedMember?.auth_user_id].filter(Boolean) as string[]))
            : Array.from(new Set(members.flatMap(m => [m.id, m.auth_user_id].filter(Boolean) as string[])));

        if (scopedUserIds.length === 0) {
            return {
                domains: [],
                hourlyData: Array.from({ length: 24 }, (_, h) => ({ hour: `${h}:00`, count: 0 }))
            };
        }

        const { data: userSessions } = await supabase
            .from('sessions')
            .select('id')
            .in('user_id', scopedUserIds)
            .lt('started_at', end)
            .or(`ended_at.is.null,ended_at.gt.${start}`);

        const sessionIds = userSessions?.map(s => s.id) || [];

        if (sessionIds.length === 0) {
            return {
                domains: [],
                hourlyData: Array.from({ length: 24 }, (_, h) => ({ hour: `${h}:00`, count: 0 }))
            };
        }

        const rawSamples = await fetchAllActivitySamples(
            supabase as unknown as AppSupabaseClient,
            start,
            end,
            'session_id, domain, window_title, recorded_at',
            { organizationId }
        );

        const sessionIdsSet = new Set(sessionIds);
        const data = (rawSamples || []).filter((r) => {
            if (!r.session_id || !sessionIdsSet.has(r.session_id)) return false;
            return (r.domain || '').trim() !== '' || (r.window_title || '').trim() !== '';
        });

        const minuteMap = new Map<string, ActivitySample>();
        data.forEach((s) => {
            const minute = `${s.session_id}_${new Date(s.recorded_at).toISOString().substring(0, 16)}`;
            minuteMap.set(minute, s);
        });
        const uniqueData = Array.from(minuteMap.values());

        const domainMap: Record<string, number> = {};
        const hourMap: Record<number, number> = {};

        uniqueData.forEach((row) => {
            const domainVal = (row.domain || '').trim();
            const displayUrl = domainVal !== '' ? domainVal : (row.window_title || '').trim();
            if (!displayUrl) return;

            domainMap[displayUrl] = (domainMap[displayUrl] || 0) + 1;
            const h = new Date(row.recorded_at).getHours();
            hourMap[h] = (hourMap[h] || 0) + 1;
        });

        const total = Object.values(domainMap).reduce((a, b) => a + b, 0) || 1;
        const sorted: DomainEntry[] = Object.entries(domainMap)
            .sort((a, b) => b[1] - a[1])
            .map(([domain, count]) => ({
                domain,
                count,
                percent: Math.round((count / total) * 100),
                category: categorizeDomain(domain),
            }));

        const hourlyData = Array.from({ length: 24 }, (_, h) => ({
            hour: `${h}:00`,
            count: hourMap[h] || 0,
        }));

        return { domains: sorted, hourlyData };
    },

    async fetchActivity(
        organizationId: string,
        start: string,
        end: string,
        members: ActivityMemberRef[],
        selectedMemberId: string,
        screenshotLimit: number
    ): Promise<ActivityData> {
        const selectedMember = members.find(m => m.id === selectedMemberId);
        
        const memberUserIds = selectedMemberId.toLowerCase() !== 'all'
            ? Array.from(new Set([selectedMember?.id, selectedMember?.auth_user_id].filter(Boolean) as string[]))
            : Array.from(new Set(members.flatMap(m => [m.id, m.auth_user_id].filter(Boolean) as string[])));

        if (memberUserIds.length === 0) {
            return { samples: [], screenshots: [], sessionMinutes: 0, hasMoreScreenshots: false };
        }

        let sessionsQuery = supabase
            .from('sessions')
            .select('id, user_id, started_at, ended_at')
            .eq('organization_id', organizationId)
            .lt('started_at', end)
            .or(`ended_at.is.null,ended_at.gt.${start}`);

        if (memberUserIds.length > 0) {
            sessionsQuery = sessionsQuery.in('user_id', memberUserIds);
        }

        const { data: sessionRows } = await sessionsQuery;
        const sessions = sessionRows || [];
        const sessionIds = sessions.map(s => s.id);

        if (sessionIds.length === 0) {
            return { samples: [], screenshots: [], sessionMinutes: 0, hasMoreScreenshots: false };
        }

        const [rawActData, { data: ssData, count: totalSS }, { data: statsData }] = await Promise.all([
            fetchAllActivitySamples(
                supabase as unknown as AppSupabaseClient,
                start,
                end,
                'id, session_id, recorded_at, mouse_clicks, key_presses, app_name, window_title, idle, activity_percent',
                { organizationId }
            ),
            supabase.from('screenshots')
                .select('id, session_id, recorded_at, file_url, user_id', { count: 'exact' })
                .eq('organization_id', organizationId)
                .in('session_id', sessionIds)
                .gte('recorded_at', start)
                .lte('recorded_at', end)
                .order('recorded_at', { ascending: false })
                .limit(screenshotLimit),
            supabase.rpc('get_sessions_activity_stats', { p_session_ids: sessionIds })
        ]);

        const startMs = new Date(start).getTime();
        const endMs = new Date(end).getTime();

        const parseDbTimestamp = (ts: string | null | undefined) => {
            if (!ts) return null;
            const normalized = (ts.endsWith('Z') || ts.includes('+') || /-\d{2}:\d{2}$/.test(ts)) ? ts : ts + 'Z';
            return new Date(normalized).getTime();
        };

        const statsList = (statsData || []) as SessionActivityStatsRow[];
        const mins = sessions.reduce((acc, s) => {
            const startedAtMs = parseDbTimestamp(s.started_at) || new Date(s.started_at).getTime();
            
            // Timesheets and Reports ONLY attribute session durations to the day the session STARTED.
            // If the session started before startMs or after endMs, skip it for the daily total duration.
            if (startedAtMs < startMs || startedAtMs > endMs) {
                return acc;
            }

            const stats = statsList.find((st) => st.session_id === s.id);
            const durationMins = stats && stats.duration_mins !== undefined ? Number(stats.duration_mins) : (stats ? parseInt(stats.sample_count || '0') : 0);
            
            return acc + durationMins;
        }, 0);

        const sessionIdsSet = new Set(sessionIds);
        const filteredSamples = (rawActData || []).filter((s) => s.session_id && sessionIdsSet.has(s.session_id));

        return {
            samples: filteredSamples,
            screenshots: (ssData || []) as ScreenshotEntry[],
            sessionMinutes: mins,
            hasMoreScreenshots: (totalSS || 0) > screenshotLimit
        };
    },

    async fetchBlockRecords(
        organizationId: string,
        dateStr: string,
        members: ActivityMemberRef[],
        selectedMemberId: string = 'all',
        options?: {
            isScoped?: boolean;
            managedProjectIds?: string[] | null;
        }
    ): Promise<BlockRecordEntry[]> {
        try {
            const isScoped = !!options?.isScoped;
            const selectedMember = members.find(m => m.id === selectedMemberId);
            const scopedUserIds = selectedMemberId.toLowerCase() !== 'all'
                ? Array.from(new Set([selectedMember?.id, selectedMember?.auth_user_id].filter(Boolean) as string[]))
                : (isScoped
                    ? Array.from(new Set(members.flatMap(m => [m.id, m.auth_user_id].filter(Boolean) as string[])))
                    : []);

            // If a scoped user (Client, Manager, Rep) has no assigned members, return empty immediately
            if (isScoped && scopedUserIds.length === 0) {
                return [];
            }

            let query = supabase
                .from('block_records')
                .select('id, session_id, organization_id, user_id, business_date, block_start, block_end, active_seconds, activity_percent, is_productive, credited, mouse_clicks, key_presses, app_name, domain, is_offline, created_at')
                .eq('organization_id', organizationId)
                .eq('business_date', dateStr)
                .order('block_start', { ascending: false });

            if (scopedUserIds.length > 0) {
                query = query.in('user_id', scopedUserIds);
            }

            // If client/manager is scoped to specific projects, filter blocks by sessions belonging to those projects for this date
            if (isScoped && options?.managedProjectIds) {
                if (options.managedProjectIds.length > 0) {
                    const startOfDay = new Date(`${dateStr}T00:00:00Z`).toISOString();
                    const endOfDay = new Date(`${dateStr}T23:59:59.999Z`).toISOString();

                    const { data: projectSessions } = await supabase
                        .from('sessions')
                        .select('id')
                        .eq('organization_id', organizationId)
                        .in('project_id', options.managedProjectIds)
                        .in('user_id', scopedUserIds)
                        .lte('started_at', endOfDay)
                        .or(`ended_at.is.null,ended_at.gte.${startOfDay}`);

                    const sessionIds = (projectSessions || []).map(s => s.id);
                    if (sessionIds.length === 0) return [];
                    query = query.in('session_id', sessionIds);
                } else {
                    return [];
                }
            }

            const { data, error } = await query;
            if (error) {
                console.error('Error fetching block records:', error);
                return [];
            }

            // Map member details to each block record
            const memberMap = new Map<string, ActivityMemberRef>();
            members.forEach(m => {
                if (m.id) memberMap.set(m.id, m);
                if (m.auth_user_id) memberMap.set(m.auth_user_id, m);
            });

            const rows = (data || []) as Omit<BlockRecordEntry, 'member'>[];

            // For admins (not scoped), if any block's user_id wasn't in members list (e.g. inactive member),
            // fetch their details to prevent "Unknown Member"
            if (!isScoped) {
                const missingUserIds = rows
                    .map((b) => b.user_id)
                    .filter((uid: string) => uid && !memberMap.has(uid));

                if (missingUserIds.length > 0) {
                    const uniqueMissing = Array.from(new Set(missingUserIds));
                    const [{ data: byId }, { data: byAuthId }] = await Promise.all([
                        supabase.from('members').select('id, auth_user_id, full_name, email, avatar_url').in('id', uniqueMissing),
                        supabase.from('members').select('id, auth_user_id, full_name, email, avatar_url').in('auth_user_id', uniqueMissing)
                    ]);

                    [...(byId || []), ...(byAuthId || [])].forEach(m => {
                        if (m.id) memberMap.set(m.id, m);
                        if (m.auth_user_id) memberMap.set(m.auth_user_id, m);
                    });
                }
            }

            // For scoped users, only display blocks matching an allowed member
            const validBlocks = isScoped
                ? rows.filter((b) => memberMap.has(b.user_id))
                : rows;

            return validBlocks.map((b) => {
                const m = memberMap.get(b.user_id);
                return {
                    ...b,
                    member: m
                        ? {
                              id: m.id,
                              full_name: m.full_name || 'Member',
                              email: m.email || '',
                              avatar_url: m.avatar_url ?? undefined,
                          }
                        : {
                              id: b.user_id,
                              full_name: 'Member',
                              email: '',
                          },
                };
            });
        } catch (err) {
            console.error('fetchBlockRecords error:', err);
            return [];
        }
    },

    async fetchBlockMinuteSamples(
        sessionId: string,
        blockStart: string,
        blockEnd: string
    ): Promise<{ samples: BlockMinuteSample[]; screenshots: ScreenshotEntry[] }> {
        try {
            const [samplesRes, ssRes] = await Promise.all([
                supabase
                    .from('activity_samples')
                    .select('id, session_id, recorded_at, mouse_clicks, key_presses, app_name, window_title, domain, idle, activity_percent, active_seconds')
                    .eq('session_id', sessionId)
                    .gte('recorded_at', blockStart)
                    .lte('recorded_at', blockEnd)
                    .order('recorded_at', { ascending: true }),
                supabase
                    .from('screenshots')
                    .select('id, session_id, recorded_at, file_url, user_id')
                    .eq('session_id', sessionId)
                    .gte('recorded_at', blockStart)
                    .lte('recorded_at', blockEnd)
                    .order('recorded_at', { ascending: true }),
            ]);

            return {
                samples: (samplesRes.data as BlockMinuteSample[]) || [],
                screenshots: (ssRes.data as ScreenshotEntry[]) || [],
            };
        } catch (err) {
            console.error('fetchBlockMinuteSamples error:', err);
            return { samples: [], screenshots: [] };
        }
    }
};

export interface BlockRecordEntry {
    id: string;
    session_id: string;
    organization_id: string;
    user_id: string;
    business_date: string;
    block_start: string;
    block_end: string;
    active_seconds: number;
    activity_percent: number;
    is_productive: boolean;
    credited: boolean;
    mouse_clicks: number;
    key_presses: number;
    app_name: string;
    domain: string;
    is_offline: boolean;
    created_at: string;
    member?: {
        id: string;
        full_name: string;
        email?: string;
        avatar_url?: string;
    };
}

export interface BlockMinuteSample {
    id: number;
    session_id: string;
    recorded_at: string;
    mouse_clicks: number;
    key_presses: number;
    app_name: string;
    window_title: string;
    domain: string;
    idle: boolean;
    activity_percent: number;
    active_seconds?: number;
}

