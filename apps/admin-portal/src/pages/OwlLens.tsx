import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
    AlertTriangle,
    ArrowUpRight,
    Check,
    ChevronLeft,
    ChevronRight,
    Filter,
    Globe,
    MoreHorizontal,
    RotateCcw,
    ShieldCheck,
    Sparkles,
    Users,
    X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
    DatePicker,
    FilterSelect,
    RefreshButton,
    EmptyState,
    LoadingState,
    Modal,
    ScreenshotModal,
} from '../components/ui';
import { SecureImage } from '../components/ui/SecureImage';
import {
    owlLensService,
    type HighlightKind,
    type HighlightSeverity,
    type HighlightStatus,
    type OwlLensHighlight,
    type OwlLensRunState,
} from '../services/owlLens.service';
import { teamService, type Team } from '../services/team.service';

// ---------------------------------------------------------------- wording & app mapping

const KIND_LABEL: Record<HighlightKind, string> = {
    not_started: 'Workday not started',
    long_day: 'Very long workday',
    idle: 'Timer running while away',
    low_input: 'Very low activity on timer',
    input_pattern: 'Unusual activity pattern',
    app_mix: 'Unfamiliar apps used',
    focus: 'Strong focus stretch',
    non_productive: 'Non-productive sites',
    automation_app: 'Automation tool detected',
};

const APP_NAME_MAP: Record<string, string> = {
    'microsoft.notes': 'Sticky Notes',
    'winword': 'Microsoft Word',
    'excel': 'Microsoft Excel',
    'powerpnt': 'Microsoft PowerPoint',
    'outlook': 'Microsoft Outlook',
    'ms-teams': 'Microsoft Teams',
    'teams': 'Microsoft Teams',
    'msedge': 'Microsoft Edge',
    'chrome': 'Google Chrome',
    'firefox': 'Mozilla Firefox',
    'code': 'Visual Studio Code',
    'explorer': 'File Explorer',
    'slack': 'Slack',
    'zoom': 'Zoom',
    'notion': 'Notion',
    'figma': 'Figma',
    'postman': 'Postman',
    'terminal': 'Terminal',
    'windowsterminal': 'Windows Terminal',
    'notepad': 'Notepad',
};

function mapAppName(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const key = trimmed.toLowerCase().replace(/\.exe$/i, '');
    return APP_NAME_MAP[key] || trimmed;
}

function highlightTitle(h: OwlLensHighlight): string {
    if (h.kind === 'input_pattern') {
        const pat = h.evidence?.pattern;
        if (pat === 'held_key') return 'Held key detected';
        if (pat === 'move_only') return 'Mouse jiggler detected';
        if (pat === 'no_pause') return 'Automated activity detected';
    }
    return KIND_LABEL[h.kind];
}

const SEVERITY_RANK: Record<HighlightSeverity, number> = { critical: 0, warning: 1, info: 2, positive: 3 };

const SEVERITY_LABEL: Record<HighlightSeverity, string> = {
    critical: 'Critical',
    warning: 'Warning',
    info: 'Info',
    positive: 'Positive',
};

const STATUS_LABEL: Record<Exclude<HighlightStatus, 'active'>, string> = {
    acknowledged: 'Acknowledged',
    dismissed: 'Dismissed',
    expected: 'Marked as expected',
};

const EXPECTED_REASONS = ['Approved leave', 'Offline meeting', 'Known exception'];

function sourceLink(h: OwlLensHighlight): { label: string; to: string } {
    const q = `?member=${encodeURIComponent(h.member_id)}&date=${h.business_date}`;
    switch (h.kind) {
        case 'not_started':
        case 'long_day':
            return { label: 'Open timesheets', to: `/dashboard/timesheets${q}` };
        case 'app_mix':
        case 'non_productive':
        case 'automation_app':
            return { label: 'Open apps & URLs', to: `/dashboard/activity/apps${q}` };
        case 'low_input':
        case 'input_pattern':
            return { label: 'Open screenshots', to: `/dashboard/activity${q}` };
        case 'idle':
        case 'focus':
        default:
            return { label: 'Open activity blocks', to: `/dashboard/activity/blocks${q}` };
    }
}

function errorText(err: unknown, fallback: string): string {
    const message = (err as { message?: unknown } | null)?.message;
    return typeof message === 'string' && message ? message : fallback;
}

// ---------------------------------------------------------------- formatting helpers

function fmtMins(mVal: number): string {
    const m = Math.max(0, Math.round(mVal));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h === 0) return `${r.toLocaleString('en-US')} min`;
    return r === 0 ? `${h.toLocaleString('en-US')} h` : `${h.toLocaleString('en-US')} h ${r} min`;
}

