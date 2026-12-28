import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    Camera,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Clock,
    Globe,
    Keyboard,
    Mouse,
    Play,
    RefreshCw,
    Search,
    Square,
    User,
    X,
} from 'lucide-react';
import clsx from 'clsx';
import { supabase } from '../lib/supabase';
import { orgLocalToUtc } from '../lib/dataUtils';
import { useAuth } from '../context/AuthContext';
import { DatePicker, EmptyState, LoadingState, PageLayout } from '../components/ui';
import { SecureImage } from '../components/ui/SecureImage';

interface MemberInfo {
    id: string;
    full_name: string;
    email: string;
    auth_user_id?: string | null;
}

interface SessionRow {
    id: string;
    user_id: string;
    started_at: string;
    ended_at: string | null;
}

interface ActivityRow {
    id: string | number;
    session_id: string;
    recorded_at: string;
    mouse_clicks?: number | null;
    key_presses?: number | null;
    domain?: string | null;
    app_name?: string | null;
    window_title?: string | null;
    idle?: boolean | null;
}

interface ScreenshotRow {
    id: string | number;
    session_id: string;
    recorded_at: string;
    file_url: string;
}

type EventFilter = 'all' | 'sessions' | 'screenshots' | 'activity';

interface TimelineEvent {
    type: 'session_start' | 'session_end' | 'activity' | 'screenshot';
    id: string;
    timestamp: string;
    hour: number;
    session?: SessionRow;
    activity?: ActivityRow;
    screenshot?: ScreenshotRow;
}

interface HourGroup {
    hour: number;
    label: string;
    sessions: TimelineEvent[];
    screenshots: ScreenshotRow[];
    activities: ActivityRow[];
    topApp: string | null;
    totalKeys: number;
    totalClicks: number;
}

function fmtDuration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h === 0) return `${m}m`;
    return `${h}h ${m}m`;
}

function fmtTime(iso: string, tz?: string): string {
    return new Date(iso).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
        ...(tz ? { timeZone: tz } : {}),
    });
}

function fmtHourRange(hour: number): string {
    const fmt = (h: number) => {
        const mod = ((h % 24) + 24) % 24;
        const suffix = mod >= 12 ? 'PM' : 'AM';
        const h12 = mod % 12 === 0 ? 12 : mod % 12;
        return `${h12}:00 ${suffix}`;
    };
    return `${fmt(hour)} – ${fmt(hour + 1)}`;
}

function getHourInTz(iso: string, tz?: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        hour12: false,
        ...(tz ? { timeZone: tz } : {}),
    }).formatToParts(new Date(iso));
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    return h === 24 ? 0 : h;
}

function shiftDate(dateStr: string, deltaDays: number): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
    return next.toISOString().slice(0, 10);
}