function num(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function pct(v: unknown): string {
    return `${Math.round(num(v) * 100).toLocaleString('en-US')}%`;
}

function clock(minsFromMidnight: unknown): string {
    const m = num(minsFromMidnight);
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    const period = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 || 12;
    return `${h12}:${mm} ${period}`;
}

function countFmt(v: unknown): string {
    return Math.round(num(v)).toLocaleString('en-US');
}

function ordinalWord(n: number): string {
    if (n === 1) return 'First';
    if (n === 2) return 'Second';
    if (n === 3) return 'Third';
    if (n === 4) return 'Fourth';
    if (n === 5) return 'Fifth';
    if (n === 6) return 'Sixth';
    if (n === 7) return 'Seventh';
    return `${n}th`;
}

function shortDate(v: unknown): string {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return '';
    return new Date(`${v.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });
}

function firstName(fullName: string): string {
    const first = fullName.trim().split(/\s+/)[0];
    return first || fullName;
}

function possessive(name: string): string {
    return name.endsWith('s') || name.endsWith('S') ? `${name}'` : `${name}'s`;
}

// ---------------------------------------------------------------- non-productive pop-up state

const NP_SEEN_KEY = 'owl-lens:non-productive-seen';

function readNpSeen(): Record<string, string> {
    try {
        const raw = window.localStorage.getItem(NP_SEEN_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch {
        return {};
    }
}

function writeNpSeen(seen: Record<string, string>) {
    try {
        const kept = Object.fromEntries(Object.entries(seen).sort(([a], [b]) => b.localeCompare(a)).slice(0, 14));
        window.localStorage.setItem(NP_SEEN_KEY, JSON.stringify(kept));
    } catch {
        // storage unavailable
    }
}

type SeverityFilter = 'all' | 'critical' | 'warning' | 'info';
type View = 'open' | 'reviewed';

const AUTO_REFRESH_MS = 5 * 60_000;
const INITIAL_GROUP_ROWS = 3;

const SECONDARY_TEXT = 'text-[#475569] dark:text-[#CBD5E1]';
const CRITICAL_TEXT_TOKEN = 'text-amber-700 dark:text-amber-300';
const CRITICAL_PILL_TOKEN = 'bg-amber-50 border-amber-300 dark:bg-amber-950/50 dark:border-amber-700/60';

// ---------------------------------------------------------------- page

export function OwlLens() {
    const { profile, displayTimezone, timezoneReady } = useAuth();
    const organizationId = profile?.organization_id;
    const role = profile?.role;
    const canReview = role === 'Owner' || role === 'Admin' || role === 'Manager';
    const isAdmin = role === 'Owner' || role === 'Admin';

    const tz = displayTimezone || 'UTC';
    const today = useMemo(() => new Date().toLocaleDateString('en-CA', { timeZone: tz }), [tz]);

    const [pickedDate, setPickedDate] = useState<string | null>(null);
    const date = pickedDate ?? today;
    const isToday = date === today;

    const [highlights, setHighlights] = useState<OwlLensHighlight[]>([]);
    const [runState, setRunState] = useState<OwlLensRunState | null>(null);
    const [runningMemberIds, setRunningMemberIds] = useState<Set<string>>(new Set());
    const [teams, setTeams] = useState<Team[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
    const [teamFilter, setTeamFilter] = useState<string>('all');
    const [view, setView] = useState<View>('open');
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    const [confirmBulkKind, setConfirmBulkKind] = useState<HighlightKind | null>(null);
    const [bulkBusyKind, setBulkBusyKind] = useState<HighlightKind | null>(null);

    const [busyId, setBusyId] = useState<string | null>(null);
    const [choosingReasonFor, setChoosingReasonFor] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const inspectorRef = useRef<HTMLElement>(null);
    const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

    const requestSeqRef = useRef(0);
    const dayNavRef = useRef<HTMLDivElement>(null);

    const load = useCallback(async (quiet = false) => {
        if (!organizationId || !timezoneReady) return;
        const seq = ++requestSeqRef.current;
        if (quiet) setRefreshing(true);
        else setLoading(true);
        try {
            const [rows, run, runningIds] = await Promise.all([
                owlLensService.fetchHighlights(organizationId, date),
                owlLensService.fetchRunState(organizationId).catch(() => null),
                isToday ? owlLensService.fetchRunningMemberIds(organizationId).catch(() => new Set<string>()) : Promise.resolve(new Set<string>()),
            ]);
            if (seq !== requestSeqRef.current) return;
            setHighlights(rows);
            setRunState(run);
            setRunningMemberIds(runningIds);
            setLoadError(null);
        } catch (err) {
            if (seq !== requestSeqRef.current) return;
            console.error('[OwlLens] load failed:', err);
            setLoadError(errorText(err, 'Could not load Owl Lens highlights.'));
        } finally {
            if (seq === requestSeqRef.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, [organizationId, timezoneReady, date, isToday]);

    useEffect(() => { load(); }, [load]);

    useEffect(() => {
        if (!isToday) return;
        const t = setInterval(() => load(true), AUTO_REFRESH_MS);
        return () => clearInterval(t);
    }, [isToday, load]);

    useEffect(() => {
        if (!organizationId) return;
        let cancelled = false;
        teamService.fetchTeams()
            .then(all => {
                if (cancelled) return;
                const mine = role === 'Manager'
                    ? all.filter(t => t.manager_id === profile?.id || (t.leadIds || []).includes(profile?.id || ''))
                    : all;
                setTeams(mine);
            })
            .catch(err => console.error('[OwlLens] teams failed:', err));
        return () => { cancelled = true; };
    }, [organizationId, role, profile?.id]);

    useEffect(() => {
        setChoosingReasonFor(null);
        setActionError(null);
        setExpandedGroups({});
        setConfirmBulkKind(null);
    }, [date]);

    const teamMemberIds = useMemo(() => {
        if (teamFilter === 'all') return null;
        const team = teams.find(t => t.id === teamFilter);
        return new Set(team?.memberIds || []);
    }, [teamFilter, teams]);

    const filtered = useMemo(() => highlights.filter(h => {
        if (teamMemberIds && !teamMemberIds.has(h.member_id)) return false;
        if (severityFilter === 'info') return h.severity === 'info' || h.severity === 'positive';
        if (severityFilter !== 'all') return h.severity === severityFilter;
        return true;
    }), [highlights, teamMemberIds, severityFilter]);

    const open = useMemo(() => filtered
        .filter(h => h.status === 'active')
        .sort((a, b) =>
            SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
            || b.updated_at.localeCompare(a.updated_at)), [filtered]);

    const reviewed = useMemo(() => filtered
        .filter(h => h.status !== 'active')
        .sort((a, b) => (b.status_at || '').localeCompare(a.status_at || '')), [filtered]);

    const shown = view === 'open' ? open : reviewed;

    const grouped = useMemo(() => {
        const map = new Map<HighlightKind, OwlLensHighlight[]>();
        for (const h of shown) {
            const list = map.get(h.kind);
            if (list) list.push(h);
            else map.set(h.kind, [h]);
        }
        return Array.from(map.entries()).map(([kind, items]) => ({
            kind,
            heading: KIND_LABEL[kind],
            items,
        }));
    }, [shown]);

    const visibleInQueue = useMemo(() => {
        return grouped.flatMap(g =>
            expandedGroups[g.kind] ? g.items : g.items.slice(0, INITIAL_GROUP_ROWS)
        );
    }, [grouped, expandedGroups]);

    // Group all active/reviewed highlights for the day by member so we can show "2 flags today" + "Also flagged today"
    const memberFlagsToday = useMemo(() => {
        const map = new Map<string, OwlLensHighlight[]>();
        for (const h of highlights) {
            const list = map.get(h.member_id);
            if (list) list.push(h);
            else map.set(h.member_id, [h]);
        }
        return map;
    }, [highlights]);

    const nonProductive = useMemo(() => highlights
        .filter(h => h.kind === 'non_productive' && h.status === 'active')
        .sort((a, b) =>
            num(b.evidence.share_pct) - num(a.evidence.share_pct)
            || a.member_name.localeCompare(b.member_name)), [highlights]);
    const npKey = nonProductive.map(h => h.id).sort().join(',');
    const npDay = `${organizationId}:${date}`;
    const [npSeen, setNpSeen] = useState<Record<string, string>>(readNpSeen);
    const closeNonProductive = () => {
        const next = { ...npSeen, [npDay]: npKey };
        setNpSeen(next);
        writeNpSeen(next);
    };

    const npOpen = !loading && !loadError
        && nonProductive.length > 0 && npSeen[npDay] !== npKey;
    const dayLabel = isToday
        ? 'Today'
        : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

    const filtersActive = severityFilter !== 'all' || teamFilter !== 'all';

    const fmtTime = useCallback((iso: string | null) => {
        if (!iso) return '';
        return new Date(iso)
            .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })
            .toLowerCase();
    }, [tz]);

    const selected = shown.find(h => h.id === selectedId) ?? visibleInQueue[0] ?? shown[0] ?? null;

    const evidenceMap = useMemo(
        () => new Map(shown.map(h => [h.id, buildEvidence(h, isToday, fmtTime)])),
        [shown, isToday, fmtTime],
    );

    const select = (id: string, shouldScroll = true) => {
        setSelectedId(id);
        setChoosingReasonFor(null);
        if (shouldScroll && typeof window !== 'undefined' && !window.matchMedia('(min-width: 900px)').matches) {
            inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    const jumpToFlag = (target: OwlLensHighlight) => {
        const targetView: View = target.status === 'active' ? 'open' : 'reviewed';
        if (view !== targetView) setView(targetView);
        setExpandedGroups(prev => ({ ...prev, [target.kind]: true }));
        select(target.id);
    };

    const handleQueueKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (visibleInQueue.length === 0) return;
        const currentIdx = selected ? visibleInQueue.findIndex(item => item.id === selected.id) : 0;
        let nextIdx = -1;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            nextIdx = Math.min(visibleInQueue.length - 1, currentIdx + 1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            nextIdx = Math.max(0, currentIdx - 1);
        } else if (e.key === 'Home') {
            e.preventDefault();
            nextIdx = 0;
        } else if (e.key === 'End') {
            e.preventDefault();
            nextIdx = visibleInQueue.length - 1;
        }

        if (nextIdx >= 0 && visibleInQueue[nextIdx]) {
            const target = visibleInQueue[nextIdx]!;
            select(target.id, false);
            optionRefs.current.get(target.id)?.focus();
        }
    };

    const review = async (h: OwlLensHighlight, status: HighlightStatus, reason?: string) => {
        const leavesView = view === 'open' ? status !== 'active' : status === 'active';
        const at = visibleInQueue.findIndex(x => x.id === h.id);
        const nextId = leavesView ? (visibleInQueue[at + 1] ?? visibleInQueue[at - 1])?.id ?? null : h.id;
        setBusyId(h.id);
        setActionError(null);
        try {
            await owlLensService.setStatus(h.id, status, reason);
            const now = new Date().toISOString();
            setHighlights(prev => prev.map(x => x.id !== h.id ? x : {
                ...x,
                status,
                status_reason: status === 'expected' ? (reason ?? null) : null,
                status_by_name: status === 'active' ? null : (profile?.full_name ?? null),
                status_at: status === 'active' ? null : now,
            }));
            setChoosingReasonFor(null);
            setSelectedId(nextId);
        } catch (err) {
            console.error('[OwlLens] review failed:', err);
            setActionError(errorText(err, 'Could not save that change. Please try again.'));
        } finally {
            setBusyId(null);
        }
    };

    const acknowledgeGroup = async (kind: HighlightKind, items: OwlLensHighlight[]) => {
        if (!canReview || items.length === 0) return;
        setBulkBusyKind(kind);
        setActionError(null);
        try {
            await Promise.all(items.map(item => owlLensService.setStatus(item.id, 'acknowledged')));
            const ids = new Set(items.map(i => i.id));
            const now = new Date().toISOString();
            setHighlights(prev => prev.map(x => !ids.has(x.id) ? x : {
                ...x,
                status: 'acknowledged',
                status_reason: null,
                status_by_name: profile?.full_name ?? null,
                status_at: now,
            }));
            setConfirmBulkKind(null);
            if (selected && ids.has(selected.id)) {
                setSelectedId(null);
            }
        } catch (err) {
            console.error('[OwlLens] bulk acknowledge failed:', err);
            setActionError(errorText(err, 'Could not acknowledge all items in this group. Please try again.'));
        } finally {
            setBulkBusyKind(null);
        }
    };

    const shiftDay = (delta: number) => {
        const [y, m, d] = date.split('-').map(Number);
        const next = new Date(y!, m! - 1, d! + delta).toLocaleDateString('en-CA');
        setPickedDate(next >= today ? null : next);
    };

    return (
        <div className="min-h-full bg-main text-text-main font-sans">
            {/* max-w-[1308px] minus px-6 (48px) = 1260px = 360px queue + 20px gap + 880px detail card */}
            <div className="max-w-[1308px] mx-auto px-4 sm:px-6 py-6">
                {/* Page Header */}
                <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between mb-6">
                    <div>
                        <h1 className="text-[26px] leading-tight font-semibold tracking-normal text-text-main">
                            Owl Lens
                        </h1>
                        <p className={clsx('text-[14px] mt-1', SECONDARY_TEXT)}>
                            Activity that breaks a company rule or differs from someone&apos;s usual pattern.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        {teams.length > 0 && (
                            <div className="w-40 md:w-44 h-10">
                                <FilterSelect
                                    icon={<Users className="w-3.5 h-3.5 text-text-muted" />}
                                    value={teamFilter}
                                    onChange={setTeamFilter}
                                    className="h-10"
                                    options={[
                                        { id: 'all', name: role === 'Manager' ? 'All my teams' : 'All teams' },
                                        ...teams.map(t => ({ id: t.id, name: t.name })),
                                    ]}
                                />
                            </div>
                        )}
                        <div className="w-36 md:w-40 h-10">
                            <FilterSelect
                                icon={<Filter className="w-3.5 h-3.5 text-text-muted" />}
                                value={severityFilter}
                                onChange={v => setSeverityFilter(v as SeverityFilter)}
                                className="h-10"
                                sortOptions={false}
                                options={[
                                    { id: 'all', name: 'All severities' },
                                    { id: 'critical', name: 'Critical' },
                                    { id: 'warning', name: 'Warning' },
                                    { id: 'info', name: 'Info & positive' },
                                ]}
                            />
                        </div>

                        <div
                            ref={dayNavRef}
                            className="flex items-center h-10 bg-surface border border-border rounded-xl overflow-hidden"
                        >
                            <button
                                type="button"
                                onClick={() => shiftDay(-1)}
                                className="h-full px-2.5 hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors border-r border-border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                                aria-label="Previous day"
                                title="Previous day"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2} />
                            </button>
                            <DatePicker
                                value={date}
                                onChange={val => setPickedDate(val >= today ? null : val)}
                                maxDate={today}
                                anchorRef={dayNavRef}
                                className="h-full min-w-[150px] md:min-w-[170px]"
                                triggerClassName="h-full px-3 py-0 border-0 bg-transparent hover:bg-surface-hover shadow-none rounded-none w-full"
                            />
                            <button
                                type="button"
                                onClick={() => shiftDay(1)}
                                className="h-full px-2.5 hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors disabled:opacity-30 border-l border-border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                                aria-label="Next day"
                                title="Next day"
                                disabled={isToday}
                            >
                                <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
                            </button>
                        </div>

                        <RefreshButton
                            onClick={() => load(true)}
                            refreshing={refreshing}
                            label="Refresh"
                            className="h-10 w-10 rounded-xl"
                        />
                    </div>
                </header>

                {loading ? (
                    <div className="min-h-[50vh] flex items-center justify-center bg-surface border border-border rounded-xl">
                        <LoadingState message="Checking today's activity..." />
                    </div>
                ) : loadError ? (
                    <div className="bg-surface border border-border rounded-xl p-8">
                        <EmptyState
                            icon={<AlertTriangle className="w-8 h-8 text-text-muted" aria-hidden />}
                            title="Owl Lens could not load"
                            description={`${loadError} Check your connection and try loading again.`}
                            action={
                                <button
                                    type="button"
                                    onClick={() => load()}
                                    className="px-4 py-2 rounded-lg bg-[#001B4D] hover:bg-[#002766] text-white dark:bg-accent dark:text-slate-950 text-[14px] font-medium active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                                >
                                    Try again
                                </button>
                            }
                        />
                    </div>
                ) : (
                    <div className="flex flex-col gap-4 pb-6">
                        {actionError && (
                            <div
                                role="alert"
                                className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-rose-500/30 bg-rose-50 text-[14px] text-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                            >
                                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                                <span className="flex-1">{actionError}</span>
                                <button
                                    type="button"
                                    onClick={() => setActionError(null)}
                                    aria-label="Dismiss error"
                                    className="shrink-0 opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {shown.length === 0 ? (
                            <div className="bg-surface border border-border rounded-xl overflow-hidden">
                                <div className="flex items-center gap-6 border-b border-border px-4 h-12">
                                    <QueueTabs view={view} openCount={open.length} reviewedCount={reviewed.length} onChange={setView} />
                                </div>
                                <div className="p-10">
                                    <CalmState
                                        view={view}
                                        isToday={isToday}
                                        filtersActive={filtersActive}
                                        neverChecked={!runState?.last_run_at && highlights.length === 0}
                                        onClearFilters={() => {
                                            setSeverityFilter('all');
                                            setTeamFilter('all');
                                        }}
                                        onSwitchToOpen={() => setView('open')}
                                        onPreviousDay={() => shiftDay(-1)}
                                    />
                                </div>
                            </div>
                        ) : (
                            /* Master-Detail Workspace: 360px queue + fluid detail (max 880px), equal height */
                            <div className="grid grid-cols-1 min-[900px]:grid-cols-[360px_minmax(0,1fr)] gap-5 items-start">
                                {/* Queue */}
                                <section
                                    className="bg-surface border border-border rounded-xl overflow-hidden flex flex-col min-[900px]:h-[calc(100vh-190px)] min-[900px]:min-h-[540px]"
                                    aria-label="Flags queue"
                                >
                                    <div className="flex items-center gap-6 border-b border-border px-4 h-12 shrink-0">
                                        <QueueTabs view={view} openCount={open.length} reviewedCount={reviewed.length} onChange={setView} />
                                    </div>

                                    <div
                                        role="listbox"
                                        aria-label={view === 'open' ? 'Needs attention flags' : 'Reviewed flags'}
                                        aria-activedescendant={selected ? `owl-opt-${selected.id}` : undefined}
                                        onKeyDown={handleQueueKeyDown}
                                        className="flex-1 min-h-0 overflow-y-auto divide-y divide-border"
                                    >
                                        {grouped.map(group => {
                                            const isExpanded = !!expandedGroups[group.kind];
                                            const visibleItems = isExpanded ? group.items : group.items.slice(0, INITIAL_GROUP_ROWS);
                                            const remainingCount = group.items.length - visibleItems.length;
                                            const showBulkAck = group.kind === 'not_started' && view === 'open' && canReview;
                                            const isConfirmingBulk = confirmBulkKind === group.kind;

                                            return (
                                                <div key={group.kind} role="group" aria-labelledby={`owl-grp-${group.kind}`}>
                                                    <div className="px-4 py-2.5 bg-main/60 border-b border-border space-y-2">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span
                                                                id={`owl-grp-${group.kind}`}
                                                                className={clsx('text-[14px] font-medium tabular-nums', SECONDARY_TEXT)}
                                                            >
                                                                {group.heading} ({countFmt(group.items.length)})
                                                            </span>
                                                            {showBulkAck && !isConfirmingBulk && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setConfirmBulkKind(group.kind)}
                                                                    className="px-2 py-0.5 rounded text-[14px] font-medium text-[#001B4D] dark:text-accent hover:bg-surface-hover transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                                                                >
                                                                    Acknowledge all
                                                                </button>
                                                            )}
                                                        </div>

                                                        {showBulkAck && isConfirmingBulk && (
                                                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/70 text-[14px]">
                                                                <span className="text-text-main tabular-nums">
                                                                    Acknowledge {countFmt(group.items.length)} {group.items.length === 1 ? 'item' : 'items'}?
                                                                </span>
                                                                <div className="flex items-center gap-2 shrink-0">
                                                                    <button
                                                                        type="button"
                                                                        disabled={bulkBusyKind === group.kind}
                                                                        onClick={() => acknowledgeGroup(group.kind, group.items)}
                                                                        className="px-2.5 py-0.5 rounded bg-[#001B4D] text-white dark:bg-accent dark:text-slate-950 font-medium hover:opacity-90 disabled:opacity-50"
                                                                    >
                                                                        {bulkBusyKind === group.kind ? 'Saving...' : 'Confirm'}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={bulkBusyKind === group.kind}
                                                                        onClick={() => setConfirmBulkKind(null)}
                                                                        className={clsx('px-2 py-0.5 rounded hover:bg-surface-hover', SECONDARY_TEXT)}
                                                                    >
                                                                        Cancel
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="divide-y divide-border/70">
                                                        {visibleItems.map(h => {
                                                            const isSelected = selected?.id === h.id;
                                                            const ev = evidenceMap.get(h.id);
                                                            const memberCount = memberFlagsToday.get(h.member_id)?.length ?? 1;
                                                            return (
                                                                <button
                                                                    key={h.id}
                                                                    id={`owl-opt-${h.id}`}
                                                                    ref={el => {
                                                                        if (el) optionRefs.current.set(h.id, el);
                                                                        else optionRefs.current.delete(h.id);
                                                                    }}
                                                                    type="button"
                                                                    role="option"
                                                                    aria-selected={isSelected}
                                                                    tabIndex={isSelected ? 0 : -1}
                                                                    onClick={() => select(h.id)}
                                                                    className={clsx(
                                                                        'w-full text-left px-4 py-3 block border-l-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent',
                                                                        isSelected
                                                                            ? 'bg-surface-hover border-[#001B4D] dark:border-accent'
                                                                            : 'bg-transparent hover:bg-surface-hover/60 border-transparent'
                                                                    )}
                                                                >
                                                                    <div className="flex items-baseline justify-between gap-2">
                                                                        <span className={clsx(
                                                                            'text-[15px] text-text-main truncate',
                                                                            isSelected ? 'font-semibold' : 'font-medium'
                                                                        )}>
                                                                            {h.member_name}
                                                                        </span>
                                                                        <div className="flex items-center gap-2 shrink-0">
                                                                            {h.severity === 'critical' && (
                                                                                <span className={clsx('text-[14px] font-medium', CRITICAL_TEXT_TOKEN)}>
                                                                                    Critical
                                                                                </span>
                                                                            )}
                                                                            <span className={clsx('text-[14px] tabular-nums', SECONDARY_TEXT)}>
                                                                                {fmtTime(h.detected_at)}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                    <p className={clsx('text-[14px] truncate mt-0.5', SECONDARY_TEXT)}>
                                                                        {ev?.queueLine || h.detail}
                                                                    </p>
                                                                    {memberCount > 1 && (
                                                                        <p className={clsx('text-[14px] mt-0.5 tabular-nums', SECONDARY_TEXT)}>
                                                                            {countFmt(memberCount)} flags today
                                                                        </p>
                                                                    )}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {group.items.length > INITIAL_GROUP_ROWS && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedGroups(prev => ({ ...prev, [group.kind]: !isExpanded }))}
                                                            className="w-full text-left px-4 py-2.5 text-[14px] font-medium text-[#001B4D] dark:text-accent hover:bg-surface-hover/60 border-t border-border/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                                                        >
                                                            {isExpanded ? 'Show less' : `Show ${countFmt(remainingCount)} more`}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>

                                {/* Detail Pane — sizes to content (no large empty gap above action bar) */}
                                {selected && (
                                    <section
                                        ref={inspectorRef}
                                        aria-label="Flag details"
                                        className="w-full max-w-[880px] bg-surface border border-border rounded-xl overflow-hidden flex flex-col scroll-mt-4 min-[900px]:max-h-[calc(100vh-190px)]"
                                    >
                                        <Inspector
                                            key={selected.id}
                                            h={selected}
                                            organizationId={organizationId!}
                                            evidence={evidenceMap.get(selected.id) ?? buildEvidence(selected, isToday, fmtTime)}
                                            otherFlagsToday={(memberFlagsToday.get(selected.member_id) || []).filter(x => x.id !== selected.id)}
                                            isTimerRunning={isToday && runningMemberIds.has(selected.member_id)}
                                            canReview={canReview}
                                            busy={busyId === selected.id}
                                            choosingReason={choosingReasonFor === selected.id}
                                            tz={tz}
                                            fmtTime={fmtTime}
                                            onSelectOther={jumpToFlag}
                                            onReview={(status, reason) => review(selected, status, reason)}
                                            onChooseReason={show => setChoosingReasonFor(show ? selected.id : null)}
                                        />
                                    </section>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Non-Productive Alert Modal */}
            <Modal
                isOpen={npOpen}
                onClose={closeNonProductive}
                title="Non-productive time over 25%"
                subtitle={`${dayLabel}: ${nonProductive.length} ${nonProductive.length === 1 ? 'person' : 'people'} spent a quarter or more of their tracked time on non-productive sites.`}
                height="h-auto"
                maxWidth="max-w-xl"
                footer={
                    <>
                        {isAdmin && (
                            <p className={clsx('sm:mr-auto text-[14px]', SECONDARY_TEXT)}>
                                Manage site rules in{' '}
                                <Link to="/dashboard/settings?tab=telemetry" onClick={closeNonProductive} className="font-medium text-text-main underline hover:opacity-80">
                                    Settings &rarr; Telemetry
                                </Link>
                            </p>
                        )}
                        <button
                            type="button"
                            onClick={closeNonProductive}
                            className="px-4 py-2 rounded-lg bg-[#001B4D] hover:bg-[#002766] text-white dark:bg-accent dark:text-slate-950 text-[14px] font-medium active:scale-[0.98] transition-transform"
                        >
                            Got it
                        </button>
                    </>
                }
            >
                <div className="divide-y divide-border">
                    {nonProductive.map(h => {
                        const sites = Object.entries((h.evidence.domains as Record<string, unknown>) || {})
                            .sort(([, a], [, b]) => num(b) - num(a));
                        return (
                            <div key={h.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <Globe className="w-4 h-4 text-text-muted shrink-0" aria-hidden />
                                        <span className="text-[15px] font-medium text-text-main truncate">{h.member_name}</span>
                                    </div>
                                    <p className={clsx('text-[14px] mt-0.5 pl-6 tabular-nums', SECONDARY_TEXT)}>
                                        {fmtMins(num(h.evidence.nonproductive_mins))} of {fmtMins(num(h.evidence.tracked_mins))} tracked
                                    </p>
                                    {sites.length > 0 && (
                                        <div className="flex flex-wrap gap-2 mt-2 pl-6">
                                            {sites.slice(0, 4).map(([domain, m]) => (
                                                <span key={domain} className="px-2 py-0.5 rounded bg-surface-hover border border-border text-[14px] text-text-main tabular-nums">
                                                    {domain} ({fmtMins(num(m))})
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <span className="text-[15px] font-semibold text-text-main tabular-nums shrink-0">
                                    {num(h.evidence.share_pct)}%
                                </span>
                            </div>
                        );
                    })}
                </div>
            </Modal>
        </div>
    );
}

// ---------------------------------------------------------------- queue tabs

function QueueTabs({
    view,
    openCount,
    reviewedCount,
    onChange,
}: {
    view: View;
    openCount: number;
    reviewedCount: number;
    onChange: (v: View) => void;
}) {
    return (
        <>
            <button
                type="button"
                onClick={() => onChange('open')}
                className={clsx(
                    'h-full flex items-center gap-1.5 text-[14px] font-medium border-b-2 -mb-px transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent',
                    view === 'open'
                        ? 'text-text-main border-[#001B4D] dark:border-accent'
                        : `${SECONDARY_TEXT} hover:text-text-main border-transparent`
                )}
            >
                <span>Needs attention</span>
                <span>{countFmt(openCount)}</span>
            </button>
            <button
                type="button"
                onClick={() => onChange('reviewed')}
                className={clsx(
                    'h-full flex items-center gap-1.5 text-[14px] font-medium border-b-2 -mb-px transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent',
                    view === 'reviewed'
                        ? 'text-text-main border-[#001B4D] dark:border-accent'
                        : `${SECONDARY_TEXT} hover:text-text-main border-transparent`
                )}
            >
                <span>Reviewed</span>
                <span>{countFmt(reviewedCount)}</span>
            </button>
        </>
    );
}

// ---------------------------------------------------------------- evidence model

interface BuiltEvidence {
    headline: string;
    queueLine: string;
    meaningLine: string;
    ruleNote: string;
    hasWindowTimeline: boolean;
    trackedMins: number | null;
    stretches: number;
    missedDays: number | null;
    usualStart: string | null;
    lastWorked: string | null;
    sites: [string, number][];
}

function buildEvidence(
    h: OwlLensHighlight,
    isToday: boolean,
    fmtTime: (iso: string | null) => string,
): BuiltEvidence {
    const e = h.evidence || {};
    const has = (k: string) => e[k] !== undefined && e[k] !== null;
    const who = firstName(h.member_name);
    const whoPoss = possessive(who);
    const rawApp = typeof e.app === 'string' && e.app ? e.app : '';
    const app = rawApp ? mapAppName(rawApp) : '';
    const stretches = Math.max(1, num(e.stretches));
    const clicks = has('clicks') ? num(e.clicks) : null;
    const keystrokes = has('keystrokes') ? num(e.keystrokes) : null;

    let headline = highlightTitle(h);
    let queueLine = h.detail;
    let meaningLine = h.detail;
    let ruleNote = h.baseline_source === 'rule'
        ? 'Flagged by a company rule rather than a personal baseline.'
        : 'Flagged against this person\'s usual pattern.';
    let hasWindowTimeline = Boolean(h.window_start && h.window_end);
    let trackedMins: number | null = has('minutes') ? num(e.minutes) : null;
    let missedDays: number | null = null;
    let usualStart: string | null = null;
    let lastWorked: string | null = null;
    let sites: [string, number][] = [];

    switch (h.kind) {
        case 'not_started': {
            hasWindowTimeline = false;
            trackedMins = null;
            missedDays = Math.max(1, num(e.missed_working_days));
            usualStart = has('usual_start_min') ? clock(e.usual_start_min) : null;
            lastWorked = shortDate(e.last_worked) || null;
            headline = missedDays >= 2
                ? `${who} has not tracked time for ${countFmt(missedDays)} working days in a row`
                : `${who} has not started tracking ${isToday ? 'today' : 'on this workday'}`;
            queueLine = missedDays >= 2
                ? `${countFmt(missedDays)} working days without tracked time`
                : usualStart ? `Usually starts around ${usualStart}` : 'No time recorded yet';
            meaningLine = missedDays >= 2
                ? `${who} missed ${countFmt(missedDays)} scheduled workdays in a row${lastWorked ? ` and last tracked on ${lastWorked}` : ''}.`
                : `${isToday ? 'No time has been recorded today.' : 'No time was recorded on this day.'}${usualStart ? ` ${who} usually starts around ${usualStart}, and this flag appears an hour past that time.` : ''}`;
            break;
        }
        case 'low_input': {
            const m = num(e.minutes);
            headline = `${whoPoss} timer ran for ${fmtMins(m)} with almost no typing or clicking`;
            queueLine = `Timer ran ${fmtMins(m)} with minimal input`;
            meaningLine = `${whoPoss} timer kept running${stretches > 1 ? ` across ${countFmt(stretches)} stretches` : ''} while ${app || 'the active app'} stayed open with only a few seconds of keyboard or mouse input each minute.`;
            ruleNote = 'Flagged by company low-input rule (minimum 45 min).';
            break;
        }
        case 'idle': {
            if (e.pattern === 'share') {
                hasWindowTimeline = false;
                const idleShare = num(e.idle_share);
                const usualShare = num(e.usual_idle_share);
                const tracked = num(e.tracked_mins);
                trackedMins = tracked;
                headline = `${pct(idleShare)} of ${whoPoss} ${fmtMins(tracked)} shift had no keyboard or mouse activity`;
                queueLine = `${pct(idleShare)} idle across ${fmtMins(tracked)} tracked`;
                meaningLine = `${pct(idleShare)} of the shift had zero input compared with ${whoPoss} usual ${pct(usualShare)} average.`;
            } else {
                const stretch = num(e.minutes);
                const stop = num(e.idle_stop_mins);
                headline = `${whoPoss} timer ran for ${fmtMins(stretch)} with zero keyboard or mouse activity`;
                queueLine = `Timer ran ${fmtMins(stretch)} with no input`;
                meaningLine = `The timer stayed active${stretches > 1 ? ` across ${countFmt(stretches)} stretches` : ''} with zero input, which usually means ${who} stepped away without pausing.${stop > 0 && stretch > stop ? ` It exceeded the ${countFmt(stop)} min auto-stop limit.` : ''}`;
                ruleNote = stop > 0 ? `Flagged by company ${countFmt(stop)} min idle rule.` : 'Flagged by company idle rule.';
            }
            break;
        }
        case 'input_pattern': {
            const m = num(e.minutes);
            if (e.pattern === 'held_key') {
                const rate = m > 0 ? Math.round(num(e.keystrokes) / m) : 0;
                const multiple = rate > 0 ? (rate / 350).toFixed(1) : null;
                headline = multiple
                    ? `${who} typed ${multiple}× the human limit for ${fmtMins(m)}`
                    : `${who} logged ${countFmt(e.keystrokes)} keys in ${fmtMins(m)}`;
                queueLine = multiple
                    ? `${countFmt(rate)} keys/min (${multiple}× limit) for ${fmtMins(m)}`
                    : `${countFmt(e.keystrokes)} keys in ${fmtMins(m)}`;
                meaningLine = `Keystrokes arrived at about ${countFmt(rate)} keys/min against a 350 keys/min limit${clicks !== null ? `, with ${countFmt(clicks)} clicks` : ''}${app ? ` in ${app}` : ''}, which suggests a held or weighted key keeping the timer active.`;
                ruleNote = `Flagged by company typing rule (${countFmt(e.keystrokes)} keys total${clicks !== null ? ` and ${countFmt(clicks)} clicks` : ''}).`;
            } else if (e.pattern === 'move_only') {
                headline = `${whoPoss} mouse moved for ${fmtMins(m)} with zero keys or clicks`;
                queueLine = `${fmtMins(m)} of mouse movement only`;
                meaningLine = `Continuous mouse movement was recorded${stretches > 1 ? ` across ${countFmt(stretches)} stretches` : ''} without a single keystroke or click${app ? ` in ${app}` : ''}, matching mouse-jiggler behavior.`;
                ruleNote = 'Flagged by company move-only rule.';
            } else {
                headline = `${who} had ${fmtMins(m)} of non-stop input with no natural pauses`;
                queueLine = `${fmtMins(m)} continuous input without pauses`;
                meaningLine = `Activity stayed continuous${stretches > 1 ? ` across ${countFmt(stretches)} stretches` : ''} without normal human pauses${app ? ` in ${app}` : ''}, which suggests a macro or script.`;
                ruleNote = 'Flagged by company continuous-input rule.';
            }
            break;
        }
        case 'automation_app': {
            const detected = typeof e.apps === 'string' && e.apps ? e.apps : (app || 'An automation tool');
            const fgAppRaw = typeof e.foreground_app === 'string' ? e.foreground_app : '';
            const fgApp = fgAppRaw ? mapAppName(fgAppRaw) : '';
            headline = `${detected} ran during ${whoPoss} tracked session`;
            queueLine = `${detected} detected running`;
            meaningLine = `${detected} was running on ${whoPoss} computer${fgApp ? ` while ${fgApp} was focused` : ''}${keystrokes !== null && clicks !== null ? `, with ${countFmt(keystrokes)} keys and ${countFmt(clicks)} clicks in that minute` : ''}.`;
            ruleNote = 'Flagged by company automation-app rule.';
            break;
        }
        case 'long_day': {
            hasWindowTimeline = false;
            const tracked = num(e.tracked_mins);
            const usual = num(e.usual_mins);
            const longestBreak = num(e.longest_break_mins);
            trackedMins = tracked;
            headline = `${who} tracked ${fmtMins(tracked)} against a usual ${fmtMins(usual)} day`;
            queueLine = `${fmtMins(tracked)} tracked (usual ${fmtMins(usual)})`;
            meaningLine = `This workday ran ${usual > 0 ? `${fmtMins(tracked - usual)} longer than ${whoPoss} normal shift` : 'much longer than normal'}${has('longest_break_mins') ? `, with a longest break of ${fmtMins(longestBreak)}` : ''}.`;
            break;
        }
        case 'app_mix': {
            hasWindowTimeline = false;
            const share = pct(e.unfamiliar_share);
            const tracked = num(e.tracked_mins);
            trackedMins = tracked;
            headline = `${who} spent ${share} of tracked time in apps they rarely use`;
            queueLine = `${share} of tracked time in apps they rarely use`;
            meaningLine = `${share} of ${fmtMins(tracked)} tracked went to apps that rarely appear in ${whoPoss} past four weeks of work.`;
            break;
        }
        case 'non_productive': {
            hasWindowTimeline = false;
            const share = num(e.share_pct);
            const npMins = num(e.nonproductive_mins);
            const tracked = num(e.tracked_mins);
            trackedMins = tracked;
            sites = Object.entries((e.domains as Record<string, unknown>) || {})
                .map(([d, v]) => [d, num(v)] as [string, number])
                .sort(([, a], [, b]) => b - a);
            headline = `${who} spent ${share}% of tracked time on non-productive sites`;
            queueLine = sites.length > 0 ? `${share}% on ${sites[0]![0]}` : `${share}% on non-productive sites`;
            meaningLine = `${fmtMins(npMins)} of ${fmtMins(tracked)} tracked went to sites marked non-productive in company policy (25% limit).`;
            ruleNote = 'Flagged by company restricted-sites policy.';
            break;
        }
        case 'focus': {
            const run = num(e.minutes);
            const usualRun = num(e.usual_run_mins);
            headline = `${who} held an unbroken ${fmtMins(run)} focus stretch`;
            queueLine = `${fmtMins(run)} unbroken focus`;
            meaningLine = `${who} stayed steadily active for ${fmtMins(run)}${usualRun > 0 ? `, beating a typical best of ${fmtMins(usualRun)}` : ''}${app ? ` in ${app}` : ''}.`;
            break;
        }
    }

    void fmtTime;
    return {
        headline,
        queueLine,
        meaningLine,
        ruleNote,
        hasWindowTimeline,
        trackedMins,
        stretches,
        missedDays,
        usualStart,
        lastWorked,
        sites,
    };
}

// ---------------------------------------------------------------- inspector

interface InspectorProps {
    h: OwlLensHighlight;
    organizationId: string;
    evidence: BuiltEvidence;
    otherFlagsToday: OwlLensHighlight[];
    isTimerRunning: boolean;
    canReview: boolean;
    busy: boolean;
    choosingReason: boolean;
    tz: string;
    fmtTime: (iso: string | null) => string;
    onSelectOther: (other: OwlLensHighlight) => void;
    onReview: (status: HighlightStatus, reason?: string) => void;
    onChooseReason: (open: boolean) => void;
}

const SEVERITY_BADGE_CLASS: Record<HighlightSeverity, string> = {
    critical: `${CRITICAL_PILL_TOKEN} ${CRITICAL_TEXT_TOKEN}`,
    warning: 'bg-surface-hover text-text-main border-border',
    info: 'bg-surface-hover text-text-main border-border',
    positive: 'bg-surface-hover text-text-main border-border',
};

function Inspector({
    h,
    organizationId,
    evidence,
    otherFlagsToday,
    isTimerRunning,
    canReview,
    busy,
    choosingReason,
    tz,
    fmtTime,
    onSelectOther,
    onReview,
    onChooseReason,
}: InspectorProps) {
    const link = sourceLink(h);
    const personUrl = `/dashboard/people/${encodeURIComponent(h.member_id)}/edit`;
    const [overflowOpen, setOverflowOpen] = useState(false);
    const overflowRef = useRef<HTMLDivElement>(null);

    const [screenshots, setScreenshots] = useState<{ path: string; recordedAt: string; activityPercent: number }[]>([]);
    const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
    const [weekCount, setWeekCount] = useState<number>(0);

    useEffect(() => {
        let cancelled = false;

        if (h.window_start && h.window_end) {
            owlLensService
                .fetchWindowScreenshots(organizationId, h.member_id, h.window_start, h.window_end)
                .then(rows => { if (!cancelled) setScreenshots(rows); })
                .catch(() => { /* optional proof */ });
        }

        owlLensService
            .fetchMemberKindWeekCount(organizationId, h.member_id, h.kind, h.business_date)
            .then(cnt => { if (!cancelled) setWeekCount(cnt); })
            .catch(() => { /* optional history */ });

        return () => { cancelled = true; };
    }, [organizationId, h.id, h.member_id, h.kind, h.business_date, h.window_start, h.window_end]);

    useEffect(() => {
        if (!overflowOpen) return;
        function handleOutside(e: MouseEvent) {
            if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
                setOverflowOpen(false);
            }
        }
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [overflowOpen]);

    const showRunningStatus = isTimerRunning && h.kind !== 'not_started';

    return (
        <div className="flex flex-col bg-surface">
            {/* Content Area — sizes cleanly to content, scrolls only when taller than viewport */}
            <div className="px-6 py-6 space-y-5 overflow-y-auto">
                {/* 1. Header: single severity pill + member profile link + running status */}
                <header className="space-y-3">
                    <div className="flex items-center gap-3 flex-wrap">
                        <span
                            className={clsx(
                                'inline-flex items-center px-2.5 py-0.5 rounded-md text-[14px] font-medium border',
                                SEVERITY_BADGE_CLASS[h.severity]
                            )}
                        >
                            {SEVERITY_LABEL[h.severity]}
                        </span>

                        <Link
                            to={personUrl}
                            className="text-[15px] font-medium text-[#001B4D] dark:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent rounded"
                        >
                            {h.member_name}
                        </Link>

                        {showRunningStatus && (
                            <span className={clsx('text-[14px] tabular-nums', SECONDARY_TEXT)}>
                                Still running (elapsed as of {fmtTime(h.updated_at)})
                            </span>
                        )}
                    </div>

                    {/* 24px Reason Headline */}
                    <h2 className="text-[24px] leading-snug font-semibold tracking-normal text-text-main max-w-[65ch]">
                        {evidence.headline}
                    </h2>

                    {/* Supporting sentence directly under headline */}
                    <p className="text-[15px] leading-relaxed text-text-main max-w-[65ch]">
                        {evidence.meaningLine}
                    </p>
                </header>

                {/* 2. Evidence */}
                <div className="space-y-4 pt-4 border-t border-border">
                    {h.kind === 'not_started' && evidence.missedDays !== null ? (
                        <UntrackedDaysView
                            missedDays={evidence.missedDays}
                            usualStart={evidence.usualStart}
                            lastWorked={evidence.lastWorked}
                        />
                    ) : evidence.hasWindowTimeline && h.window_start && h.window_end ? (
                        <WindowTimeline
                            windowStart={h.window_start}
                            windowEnd={h.window_end}
                            trackedMins={evidence.trackedMins}
                            stretches={evidence.stretches}
                            tz={tz}
                        />
                    ) : null}

                    {evidence.sites.length > 0 && (
                        <div className="space-y-2 max-w-[65ch]">
                            <p className={clsx('text-[14px] font-medium', SECONDARY_TEXT)}>Top non-productive sites</p>
                            <ul className="divide-y divide-border border-y border-border">
                                {evidence.sites.slice(0, 5).map(([domain, m]) => (
                                    <li key={domain} className="flex items-center justify-between py-2.5 text-[15px]">
                                        <span className="text-text-main truncate">{domain}</span>
                                        <span className={clsx('tabular-nums shrink-0', SECONDARY_TEXT)}>{fmtMins(m)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Rule & history context */}
                    <div className={clsx('space-y-1 text-[14px]', SECONDARY_TEXT)}>
                        <p>{evidence.ruleNote}</p>
                        {weekCount >= 2 && (
                            <p className="tabular-nums">
                                {ordinalWord(weekCount)} flagged day this week for {KIND_LABEL[h.kind].toLowerCase()}.
                            </p>
                        )}
                        {otherFlagsToday.length > 0 && (
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span>Also flagged today:</span>
                                {otherFlagsToday.map(other => (
                                    <button
                                        key={other.id}
                                        type="button"
                                        onClick={() => onSelectOther(other)}
                                        className="font-medium text-[#001B4D] dark:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent rounded"
                                    >
                                        {highlightTitle(other)}
                                    </button>
                                ))}
                            </p>
                        )}
                    </div>

                    {/* Window Screenshots (up to 3 thumbnails) */}
                    {screenshots.length > 0 && (
                        <div className="space-y-2">
                            <p className={clsx('text-[14px] font-medium', SECONDARY_TEXT)}>
                                Screenshots from this window
                            </p>
                            <div className="flex flex-wrap gap-2.5">
                                {screenshots.map((shot, idx) => (
                                    <button
                                        key={shot.path}
                                        type="button"
                                        onClick={() => setLightboxIdx(idx)}
                                        className="group relative w-32 h-20 rounded-lg border border-border overflow-hidden bg-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                                        title={`Captured at ${fmtTime(shot.recordedAt)}`}
                                    >
                                        <SecureImage
                                            path={shot.path}
                                            bucket="screenshots"
                                            className="w-full h-full object-cover"
                                        />
                                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[12px] tabular-nums">
                                            {fmtTime(shot.recordedAt)}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {h.status !== 'active' && (
                        <p className={clsx('pt-3 border-t border-border text-[14px]', SECONDARY_TEXT)}>
                            <span className="font-medium text-text-main">{STATUS_LABEL[h.status]}</span>
                            {h.status === 'expected' && h.status_reason ? ` (${h.status_reason})` : ''}
                            {h.status_by_name ? ` by ${h.status_by_name}` : ''}
                            {h.status_at ? ` at ${fmtTime(h.status_at)}` : ''}.
                        </p>
                    )}
                </div>
            </div>

            {/* Mark-as-expected inline bar */}
            {choosingReason && canReview && h.status === 'active' && (
                <div className="border-t border-border bg-surface-hover px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium text-text-main">Reason:</span>
                        {EXPECTED_REASONS.map(r => (
                            <button
                                key={r}
                                type="button"
                                disabled={busy}
                                onClick={() => onReview('expected', r)}
                                className="px-3 py-1.5 rounded-lg bg-surface border border-border hover:bg-main text-[14px] font-medium text-text-main active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() => onChooseReason(false)}
                        className={clsx('text-[14px] hover:text-text-main', SECONDARY_TEXT)}
                    >
                        Cancel
                    </button>
                </div>
            )}

            {/* 3. Bottom Action Bar — directly below content */}
            <footer className="border-t border-border px-6 py-4 bg-surface flex items-center gap-2.5 flex-wrap shrink-0">
                {canReview && h.status === 'active' && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => onReview('acknowledged')}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#001B4D] hover:bg-[#002766] dark:bg-accent dark:text-slate-950 dark:hover:bg-accent/90 text-white text-[14px] font-medium active:scale-[0.98] transition-transform disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                    >
                        <Check className="w-4 h-4" aria-hidden />
                        Acknowledge
                    </button>
                )}

                <Link
                    to={link.to}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-[14px] font-medium text-text-main active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                >
                    {link.label}
                    <ArrowUpRight className="w-4 h-4" aria-hidden />
                </Link>

                {canReview && h.status === 'active' && (
                    <div className="relative" ref={overflowRef}>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => setOverflowOpen(prev => !prev)}
                            className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-hover text-[14px] font-medium text-text-main active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                            aria-expanded={overflowOpen}
                            aria-haspopup="menu"
                        >
                            <MoreHorizontal className="w-4 h-4" aria-hidden />
                            <span>More</span>
                        </button>

                        {overflowOpen && (
                            <div
                                role="menu"
                                className="absolute left-0 bottom-full mb-1.5 w-48 rounded-xl border border-border bg-surface shadow-lg py-1 z-30"
                            >
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => { setOverflowOpen(false); onChooseReason(true); }}
                                    className="w-full text-left px-3.5 py-2 text-[14px] text-text-main hover:bg-surface-hover focus-visible:outline-none focus-visible:bg-surface-hover"
                                >
                                    Mark as expected...
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => { setOverflowOpen(false); onReview('dismissed'); }}
                                    className="w-full text-left px-3.5 py-2 text-[14px] text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus-visible:outline-none focus-visible:bg-rose-50"
                                >
                                    Dismiss flag
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {canReview && h.status !== 'active' && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => onReview('active')}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-[14px] font-medium text-text-main active:scale-[0.98] transition-transform disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#001B4D] dark:focus-visible:ring-accent"
                    >
                        <RotateCcw className="w-4 h-4" aria-hidden />
                        Put back
                    </button>
                )}
            </footer>

            {lightboxIdx !== null && screenshots.length > 0 && (
                <ScreenshotModal
                    screenshots={screenshots.map(s => ({ ...s, memberName: h.member_name }))}
                    currentIndex={lightboxIdx}
                    onClose={() => setLightboxIdx(null)}
                    onNavigate={setLightboxIdx}
                />
            )}
        </div>
    );
}

// ---------------------------------------------------------------- not_started empty-day squares

function UntrackedDaysView({
    missedDays,
    usualStart,
    lastWorked,
}: {
    missedDays: number;
    usualStart: string | null;
    lastWorked: string | null;
}) {
    const shownCount = Math.min(missedDays, 10);
    const overflow = missedDays - shownCount;

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap text-[14px]">
                <span className="font-medium text-text-main">
                    {countFmt(missedDays)} consecutive {missedDays === 1 ? 'workday' : 'workdays'} without tracked time
                </span>
                {lastWorked && (
                    <span className={clsx('tabular-nums', SECONDARY_TEXT)}>Last worked {lastWorked}</span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2" aria-label={`${missedDays} untracked working days`}>
                {Array.from({ length: shownCount }, (_, idx) => (
                    <div
                        key={idx}
                        className="w-9 h-9 rounded-lg border border-border bg-main flex items-center justify-center text-[14px] text-text-muted tabular-nums"
                        title={`Missed workday ${idx + 1}`}
                    >
                        —
                    </div>
                ))}
                {overflow > 0 && (
                    <span className={clsx('text-[14px] font-medium tabular-nums pl-1', SECONDARY_TEXT)}>
                        +{countFmt(overflow)} more
                    </span>
                )}
            </div>

            {usualStart && (
                <p className={clsx('text-[14px] tabular-nums', SECONDARY_TEXT)}>
                    Usual start time is around {usualStart}.
                </p>
            )}
        </div>
    );
}

// ---------------------------------------------------------------- window timeline (Timer range + whole-hour ticks)

const HOUR_MS = 60 * 60_000;

function computeWholeHourTicks(axisStart: number, axisEnd: number, tz: string) {
    const firstHour = Math.ceil(axisStart / HOUR_MS) * HOUR_MS;
    const ticks: { ms: number; pct: number; label: string }[] = [];
    const span = Math.max(1, axisEnd - axisStart);

    const rawHours = Math.max(1, Math.floor((axisEnd - firstHour) / HOUR_MS) + 1);
    const stepHours = rawHours > 8 ? 3 : rawHours > 5 ? 2 : 1;

    for (let ms = firstHour; ms <= axisEnd; ms += stepHours * HOUR_MS) {
        const pctPos = ((ms - axisStart) / span) * 100;
        if (pctPos < 3 || pctPos > 97) continue;
        const label = new Date(ms)
            .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })
            .toLowerCase();
        ticks.push({ ms, pct: pctPos, label });
    }
    return ticks;
}

function WindowTimeline({
    windowStart,
    windowEnd,
    trackedMins,
    stretches,
    tz,
}: {
    windowStart: string;
    windowEnd: string;
    trackedMins: number | null;
    stretches: number;
    tz: string;
}) {
    const startMs = new Date(windowStart).getTime();
    const endMs = Math.max(startMs + 60_000, new Date(windowEnd).getTime());
    const durationMs = endMs - startMs;
    const marginMs = Math.max(15 * 60_000, Math.round(durationMs * 0.15));
    const axisStart = startMs - marginMs;
    const axisEnd = endMs + marginMs;
    const axisSpan = Math.max(1, axisEnd - axisStart);

    const leftPct = Math.max(0, Math.min(100, ((startMs - axisStart) / axisSpan) * 100));
    const widthPct = Math.max(4, Math.min(100 - leftPct, (durationMs / axisSpan) * 100));
    const rightPct = leftPct + widthPct;

    const spanMins = Math.round(durationMs / 60_000);
    const isExactSingleStretch = stretches <= 1 && (trackedMins === null || Math.abs(trackedMins - spanMins) <= 5);
    const ticks = computeWholeHourTicks(axisStart, axisEnd, tz);

    const fmtClock = (ms: number) =>
        new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }).toLowerCase();

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap text-[14px]">
                <span className="font-medium text-text-main">Timer</span>
                <span className={clsx('tabular-nums', SECONDARY_TEXT)}>
                    {trackedMins !== null
                        ? `${fmtMins(trackedMins)} tracked${stretches > 1 ? ` across ${countFmt(stretches)} stretches` : ''}`
                        : `${fmtClock(startMs)} to ${fmtClock(endMs)}`}
                </span>
            </div>

            {/* Start / end labels directly on the ends of the range */}
            <div className="relative h-5 text-[14px] font-medium text-text-main tabular-nums">
                <span
                    style={{ left: `${leftPct}%` }}
                    className="absolute bottom-0 whitespace-nowrap"
                >
                    {fmtClock(startMs)}
                </span>
                <span
                    style={{ left: `${rightPct}%` }}
                    className="absolute bottom-0 -translate-x-full whitespace-nowrap"
                >
                    {fmtClock(endMs)}
                </span>
            </div>

            {/* Navy range: solid when exact single stretch, light solid fill + subtle hatching when outer span */}
            <div className="relative h-8 rounded-lg bg-main border border-border overflow-hidden">
                <div
                    className={clsx(
                        'absolute top-1 bottom-1 rounded',
                        isExactSingleStretch
                            ? 'bg-[#001B4D] dark:bg-accent'
                            : 'border border-[#001B4D]/45 dark:border-accent/55 bg-[#001B4D]/12 dark:bg-accent/15 bg-[repeating-linear-gradient(135deg,rgba(0,27,77,0.12)_0px,rgba(0,27,77,0.12)_5px,transparent_5px,transparent_10px)] dark:bg-[repeating-linear-gradient(135deg,rgba(255,215,0,0.14)_0px,rgba(255,215,0,0.14)_5px,transparent_5px,transparent_10px)]'
                    )}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    title={`${fmtClock(startMs)} to ${fmtClock(endMs)}`}
                />
            </div>

            {/* Whole-hour tick marks + labels directly under the timer range */}
            {ticks.length > 0 && (
                <div className="relative h-6">
                    {ticks.map(t => (
                        <div
                            key={t.ms}
                            style={{ left: `${t.pct}%` }}
                            className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
                        >
                            <span className="w-px h-1.5 bg-border" aria-hidden />
                            <span className={clsx('text-[14px] tabular-nums whitespace-nowrap', SECONDARY_TEXT)}>
                                {t.label}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            {!isExactSingleStretch && (
                <p className={clsx('text-[14px] pt-1', SECONDARY_TEXT)}>
                    Stretch times aren&apos;t stored, so only the outer window is shown.
                </p>
            )}
        </div>
    );
}

// ---------------------------------------------------------------- calm state

function CalmState({
    view,
    isToday,
    filtersActive,
    neverChecked,
    onClearFilters,
    onSwitchToOpen,
    onPreviousDay,
}: {
    view: View;
    isToday: boolean;
    filtersActive: boolean;
    neverChecked: boolean;
    onClearFilters: () => void;
    onSwitchToOpen: () => void;
    onPreviousDay: () => void;
}) {
    if (neverChecked) {
        return (
            <EmptyState
                icon={<Sparkles className="w-7 h-7 text-text-muted" aria-hidden />}
                title="Owl Lens has not checked yet"
                description="The first check runs within 10 minutes of Owl Lens being switched on. Check back shortly or refresh."
            />
        );
    }
    if (view === 'reviewed') {
        return (
            <EmptyState
                icon={<Check className="w-7 h-7 text-text-muted" aria-hidden />}
                title="Nothing reviewed yet"
                description="Flags you acknowledge, dismiss, or mark as expected will appear here."
                action={
                    <button
                        type="button"
                        onClick={onSwitchToOpen}
                        className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-[14px] font-medium text-text-main"
                    >
                        View needs attention
                    </button>
                }
            />
        );
    }
    if (filtersActive) {
        return (
            <EmptyState
                icon={<Filter className="w-7 h-7 text-text-muted" aria-hidden />}
                title="No flags match these filters"
                description="Clear the team or severity filter to see all flags for this day."
                action={
                    <button
                        type="button"
                        onClick={onClearFilters}
                        className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-[14px] font-medium text-text-main"
                    >
                        Clear filters
                    </button>
                }
            />
        );
    }
    return (
        <EmptyState
            icon={<ShieldCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400" aria-hidden />}
            title={isToday ? 'No flags for today' : 'No flags on this day'}
            description="No unusual activity, missed starts, or extended idle periods were detected. Switch to another day to review past activity."
            action={
                <button
                    type="button"
                    onClick={onPreviousDay}
                    className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-[14px] font-medium text-text-main"
                >
                    Check previous day
                </button>
            }
        />
    );
}