export function MemberTimeline() {
    const { profile, displayTimezone, managedMemberIds } = useAuth();
    const isManagerScoped = profile?.role === 'Manager';
    const [searchParams, setSearchParams] = useSearchParams();

    const todayStr = useMemo(
        () => new Date().toLocaleDateString('en-CA', { timeZone: displayTimezone || undefined }),
        [displayTimezone]
    );

    const [members, setMembers] = useState<MemberInfo[]>([]);
    const [membersLoading, setMembersLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedMember, setSelectedMember] = useState<MemberInfo | null>(null);
    const [selectedDate, setSelectedDate] = useState(todayStr);
    // The calendar opens lined up with the whole arrows-and-date box.
    const dayNavRef = useRef<HTMLDivElement>(null);

    const [sessions, setSessions] = useState<SessionRow[]>([]);
    const [activities, setActivities] = useState<ActivityRow[]>([]);
    const [screenshots, setScreenshots] = useState<ScreenshotRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [eventFilter, setEventFilter] = useState<EventFilter>('all');
    const [collapsedHours, setCollapsedHours] = useState<Record<number, boolean>>({});
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

    // Load members (scoped for Manager role)
    useEffect(() => {
        if (isManagerScoped && managedMemberIds === null) return;
        let cancelled = false;
        setMembersLoading(true);

        let query = supabase
            .from('members')
            .select('id, full_name, email, auth_user_id')
            .neq('status', 'Deleted')
            .order('full_name');

        if (isManagerScoped && managedMemberIds) {
            query = query.in('id', managedMemberIds.length > 0 ? managedMemberIds : ['00000000-0000-0000-0000-000000000000']);
        }

        query.then(({ data, error: err }) => {
            if (cancelled) return;
            if (err) {
                console.error('Error loading members:', err);
                setMembers([]);
            } else {
                const list = (data || []) as MemberInfo[];
                setMembers(list);
                const paramId = searchParams.get('member');
                const matched = paramId ? list.find((m) => m.id === paramId) : null;
                setSelectedMember((prev) => prev ?? matched ?? list[0] ?? null);
            }
            setMembersLoading(false);
        });

        return () => {
            cancelled = true;
        };
    }, [isManagerScoped, managedMemberIds, searchParams]);

    // Fetch timeline for selected member & date (date-scoped queries)
    const fetchTimeline = useCallback(async () => {
        if (!selectedMember) {
            setSessions([]);
            setActivities([]);
            setScreenshots([]);
            return;
        }

        setLoading(true);
        setError(null);
        setCollapsedHours({});

        const startIso = orgLocalToUtc(selectedDate, 'start', displayTimezone).toISOString();
        const endIso = orgLocalToUtc(selectedDate, 'end', displayTimezone).toISOString();

        try {
            const candidateUserIds = Array.from(
                new Set([selectedMember.id, selectedMember.auth_user_id].filter(Boolean) as string[])
            );

            const { data: daySessions, error: sessErr } = await supabase
                .from('sessions')
                .select('id, user_id, started_at, ended_at')
                .in('user_id', candidateUserIds)
                .lte('started_at', endIso)
                .or(`ended_at.is.null,ended_at.gte.${startIso}`)
                .order('started_at', { ascending: true });

            if (sessErr) throw sessErr;

            const sessionList = (daySessions || []) as SessionRow[];
            setSessions(sessionList);

            if (sessionList.length === 0) {
                setActivities([]);
                setScreenshots([]);
                setLoading(false);
                return;
            }

            const sessionIds = sessionList.map((s) => s.id);
            const [actRes, ssRes] = await Promise.all([
                supabase
                    .from('activity_samples')
                    .select('id, session_id, recorded_at, mouse_clicks, key_presses, domain, app_name, window_title, idle')
                    .in('session_id', sessionIds)
                    .gte('recorded_at', startIso)
                    .lte('recorded_at', endIso)
                    .order('recorded_at', { ascending: true }),
                supabase
                    .from('screenshots')
                    .select('id, session_id, recorded_at, file_url')
                    .in('session_id', sessionIds)
                    .gte('recorded_at', startIso)
                    .lte('recorded_at', endIso)
                    .order('recorded_at', { ascending: true }),
            ]);

            if (actRes.error) throw actRes.error;
            if (ssRes.error) throw ssRes.error;

            setActivities((actRes.data || []) as ActivityRow[]);
            setScreenshots((ssRes.data || []) as ScreenshotRow[]);
        } catch (err) {
            console.error('Error fetching member timeline:', err);
            setError('Could not load timeline for this date. Try refreshing.');
            setSessions([]);
            setActivities([]);
            setScreenshots([]);
        } finally {
            setLoading(false);
        }
    }, [selectedMember, selectedDate, displayTimezone]);

    useEffect(() => {
        fetchTimeline();
    }, [fetchTimeline]);

    // Lightbox keyboard navigation
    useEffect(() => {
        if (lightboxIndex === null) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setLightboxIndex(null);
            else if (e.key === 'ArrowRight') {
                setLightboxIndex((i) => (i === null ? null : Math.min(screenshots.length - 1, i + 1)));
            } else if (e.key === 'ArrowLeft') {
                setLightboxIndex((i) => (i === null ? null : Math.max(0, i - 1)));
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightboxIndex, screenshots.length]);

    const filteredMembers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return members;
        return members.filter(
            (m) =>
                (m.full_name || '').toLowerCase().includes(q) ||
                (m.email || '').toLowerCase().includes(q)
        );
    }, [members, searchQuery]);

    // Compute daily summary metrics
    const summary = useMemo(() => {
        const startMs = new Date(orgLocalToUtc(selectedDate, 'start', displayTimezone)).getTime();
        const endMs = new Date(orgLocalToUtc(selectedDate, 'end', displayTimezone)).getTime();
        const nowMs = Date.now();

        let totalMinutes = 0;
        let firstStart: number | null = null;
        let lastEnd: number | null = null;

        sessions.forEach((s) => {
            const sStart = Math.max(startMs, new Date(s.started_at).getTime());
            const sEnd = Math.min(endMs, s.ended_at ? new Date(s.ended_at).getTime() : nowMs);
            if (sEnd > sStart) {
                totalMinutes += Math.round((sEnd - sStart) / 60000);
                if (firstStart === null || sStart < firstStart) firstStart = sStart;
                if (lastEnd === null || sEnd > lastEnd) lastEnd = sEnd;
            }
        });

        const totalKeys = activities.reduce((acc, a) => acc + (a.key_presses || 0), 0);
        const totalClicks = activities.reduce((acc, a) => acc + (a.mouse_clicks || 0), 0);

        return {
            totalMinutes,
            sessionCount: sessions.length,
            firstStartIso: firstStart ? new Date(firstStart).toISOString() : null,
            lastEndIso: lastEnd ? new Date(lastEnd).toISOString() : null,
            totalKeys,
            totalClicks,
            screenshotCount: screenshots.length,
        };
    }, [sessions, activities, screenshots, selectedDate, displayTimezone]);

    // Group all events by hour
    const hourGroups = useMemo<HourGroup[]>(() => {
        const startIso = orgLocalToUtc(selectedDate, 'start', displayTimezone).toISOString();
        const endIso = orgLocalToUtc(selectedDate, 'end', displayTimezone).toISOString();
        const map = new Map<number, HourGroup>();

        const ensureHour = (hour: number): HourGroup => {
            let group = map.get(hour);
            if (!group) {
                group = {
                    hour,
                    label: fmtHourRange(hour),
                    sessions: [],
                    screenshots: [],
                    activities: [],
                    topApp: null,
                    totalKeys: 0,
                    totalClicks: 0,
                };
                map.set(hour, group);
            }
            return group;
        };

        sessions.forEach((s) => {
            if (s.started_at >= startIso && s.started_at <= endIso) {
                const h = getHourInTz(s.started_at, displayTimezone);
                ensureHour(h).sessions.push({
                    type: 'session_start',
                    id: `start-${s.id}`,
                    timestamp: s.started_at,
                    hour: h,
                    session: s,
                });
            }
            if (s.ended_at && s.ended_at >= startIso && s.ended_at <= endIso) {
                const h = getHourInTz(s.ended_at, displayTimezone);
                ensureHour(h).sessions.push({
                    type: 'session_end',
                    id: `end-${s.id}`,
                    timestamp: s.ended_at,
                    hour: h,
                    session: s,
                });
            }
        });

        screenshots.forEach((ss) => {
            const h = getHourInTz(ss.recorded_at, displayTimezone);
            ensureHour(h).screenshots.push(ss);
        });

        activities.forEach((a) => {
            const h = getHourInTz(a.recorded_at, displayTimezone);
            const g = ensureHour(h);
            g.activities.push(a);
            g.totalKeys += a.key_presses || 0;
            g.totalClicks += a.mouse_clicks || 0;
        });

        // Compute top app per hour
        const list = Array.from(map.values()).sort((a, b) => a.hour - b.hour);
        list.forEach((g) => {
            const counts: Record<string, number> = {};
            g.activities.forEach((a) => {
                const label = a.domain || a.app_name;
                if (label) counts[label] = (counts[label] || 0) + 1;
            });
            const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
            g.topApp = top ? top[0] : null;
        });

        // Apply active event filter
        return list.filter((g) => {
            if (eventFilter === 'sessions') return g.sessions.length > 0;
            if (eventFilter === 'screenshots') return g.screenshots.length > 0;
            if (eventFilter === 'activity') return g.activities.length > 0;
            return true;
        });
    }, [sessions, screenshots, activities, selectedDate, displayTimezone, eventFilter]);

    // Session bar spans for the horizontal day strip
    const dayBarSpans = useMemo(() => {
        if (!summary.firstStartIso || !summary.lastEndIso) return [];
        const minMs = new Date(summary.firstStartIso).getTime();
        const maxMs = Math.max(minMs + 60_000, new Date(summary.lastEndIso).getTime());
        const span = maxMs - minMs;

        return sessions
            .map((s) => {
                const sStart = Math.max(minMs, new Date(s.started_at).getTime());
                const sEnd = Math.min(maxMs, s.ended_at ? new Date(s.ended_at).getTime() : Date.now());
                if (sEnd <= sStart) return null;
                return {
                    id: s.id,
                    leftPct: ((sStart - minMs) / span) * 100,
                    widthPct: Math.max(1.5, ((sEnd - sStart) / span) * 100),
                    title: `${fmtTime(new Date(sStart).toISOString(), displayTimezone)} – ${fmtTime(new Date(sEnd).toISOString(), displayTimezone)}`,
                };
            })
            .filter(Boolean) as { id: string; leftPct: number; widthPct: number; title: string }[];
    }, [sessions, summary.firstStartIso, summary.lastEndIso, displayTimezone]);

    const screenshotIndexMap = useMemo(() => {
        const m = new Map<string | number, number>();
        screenshots.forEach((ss, idx) => m.set(ss.id, idx));
        return m;
    }, [screenshots]);

    const allCollapsed = hourGroups.length > 0 && hourGroups.every((g) => collapsedHours[g.hour]);

    function toggleAllHours() {
        const next: Record<number, boolean> = {};
        hourGroups.forEach((g) => {
            next[g.hour] = !allCollapsed;
        });
        setCollapsedHours(next);
    }

    function selectMember(m: MemberInfo) {
        setSelectedMember(m);
        setSearchParams({ member: m.id }, { replace: true });
    }

    return (
        <PageLayout
            title="Member Timeline"
            description="Hourly activity, sessions, and screenshots for any team member."
            maxWidth="full"
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    <div
                        ref={dayNavRef}
                        className="flex items-center h-10 min-w-[288px] rounded-xl border border-border bg-surface shadow-xs overflow-hidden"
                    >
                        <button
                            type="button"
                            onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
                            aria-label="Previous day"
                            className="h-full px-2.5 inline-flex items-center justify-center border-r border-border text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors shrink-0"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <DatePicker
                            value={selectedDate}
                            onChange={(val) => setSelectedDate(val)}
                            anchorRef={dayNavRef}
                            className="h-full flex-1 min-w-[155px]"
                            triggerClassName="h-full px-3 py-0 border-0 bg-transparent hover:bg-surface-hover shadow-none rounded-none w-full"
                        />
                        <button
                            type="button"
                            onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
                            aria-label="Next day"
                            className="h-full px-2.5 inline-flex items-center justify-center border-l border-border text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors shrink-0"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>

                    {selectedDate !== todayStr && (
                        <button
                            type="button"
                            onClick={() => setSelectedDate(todayStr)}
                            className="h-10 px-3 rounded-xl border border-border bg-surface text-[13px] font-medium text-text-main hover:bg-surface-hover transition-colors"
                        >
                            Today
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={fetchTimeline}
                        disabled={loading || !selectedMember}
                        aria-label="Refresh timeline"
                        className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-border bg-surface text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors disabled:opacity-40"
                    >
                        <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} />
                    </button>
                </div>
            }
        >
            <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start pb-16">
                {/* Left Member Rail */}
                <aside className="rounded-2xl border border-border bg-surface overflow-hidden lg:sticky lg:top-6">
                    <div className="p-3.5 border-b border-border">
                        <div className="relative">
                            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search member..."
                                aria-label="Search member"
                                className="w-full h-9 pl-9 pr-3 rounded-xl border border-border bg-surface-subtle text-[13px] text-text-main placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
                            />
                        </div>
                    </div>

                    <div
                        className="max-h-[65vh] overflow-y-auto divide-y divide-border/60"
                        role="listbox"
                        aria-label="Team members"
                    >
                        {membersLoading ? (
                            <div className="py-10 text-center text-[13px] text-text-muted">Loading members...</div>
                        ) : filteredMembers.length === 0 ? (
                            <div className="py-10 px-4 text-center text-[13px] text-text-muted">No matching members</div>
                        ) : (
                            filteredMembers.map((m) => {
                                const isSelected = selectedMember?.id === m.id;
                                return (
                                    <button
                                        key={m.id}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => selectMember(m)}
                                        className={clsx(
                                            'w-full text-left px-3.5 py-2.5 flex items-center gap-3 transition-colors',
                                            isSelected
                                                ? 'bg-primary/10 dark:bg-white/10'
                                                : 'hover:bg-surface-hover/70'
                                        )}
                                    >
                                        <div
                                            className={clsx(
                                                'w-8 h-8 rounded-lg flex items-center justify-center text-[12px] font-semibold shrink-0',
                                                isSelected
                                                    ? 'bg-primary text-white dark:bg-[#FFD700] dark:text-[#001B4D]'
                                                    : 'bg-surface-subtle text-text-muted'
                                            )}
                                        >
                                            {(m.full_name || '?').charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-[13.5px] font-medium text-text-main truncate">
                                                {m.full_name || 'Unknown Member'}
                                            </div>
                                            <div className="text-[12px] text-text-muted truncate">{m.email}</div>
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </aside>

                {/* Right Detail Pane */}
                <div className="min-w-0 space-y-5">
                    {!selectedMember ? (
                        <div className="rounded-2xl border border-border bg-surface py-20 px-6">
                            <EmptyState
                                icon={<User className="w-8 h-8 text-text-muted" />}
                                title="Select a team member"
                                description="Choose someone from the member list to inspect their hourly timeline."
                            />
                        </div>
                    ) : (
                        <>
                            {/* 4-Metric Daily Summary Strip */}
                            <div className="grid grid-cols-2 xl:grid-cols-4 rounded-2xl border border-border bg-surface divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                                <div className="p-4">
                                    <p className="text-[12.5px] font-medium text-text-muted">Tracked time</p>
                                    <p className="mt-1 text-[24px] font-semibold text-text-main tabular-nums">
                                        {loading ? '—' : fmtDuration(summary.totalMinutes)}
                                    </p>
                                    <p className="mt-0.5 text-[12px] text-text-muted truncate">
                                        {selectedMember.full_name}
                                    </p>
                                </div>

                                <div className="p-4">
                                    <p className="text-[12.5px] font-medium text-text-muted">Sessions</p>
                                    <p className="mt-1 text-[24px] font-semibold text-text-main tabular-nums">
                                        {loading ? '—' : summary.sessionCount}
                                    </p>
                                    <p className="mt-0.5 text-[12px] text-text-muted tabular-nums truncate">
                                        {summary.firstStartIso && summary.lastEndIso
                                            ? `${fmtTime(summary.firstStartIso, displayTimezone)} – ${fmtTime(summary.lastEndIso, displayTimezone)}`
                                            : 'No active window'}
                                    </p>
                                </div>

                                <div className="p-4">
                                    <p className="text-[12.5px] font-medium text-text-muted">Input activity</p>
                                    <p className="mt-1 text-[24px] font-semibold text-text-main tabular-nums">
                                        {loading ? '—' : summary.totalKeys.toLocaleString()}
                                    </p>
                                    <p className="mt-0.5 text-[12px] text-text-muted tabular-nums">
                                        keys · {summary.totalClicks.toLocaleString()} clicks
                                    </p>
                                </div>

                                <div className="p-4">
                                    <p className="text-[12.5px] font-medium text-text-muted">Screenshots</p>
                                    <p className="mt-1 text-[24px] font-semibold text-text-main tabular-nums">
                                        {loading ? '—' : summary.screenshotCount}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setEventFilter(eventFilter === 'screenshots' ? 'all' : 'screenshots')}
                                        className="mt-0.5 text-[12px] font-medium text-primary dark:text-[#FFD700] hover:underline underline-offset-4"
                                    >
                                        {eventFilter === 'screenshots' ? 'Show all events' : 'Filter screenshots'}
                                    </button>
                                </div>
                            </div>

                            {/* Horizontal Day Session Bar */}
                            {!loading && dayBarSpans.length > 0 && (
                                <div className="rounded-2xl border border-border bg-surface px-5 py-4">
                                    <div className="flex items-center justify-between text-[12px] text-text-muted tabular-nums mb-2">
                                        <span>{fmtTime(summary.firstStartIso!, displayTimezone)}</span>
                                        <span className="font-medium text-text-main">Active session stretches</span>
                                        <span>{fmtTime(summary.lastEndIso!, displayTimezone)}</span>
                                    </div>
                                    <div className="relative h-3 w-full rounded-full bg-surface-subtle overflow-hidden">
                                        {dayBarSpans.map((span) => (
                                            <div
                                                key={span.id}
                                                title={span.title}
                                                className="absolute top-0 bottom-0 rounded-full bg-primary dark:bg-[#FFD700]"
                                                style={{ left: `${span.leftPct}%`, width: `${span.widthPct}%` }}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}

                            {error && (
                                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13.5px] text-rose-700 dark:text-rose-300">
                                    {error}
                                </div>
                            )}

                            {/* Hourly-Grouped Feed */}
                            <section className="rounded-2xl border border-border bg-surface overflow-hidden">
                                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-border">
                                    <div className="inline-flex items-center rounded-xl border border-border bg-surface-subtle p-1 text-[12.5px]">
                                        {(
                                            [
                                                { id: 'all', label: 'All' },
                                                { id: 'sessions', label: `Sessions (${summary.sessionCount})` },
                                                { id: 'screenshots', label: `Screenshots (${summary.screenshotCount})` },
                                                { id: 'activity', label: `Activity (${activities.length})` },
                                            ] as { id: EventFilter; label: string }[]
                                        ).map((tab) => (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setEventFilter(tab.id)}
                                                className={clsx(
                                                    'px-2.5 py-1 rounded-lg font-medium transition-colors',
                                                    eventFilter === tab.id
                                                        ? 'bg-surface text-text-main shadow-sm'
                                                        : 'text-text-muted hover:text-text-main'
                                                )}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>

                                    {hourGroups.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={toggleAllHours}
                                            className="text-[12.5px] font-medium text-text-muted hover:text-text-main transition-colors"
                                        >
                                            {allCollapsed ? 'Expand all hours' : 'Collapse all hours'}
                                        </button>
                                    )}
                                </div>

                                {loading ? (
                                    <div className="py-20">
                                        <LoadingState message="Loading timeline..." />
                                    </div>
                                ) : hourGroups.length === 0 ? (
                                    <div className="py-20 px-6">
                                        <EmptyState
                                            icon={<Clock className="w-8 h-8 text-text-muted" />}
                                            title="No activity on this date"
                                            description="Try another date or switch to a different event filter."
                                        />
                                    </div>
                                ) : (
                                    <div className="divide-y divide-border">
                                        {hourGroups.map((group) => {
                                            const isCollapsed = !!collapsedHours[group.hour];
                                            const showSessions = eventFilter === 'all' || eventFilter === 'sessions';
                                            const showScreenshots = eventFilter === 'all' || eventFilter === 'screenshots';
                                            const showActivities = eventFilter === 'all' || eventFilter === 'activity';

                                            return (
                                                <div key={group.hour}>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setCollapsedHours((prev) => ({
                                                                ...prev,
                                                                [group.hour]: !prev[group.hour],
                                                            }))
                                                        }
                                                        aria-expanded={!isCollapsed}
                                                        className="w-full flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-surface-subtle/50 hover:bg-surface-hover/60 transition-colors text-left"
                                                    >
                                                        <div className="flex items-center gap-2.5">
                                                            <ChevronDown
                                                                className={clsx(
                                                                    'w-4 h-4 text-text-muted transition-transform',
                                                                    isCollapsed && '-rotate-90'
                                                                )}
                                                            />
                                                            <span className="text-[14px] font-semibold text-text-main tabular-nums">
                                                                {group.label}
                                                            </span>
                                                            {group.topApp && (
                                                                <span className="text-[12px] text-text-muted px-2 py-0.5 rounded-md bg-surface border border-border truncate max-w-[200px]">
                                                                    {group.topApp}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-4 text-[12px] text-text-muted tabular-nums">
                                                            {group.screenshots.length > 0 && (
                                                                <span className="inline-flex items-center gap-1">
                                                                    <Camera className="w-3.5 h-3.5" />
                                                                    {group.screenshots.length}
                                                                </span>
                                                            )}
                                                            {group.activities.length > 0 && (
                                                                <span>
                                                                    {group.totalKeys.toLocaleString()} keys · {group.totalClicks.toLocaleString()} clicks
                                                                </span>
                                                            )}
                                                        </div>
                                                    </button>

                                                    {!isCollapsed && (
                                                        <div className="px-5 py-4 space-y-4">
                                                            {/* Session start/end markers */}
                                                            {showSessions && group.sessions.length > 0 && (
                                                                <div className="flex flex-wrap gap-2">
                                                                    {group.sessions.map((ev) => (
                                                                        <span
                                                                            key={ev.id}
                                                                            className={clsx(
                                                                                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12.5px] font-medium tabular-nums border',
                                                                                ev.type === 'session_start'
                                                                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                                                                                    : 'bg-surface-subtle text-text-muted border-border'
                                                                            )}
                                                                        >
                                                                            {ev.type === 'session_start' ? (
                                                                                <Play className="w-3 h-3 fill-current" />
                                                                            ) : (
                                                                                <Square className="w-3 h-3 fill-current" />
                                                                            )}
                                                                            {fmtTime(ev.timestamp, displayTimezone)} ·{' '}
                                                                            {ev.type === 'session_start' ? 'Started session' : 'Ended session'}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {/* Compact 4-column screenshot strip */}
                                                            {showScreenshots && group.screenshots.length > 0 && (
                                                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                                                    {group.screenshots.map((ss) => {
                                                                        const idx = screenshotIndexMap.get(ss.id) ?? 0;
                                                                        return (
                                                                            <button
                                                                                key={ss.id}
                                                                                type="button"
                                                                                onClick={() => setLightboxIndex(idx)}
                                                                                className="group relative aspect-video rounded-xl overflow-hidden border border-border bg-surface-subtle text-left focus:outline-none focus:ring-2 focus:ring-primary/40"
                                                                            >
                                                                                <SecureImage
                                                                                    path={ss.file_url}
                                                                                    alt={`Screenshot at ${fmtTime(ss.recorded_at, displayTimezone)}`}
                                                                                    className="w-full h-full object-cover"
                                                                                />
                                                                                <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-medium tabular-nums">
                                                                                    {fmtTime(ss.recorded_at, displayTimezone)}
                                                                                </span>
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}

                                                            {/* Compact single-line activity rows */}
                                                            {showActivities && group.activities.length > 0 && (
                                                                <div className="rounded-xl border border-border divide-y divide-border/70 overflow-hidden">
                                                                    {group.activities.map((a) => (
                                                                        <div
                                                                            key={a.id}
                                                                            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3.5 py-2 text-[13px] hover:bg-surface-hover/40"
                                                                        >
                                                                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                                                                <span className="text-[12px] text-text-muted tabular-nums shrink-0 w-16">
                                                                                    {fmtTime(a.recorded_at, displayTimezone)}
                                                                                </span>
                                                                                <div className="min-w-0 flex items-center gap-2 truncate">
                                                                                    {a.domain ? (
                                                                                        <Globe className="w-3.5 h-3.5 text-text-muted shrink-0" />
                                                                                    ) : null}
                                                                                    <span className="font-medium text-text-main truncate">
                                                                                        {a.domain || a.app_name || 'Activity'}
                                                                                    </span>
                                                                                    {a.window_title && (
                                                                                        <span className="text-[12px] text-text-muted truncate hidden md:inline">
                                                                                            — {a.window_title}
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                            <div className="flex items-center gap-3 text-[12px] text-text-muted tabular-nums shrink-0">
                                                                                {(a.key_presses ?? 0) > 0 && (
                                                                                    <span className="inline-flex items-center gap-1">
                                                                                        <Keyboard className="w-3.5 h-3.5" />
                                                                                        {a.key_presses}
                                                                                    </span>
                                                                                )}
                                                                                {(a.mouse_clicks ?? 0) > 0 && (
                                                                                    <span className="inline-flex items-center gap-1">
                                                                                        <Mouse className="w-3.5 h-3.5" />
                                                                                        {a.mouse_clicks}
                                                                                    </span>
                                                                                )}
                                                                                {a.idle && (
                                                                                    <span className="px-1.5 py-0.5 rounded bg-surface-subtle text-[11px]">
                                                                                        Idle
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        </>
                    )}
                </div>
            </div>

            {/* Keyboard-Accessible Lightbox */}
            {lightboxIndex !== null && screenshots[lightboxIndex] && (
                <div
                    className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4 sm:p-8"
                    onClick={() => setLightboxIndex(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Screenshot preview"
                >
                    <div
                        className="max-w-5xl w-full space-y-3"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between text-white text-[13px]">
                            <span className="tabular-nums font-medium">
                                {fmtTime(screenshots[lightboxIndex].recorded_at, displayTimezone)} ·{' '}
                                {lightboxIndex + 1} / {screenshots.length}
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={lightboxIndex === 0}
                                    onClick={() => setLightboxIndex((i) => (i !== null ? Math.max(0, i - 1) : null))}
                                    aria-label="Previous screenshot"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    disabled={lightboxIndex === screenshots.length - 1}
                                    onClick={() =>
                                        setLightboxIndex((i) =>
                                            i !== null ? Math.min(screenshots.length - 1, i + 1) : null
                                        )
                                    }
                                    aria-label="Next screenshot"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setLightboxIndex(null)}
                                    aria-label="Close preview"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        <SecureImage
                            path={screenshots[lightboxIndex].file_url}
                            alt="Fullsize screenshot"
                            className="w-full max-h-[80vh] object-contain rounded-xl"
                        />
                    </div>
                </div>
            )}
        </PageLayout>
    );
}
