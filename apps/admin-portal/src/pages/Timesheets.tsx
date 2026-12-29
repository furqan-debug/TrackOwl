import { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useLinkedFilters } from '../lib/linkedFilters';
import {
    ChevronLeft, ChevronRight,
    Users,
    Plus, Filter,
    Clock, FolderOpen,
    MoreVertical, Edit2, Trash2,
    Star, X, RotateCcw, AlertCircle
} from 'lucide-react';
import { LoadingState, Modal, EmptyState, FilterSelect, DatePicker, TimeField, RefreshButton, Button } from '../components/ui';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'framer-motion';
import { getGroupingDateInTz, formatDuration, manualEntryInterval, utcToZonedWallClock, zonedWallClockToUtc } from '../lib/dataUtils';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../context/FavoritesContext';

/**
 * The dialogs' way of saying something went wrong.
 *
 * These three used window.alert, which is the browser's own box: its own grey
 * chrome, its own OK button, the page frozen behind it and the address bar
 * announcing "localhost:5173 says". It belongs to no theme and looks nothing
 * like the rest of the app. This is the banner the member form already uses,
 * a shade tighter so it sits flush with the h-11 button beside it.
 */
function EntryError({ message }: { message: string | null }) {
    return (
        <AnimatePresence>
            {message && (
                <motion.div
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    className="h-full flex items-center gap-3 px-4 bg-rose-500/8 border border-rose-500/20 rounded-2xl shadow-sm text-left"
                >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <p className="text-[12px] font-bold text-rose-400 min-w-0 line-clamp-2">{message}</p>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

interface Session {
    id: string;
    user_id: string;
    project_id?: string;
    project_name?: string;
    started_at: string;
    ended_at: string | null;
    manual?: boolean;
    activity_percent?: number;
    idle_percent?: number;
    manual_percent?: number;
    duration_mins?: number;
    offline_mins?: number;
    user_name?: string;
    display_timezone?: string;
    is_active?: boolean;
    effective_end?: string;
    original_started_at?: string;
    original_ended_at?: string | null;
}

interface DailyEntry {
    date: string;
    sessions: Session[];
    totalMinutes: number;
    activeMinutes: number;
    activityPercent: number;
}

interface MemberInfo {
    id: string;
    auth_user_id?: string;
    full_name: string;
    timezone?: string;
    idle_limit?: number | null;
}

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

import { MemoryCache } from '../lib/cacheUtils';

// Multi-key cache with 3-minute TTL and LRU eviction (holds up to 20 range/filter snapshots)
const timesheetsDataCache = new MemoryCache<DailyEntry[]>(3 * 60 * 1000, 20);


export function Timesheets() {
    const { profile, managedMemberIds, managedProjectIds, displayTimezone, timezoneReady, isRep } = useAuth();
    const isViewer = profile?.role === 'Viewer' || profile?.role === 'Client';
    const organizationId = profile?.organization_id;
    const navigate = useNavigate();

    // This page builds its own header rather than using PageLayout, which is why
    // it was the only one without a favourite star. Same hook, same behaviour.
    const location = useLocation();
    const { toggleFavorite, isFavorite } = useFavorites();
    const isFav = isFavorite(location.pathname);

    const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'calendar'>('daily');
    const [entries, setEntries] = useState<DailyEntry[]>([]);
    const [members, setMembers] = useState<MemberInfo[]>([]);
    const [activeTimezone, setActiveTimezone] = useState<string>('Org Local');
    const [orgTimezone, setOrgTimezone] = useState<string>('UTC');
    // Guards both entry modals: without it a second click sent a second insert.
    // Three duplicate groups (10 rows) in the table got there this way.
    const [submittingEntry, setSubmittingEntry] = useState(false);
    // orgTimezone starts as a placeholder and is filled in by fetchOrgSettings().
    // The default activeTimezone is 'Org Local', so querying before this resolves
    // buckets every session into UTC days instead of the org's.
    const [orgSettingsLoaded, setOrgSettingsLoaded] = useState(false);
    const [projects, setProjects] = useState<any[]>([]);
    const [projectMembersMap, setProjectMembersMap] = useState<Record<string, string[]>>({}); // memberId -> projectId[]
    // The selected member lives in the URL, not in component state. Drilling
    // into someone from the All Members list is a navigation as far as the user
    // is concerned, so Back should undo it and return to the list — with it in
    // state, Back left Timesheets altogether and went wherever they came from.
    const [searchParams, setSearchParams] = useSearchParams();
    // Reps are locked to their own member id — use the URL param for admins only
    const selectedMember = isRep ? (profile?.id ?? 'all') : (searchParams.get('member') || 'all');

    const setSelectedMember = (id: string) => {
        // Reps cannot change their member filter
        if (isRep) return;
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            // 'all' is the default, so it stays out of the URL: /timesheets and
            // /timesheets?member=all would otherwise be two history entries for
            // the same view, and Back between them would look like nothing
            // happened.
            if (!id || id === 'all') next.delete('member');
            else next.set('member', id);
            return next;
        });
    };
    const [filterProjectId, setFilterProjectId] = useState<string>('all');

    const toProperCase = (str: string) => {
        if (!str) return '';
        if (str.includes('@')) return str.toLowerCase();
        return str.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    };

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    // An Owl Lens card can open this page on a given day (?date=YYYY-MM-DD).
    // The member already comes from ?member= above.
    const { date: linkedDate } = useLinkedFilters();
    const [selectedDate, setSelectedDate] = useState(() => {
        const tzDateStr = linkedDate ?? new Date().toLocaleDateString('en-CA', { timeZone: displayTimezone || 'UTC' });
        return new Date(tzDateStr + 'T12:00:00');
    });

    // The initializer above runs once at mount, while displayTimezone is still the
    // provisional 'UTC', and is never recomputed — so the page can open on the
    // wrong calendar day. Re-derive it once the real timezone is known. The ref
    // limits this to initialization: afterwards the date picker and arrows own
    // selectedDate and a later timezone switch must not move the user off it.
    const didInitDateRef = useRef(false);
    const [dateInitialized, setDateInitialized] = useState(false);
    useEffect(() => {
        if (didInitDateRef.current || !timezoneReady) return;
        didInitDateRef.current = true;
        // A linked day is already the right day; only "today" depends on the time zone.
        if (!linkedDate) {
            const tzDateStr = new Date().toLocaleDateString('en-CA', { timeZone: displayTimezone || 'UTC' });
            const corrected = new Date(tzDateStr + 'T12:00:00');
            setSelectedDate(prev => (prev.getTime() === corrected.getTime() ? prev : corrected));
        }
        setDateInitialized(true);
    }, [timezoneReady, displayTimezone, linkedDate]);

    // Monotonic id for timesheet fetches — only the newest may write entries or
    // the cache, so a slow earlier response cannot overwrite newer data.
    const fetchSeqRef = useRef(0);
    // The date navigators (arrows and date): the calendar opens lined up with them.
    const dayNavRef = useRef<HTMLDivElement>(null);
    const filterDayNavRef = useRef<HTMLDivElement>(null);
    const [showFilters, setShowFilters] = useState(false);
    const [showAddTime, setShowAddTime] = useState(false);

    // Add Time Form State
    const [addTimeData, setAddTimeData] = useState({
        projectId: '',
        userId: '',
        date: new Date().toISOString().split('T')[0],
        startTime: '09:00',
        endTime: '17:00'
    });

    const [showEditTimeModal, setShowEditTimeModal] = useState(false);
    const [editingSession, setEditingSession] = useState<Session | null>(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    /** Shown inside whichever dialog is open; cleared whenever one opens. */
    const [entryError, setEntryError] = useState<string | null>(null);
    const [deletingSession, setDeletingSession] = useState<Session | null>(null);

    const range = useMemo(() => {
        const start = new Date(selectedDate);
        const end = new Date(selectedDate);
        if (viewMode === 'daily') {
            start.setHours(0, 0, 0, 0);
            end.setHours(23, 59, 59, 999);
        } else {
            const day = start.getDay();
            const diff = start.getDate() - day + (day === 0 ? -6 : 1);
            start.setDate(diff);
            start.setHours(0, 0, 0, 0);
            end.setDate(start.getDate() + 6);
            end.setHours(23, 59, 59, 999);
        }
        return { start, end };
    }, [selectedDate, viewMode]);

    // Drill from the All Members list into one member's own timesheet. This used
    // to navigate to Reports, which answered a different question than the row
    // the user clicked.
    const openMemberTimesheet = (userId: string) => {
        // A row's user_id may be the auth_user_id rather than the member id, so
        // match on either before handing it to the filter.
        const member = members.find(m => m.id === userId || m.auth_user_id === userId);
        setSelectedMember(member?.id || userId);
    };

    useEffect(() => {
        if (organizationId) {
            fetchMembers();
            fetchOrgSettings();
            fetchProjects();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [organizationId]);


    useEffect(() => {
        // Wait until members have been fetched before running the query.
        // This prevents selectedMember filtering from firing with an empty members
        // array (which would cause members.find() to return undefined and send
        // an unfiltered query, returning everyone's data instead of the selected member).
        if (!organizationId) return;
        // Wait for the org timezone and the corrected date before querying.
        // Without this the first query ran with the 'UTC' placeholder, and since
        // orgTimezone was not a dependency the effect never re-ran once the real
        // zone arrived — so UTC-bucketed rows persisted for the whole visit.
        if (!orgSettingsLoaded || !dateInitialized) return;
        if (selectedMember !== 'all' && members.length === 0) return;
        fetchTimesheets();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [range, selectedMember, filterProjectId, activeTimezone, orgTimezone, orgSettingsLoaded, dateInitialized, members, projects, organizationId]);

    async function fetchOrgSettings() {
        if (!organizationId) return;
        const { data } = await supabase.from('organizations').select('settings').eq('id', organizationId).single();
        if (data?.settings?.orgTimezone) setOrgTimezone(data.settings.orgTimezone);
        // Mark resolved either way — if the org has no orgTimezone configured, the
        // 'UTC' placeholder is the final answer and the query must not stay blocked.
        setOrgSettingsLoaded(true);
    }

    async function fetchMembers() {
        let query = supabase.from('members')
            .select('id, auth_user_id, full_name, timezone, idle_limit')
            .eq('organization_id', organizationId)
            .neq('status', 'Deleted')
            .order('full_name');

        const isScoped = profile?.role === 'Manager' || profile?.role === 'Client' || isRep;
        if (isScoped && managedMemberIds) {
            const memberIdsFilter = managedMemberIds.length > 0 ? managedMemberIds : ['00000000-0000-0000-0000-000000000000'];
            query = query.in('id', memberIdsFilter);
        }

        const { data } = await query;
        setMembers(data as MemberInfo[] || []);
    }

    async function fetchProjects() {
        let query = supabase.from('projects')
            .select('id, name, project_members(member_id)')
            .eq('organization_id', organizationId)
            .eq('status', 'Active')
            .order('name');

        const isScoped = profile?.role === 'Manager' || profile?.role === 'Client' || isRep;
        if (isScoped && managedProjectIds) {
            const projectIdsFilter = managedProjectIds.length > 0 ? managedProjectIds : ['00000000-0000-0000-0000-000000000000'];
            query = query.in('id', projectIdsFilter);
        }

        const { data } = await query;
        const projectList = data || [];
        setProjects(projectList);

        // Build memberId -> projectId[] map for filtering
        const map: Record<string, string[]> = {};
        projectList.forEach((p: any) => {
            (p.project_members || []).forEach((pm: any) => {
                if (!map[pm.member_id]) map[pm.member_id] = [];
                map[pm.member_id].push(p.id);
            });
        });
        setProjectMembersMap(map);
    }

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await Promise.all([
                fetchMembers(),
                fetchProjects(),
                fetchTimesheets(true)
            ]);
        } finally {
            setRefreshing(false);
        }
    };

    async function fetchTimesheets(forceRefresh = false) {
        // orgTimezone is part of the key: with activeTimezone 'Org Local' the same
        // filters produce different day buckets under a different zone, so without
        // it a UTC-bucketed result could be served back after the zone resolved.
        const cacheKey = `${range.start.toISOString()}_${range.end.toISOString()}_${selectedMember}_${filterProjectId}_${activeTimezone}_${orgTimezone}_${viewMode}`;
        const mySeq = ++fetchSeqRef.current;

        if (forceRefresh) {
            timesheetsDataCache.clear();
        } else {
            const cached = timesheetsDataCache.get(cacheKey);
            if (cached) {
                setEntries(cached);
                setLoading(false);
                return;
            }
        }


        setLoading(true);
        try {
            // Auto-terminate any ghost sessions in database based on Termination Grace Period
            if (organizationId) {
                await supabase.rpc('rpc_auto_terminate_inactive_sessions', { p_org_id: organizationId });
            }

            const fetchStart = new Date(range.start.getTime() - 24 * 60 * 60 * 1000);
            const fetchEnd = new Date(range.end.getTime() + 24 * 60 * 60 * 1000);

            let query = supabase.from('sessions')
                .select('id, user_id, project_id, started_at, ended_at, manual')
                .eq('organization_id', organizationId)
                .lt('started_at', fetchEnd.toISOString())
                .or(`ended_at.is.null,ended_at.gt.${fetchStart.toISOString()}`)
                .order('started_at', { ascending: false });

            if (selectedMember !== 'all' && selectedMember !== '') {
                const member = members.find(m => m.id === selectedMember);
                const userIds = Array.from(new Set([member?.id, member?.auth_user_id].filter(Boolean) as string[]));
                if (userIds.length > 0) {
                    query = query.in('user_id', userIds);
                } else {
                    query = query.in('user_id', ['none']);
                }
            } else if (profile?.role === 'Manager' || profile?.role === 'Client') {
                const userIds = Array.from(new Set(members.flatMap(m => [m.id, m.auth_user_id].filter(Boolean) as string[])));
                if (userIds.length > 0) {
                    query = query.in('user_id', userIds);
                } else {
                    query = query.in('user_id', ['none']);
                }
            }

            if (filterProjectId !== 'all' && filterProjectId !== '') {
                query = query.eq('project_id', filterProjectId);
            } else if ((profile?.role === 'Manager' || profile?.role === 'Client') && managedProjectIds) {
                if (managedProjectIds.length > 0) {
                    query = query.in('project_id', managedProjectIds);
                } else {
                    query = query.in('project_id', ['00000000-0000-0000-0000-000000000000']);
                }
            }

            const { data: rawSessions, error: sessionErr } = await query;
            if (sessionErr) throw sessionErr;

            const projectMap = new Map(projects.map(p => [p.id, p.name]));
            const memberMap = new Map();
            members.forEach(m => {
                memberMap.set(m.id, m);
                if (m.auth_user_id) memberMap.set(m.auth_user_id, m);
            });

            console.log(`[Timesheets] Loaded ${(rawSessions || []).length} session(s)`);
            const sessions = (rawSessions || []).map((s: any) => ({
                ...s,
                project_name: projectMap.get(s.project_id) || 'No Project'
            })) as Session[];

            const sessionIds = sessions.map((s: Session) => s.id);
            let sessionStats: any[] = [];

            if (sessionIds.length > 0) {
                try {
                    const { data: statsData, error: statsErr } = await supabase.rpc('get_sessions_activity_stats', {
                        p_session_ids: sessionIds
                    });
                    if (statsErr) throw statsErr;
                    sessionStats = statsData || [];
                } catch (actErr) {
                    console.error('Activity stats fetch failed:', actErr);
                }
            }

            const dailyMap: Record<string, DailyEntry> = {};
            const numDays = viewMode === 'daily' ? 1 : 7;
            for (let i = 0; i < numDays; i++) {
                const d = new Date(range.start);
                d.setDate(range.start.getDate() + i);
                const year = d.getFullYear();
                const month = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                const key = `${year}-${month}-${day}`;
                dailyMap[key] = { date: key, sessions: [], totalMinutes: 0, activeMinutes: 0, activityPercent: 0 };
            }

            sessions.forEach((s: Session) => {
                const member = memberMap.get(s.user_id);
                let tz;
                if (activeTimezone === 'User Local') tz = member?.timezone || undefined;
                else if (activeTimezone === 'Admin Local') tz = undefined;
                else if (activeTimezone === 'Org Local') tz = orgTimezone;
                else tz = activeTimezone;

                const parseDbTimestamp = (ts: string | null | undefined) => {
                    if (!ts) return null;
                    const normalized = (ts.endsWith('Z') || ts.includes('+') || /-\d{2}:\d{2}$/.test(ts)) ? ts : ts + 'Z';
                    return new Date(normalized).getTime();
                };

                const stats = sessionStats.find((st: any) => st.session_id === s.id);
                const durationMins = stats && stats.duration_mins !== undefined ? Number(stats.duration_mins) : (stats ? parseInt(stats.sample_count || '0') : 0);
                const sampleCount = durationMins;
                const offlineMins = stats ? parseInt(stats.offline_count || '0') : 0;

                const startedAtMs = parseDbTimestamp(s.started_at) || new Date(s.started_at).getTime();
                const lastSampleTime = stats && stats.last_sample_at ? (parseDbTimestamp(stats.last_sample_at) || startedAtMs) : startedAtMs;
                const score = stats && stats.activity_percent !== undefined
                    ? Math.round(Number(stats.activity_percent))
                    : (stats && stats.sample_count ? Math.round(parseInt(stats.activity_sum) / parseInt(stats.sample_count)) : 0);
                const isManual = s.manual === true;

                const nowMs = new Date().getTime();
                // A session is considered active if not manual and has seen heartbeat within 15 mins (even if ended_at was prematurely stamped on server)
                const isRecentlyActive = sampleCount === 0
                    ? (nowMs - startedAtMs < 15 * 60000)
                    : (nowMs - lastSampleTime < 15 * 60000);
                const dbEndMs = parseDbTimestamp(s.ended_at);
                const hasLateSamples = Boolean(dbEndMs && lastSampleTime && lastSampleTime > dbEndMs + 60000);
                const isTrulyActive = !isManual && (!s.ended_at || hasLateSamples) && isRecentlyActive;

                let effectiveEndMs = nowMs;
                if (isTrulyActive) {
                    effectiveEndMs = nowMs;
                } else if (s.ended_at) {
                    const candidateEnd = lastSampleTime && dbEndMs ? Math.max(dbEndMs, lastSampleTime) : (dbEndMs || new Date(s.ended_at).getTime());
                    // Defensive cap: last sample can never extend ended_at by more than 30 minutes
                    effectiveEndMs = dbEndMs ? Math.min(candidateEnd, dbEndMs + 30 * 60000) : candidateEnd;
                } else if (sampleCount > 0) {
                    effectiveEndMs = Math.max(lastSampleTime, startedAtMs);
                } else {
                    effectiveEndMs = Math.min(nowMs, startedAtMs + (10 * 60000));
                }

                // Resolve exact timezone string
                const resolvedTz = tz || orgTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

                Object.keys(dailyMap).forEach(key => {
                    const dayStartUtc = zonedWallClockToUtc(key, '00:00', resolvedTz);
                    const dayStartUtcMs = dayStartUtc.getTime();
                    const dayEndUtcMs = dayStartUtcMs + 24 * 60 * 60 * 1000;

                    const overlapStartMs = Math.max(startedAtMs, dayStartUtcMs);
                    const overlapEndMs = Math.min(effectiveEndMs, dayEndUtcMs);

                    // Check if the session overlaps with this calendar day
                    if (overlapEndMs > overlapStartMs || (isTrulyActive && overlapEndMs >= overlapStartMs && overlapEndMs === dayEndUtcMs)) {

                        // Calculate absolute UTC timestamps for the segment
                        const segmentAbsoluteStartMs = overlapStartMs;
                        const segmentAbsoluteEndMs = overlapEndMs;

                        // The WINDOW this segment spans — used only for the times shown
                        // on the row, never for the hours credited.
                        let segmentSpanMins = (segmentAbsoluteEndMs - segmentAbsoluteStartMs) / 60000;
                        if (segmentSpanMins < 0) segmentSpanMins = 0;

                        const totalSpanMins = Math.max(1, (effectiveEndMs - startedAtMs) / 60000);
                        // If the session is wholly contained in this day, ratio is exactly 1.0 (no rounding drift)
                        const durationRatio = (startedAtMs >= dayStartUtcMs && effectiveEndMs <= dayEndUtcMs)
                            ? 1.0
                            : Math.min(1.0, segmentSpanMins / totalSpanMins);
                        const segmentOfflineMins = Math.round(offlineMins * durationRatio);

                        // The TIME CREDITED is duration_mins from block_records/samples.
                        // For an actively running session, include in-progress minutes since the last block so Timesheets
                        // matches the desktop app in real time.
                        const liveCreditedMins = isTrulyActive
                            ? Math.max(sampleCount, Math.round(segmentSpanMins))
                            : sampleCount;
                        const segmentDurationMins = isManual
                            ? segmentSpanMins
                            : liveCreditedMins * durationRatio;


                        dailyMap[key].sessions.push({
                            ...s,
                            original_started_at: s.started_at,
                            original_ended_at: s.ended_at,
                            started_at: new Date(segmentAbsoluteStartMs).toISOString(),
                            ended_at: isTrulyActive && overlapEndMs === dayEndUtcMs ? null : new Date(segmentAbsoluteEndMs).toISOString(),
                            activity_percent: (isManual || !stats || durationMins === 0) ? 0 : score,
                            idle_percent: (isManual || !stats || durationMins === 0) ? 0 : Math.max(0, 100 - score),
                            manual_percent: isManual ? 100 : 0,
                            duration_mins: segmentDurationMins,
                            offline_mins: segmentOfflineMins,
                            user_name: member?.full_name || 'System User',
                            display_timezone: tz,
                            is_active: isTrulyActive && (overlapEndMs === dayEndUtcMs),
                            effective_end: isTrulyActive ? undefined : new Date(segmentAbsoluteEndMs).toISOString()
                        });
                    }
                });
            });

            const result = Object.values(dailyMap).map(d => {
                const totalMins = d.sessions.reduce((acc, s) => acc + (s.duration_mins || 0), 0);
                const avgActivity = d.sessions.length > 0
                    ? d.sessions.reduce((acc, s) => acc + (s.activity_percent || 0), 0) / d.sessions.length
                    : 0;
                return {
                    ...d,
                    totalMinutes: Math.round(totalMins),
                    activityPercent: Math.round(avgActivity)
                };
            });

            // A newer fetch superseded this one — discard rather than overwrite.
            if (mySeq !== fetchSeqRef.current) return;

            setEntries(result);
            timesheetsDataCache.set(cacheKey, result);

        } catch (error) {
            console.error('Error fetching timesheets:', error);
            if (mySeq === fetchSeqRef.current) setEntries([]);
        } finally {
            // Only the newest request may clear the spinner.
            if (mySeq === fetchSeqRef.current) setLoading(false);
        }
    }

    async function handleManualAddTime() {
        if (isViewer) return;
        if (!addTimeData.projectId || !addTimeData.userId) {
            setEntryError('Please select both a project and a member.');
            return;
        }
        // orgTimezone is a 'UTC' placeholder until fetchOrgSettings lands, and
        // writing against the placeholder would put the entry hours out.
        if (!orgSettingsLoaded) {
            setEntryError('Still loading organization settings — try again in a moment.');
            return;
        }
        // Entered in the ORG timezone, which is what the rows are keyed to and
        // what the desktop app buckets "today" by. `new Date(bare string)` used
        // to parse in the admin's own browser timezone, so an admin in UTC+5
        // adding 11:00 for an org on LA time wrote 11:00 PM the previous LA day.
        const interval = manualEntryInterval(addTimeData.date, addTimeData.startTime, addTimeData.endTime, orgTimezone);
        if ('error' in interval) {
            setEntryError(interval.error);
            return;
        }
        const { startedAt, endedAt } = interval;

        setSubmittingEntry(true);
        try {
            const { error } = await supabase.from('sessions').insert({
                project_id: addTimeData.projectId,
                user_id: addTimeData.userId,
                organization_id: organizationId,
                started_at: startedAt.toISOString(),
                ended_at: endedAt.toISOString(),
                manual: true
            } as any);
            if (error) throw error;
            setShowAddTime(false);
            fetchTimesheets(true);
        } catch (err) {
            console.error('Failed to add manual time:', err);
            setEntryError('Error adding manual time entry.');
        } finally {
            setSubmittingEntry(false);
        }
    }

    async function handleEditSubmit() {
        if (isViewer || !editingSession || !addTimeData.projectId || !addTimeData.userId) return;

        // orgTimezone is a 'UTC' placeholder until fetchOrgSettings lands, and
        // writing against the placeholder would put the entry hours out.
        if (!orgSettingsLoaded) {
            setEntryError('Still loading organization settings — try again in a moment.');
            return;
        }
        const interval = manualEntryInterval(addTimeData.date, addTimeData.startTime, addTimeData.endTime, orgTimezone);
        if ('error' in interval) {
            setEntryError(interval.error);
            return;
        }
        const { startedAt, endedAt } = interval;

        setSubmittingEntry(true);
        try {
            const { error } = await supabase.from('sessions').update({
                project_id: addTimeData.projectId,
                user_id: addTimeData.userId,
                started_at: startedAt.toISOString(),
                ended_at: endedAt.toISOString()
            }).eq('id', editingSession.id);
            if (error) throw error;
            setShowEditTimeModal(false);
            setEditingSession(null);
            fetchTimesheets(true);
        } catch (err) {
            console.error('Failed to edit manual time:', err);
            setEntryError('Error editing time entry.');
        } finally {
            setSubmittingEntry(false);
        }
    }

    async function handleDeleteSubmit() {
        if (isViewer || !deletingSession) return;
        try {
            const { error } = await supabase.from('sessions').delete().eq('id', deletingSession.id);
            if (error) throw error;
            setShowDeleteConfirm(false);
            setDeletingSession(null);
            fetchTimesheets(true);
        } catch (err) {
            console.error('Failed to delete time:', err);
            setEntryError('Error deleting time entry.');
        }
    }

    const openEditModal = (session: any) => {
        if (isViewer) return;
        const start = new Date(session.original_started_at || session.started_at);
        const end = (session.original_ended_at || session.ended_at) ? new Date(session.original_ended_at || session.ended_at) : new Date(session.effective_end || new Date());

        // Read back in the same timezone it was written in. getHours() is the
        // browser's, so the form used to show 11:00 AM for a row displaying
        // 12:00 am, and saving that round trip shifted the entry again.
        const startLocal = utcToZonedWallClock(start, orgTimezone);
        const endLocal = utcToZonedWallClock(end, orgTimezone);

        const matchedMember = members.find(m => m.id === session.user_id || m.auth_user_id === session.user_id);
        const resolvedUserId = matchedMember ? matchedMember.id : (session.user_id || '');

        setAddTimeData({
            projectId: session.project_id || '',
            userId: resolvedUserId,
            date: startLocal.date,
            startTime: startLocal.time,
            endTime: endLocal.time
        });
        setEditingSession(session);
        setEntryError(null);
        setShowEditTimeModal(true);
    };

    const openDeleteModal = (session: Session) => {
        if (isViewer) return;
        setDeletingSession(session);
        setEntryError(null);
        setShowDeleteConfirm(true);
    };

    const navigateDate = (direction: number) => {
        const next = new Date(selectedDate);
        if (viewMode === 'daily') next.setDate(next.getDate() + direction);
        else next.setDate(next.getDate() + direction * 7);
        setSelectedDate(next);
    };

    const timezoneOptions = useMemo(() => [
        { id: 'Admin Local', name: 'Admin Local (Browser)' },
        { id: 'Org Local', name: 'Organization Timezone' },
        { id: 'User Local', name: 'User Local (Auto)' },
        { id: 'UTC', name: 'UTC (Universal)' },
        ...Array.from(
            new Set(
                members
                    .map(m => m.timezone)
                    .filter(tz => tz && tz !== 'UTC')
            )
        )
            .sort()
            .map(tz => ({
                id: tz as string,
                name: tz as string
            }))
    ], [members]);

    const projectOptions = useMemo(() => [
        { id: 'all', name: 'All Projects' },
        ...projects.map(p => ({ id: p.id, name: p.name }))
    ], [projects]);

    const memberOptions = useMemo(() => [
        { id: 'all', name: 'All Members' },
        ...members.map((m: MemberInfo) => ({
            id: m.id,
            name: m.full_name
        }))
    ], [members]);

    const hasActiveFilters = filterProjectId !== 'all' || (!isRep && selectedMember !== 'all') || activeTimezone !== 'Org Local';
    const activeFiltersCount = (filterProjectId !== 'all' ? 1 : 0) + (!isRep && selectedMember !== 'all' ? 1 : 0) + (activeTimezone !== 'Org Local' ? 1 : 0);

    return (
        <div className="w-full p-4 md:px-6 md:py-6 space-y-6 md:space-y-8 animate-in fade-in duration-300">
            {/* Header & Controls */}
            <div className="flex flex-col min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between gap-6 min-w-0">
                {/* Left side: Heading & View switcher */}
                <div className="flex flex-col justify-between gap-4 min-w-0">
                    <div className="space-y-1">
                        <div className="flex items-center gap-4">
                            <h1 className="text-2xl md:text-3xl font-bold heading-gradient tracking-tight font-heading">Timesheets</h1>
                            <button
                                onClick={() => toggleFavorite('Timesheets', location.pathname)}
                                className={clsx(
                                    "p-2 rounded-xl transition-all",
                                    isFav ? "text-[var(--accent)] bg-[var(--accent)]/10" : "text-text-muted hover:text-[var(--accent)] hover:bg-surface-hover"
                                )}
                                title={isFav ? "Remove from Favorites" : "Add to Favorites"}
                            >
                                <Star className={clsx("w-5 h-5 transition-colors", isFav && "fill-[var(--accent)]")} strokeWidth={isFav ? 2 : 2.5} />
                            </button>
                        </div>
                        <p className="text-[14px] font-bold text-text-muted tracking-tight">
                            {isRep ? "Verify and review your personal tracked time and sessions" : "Verify and refine team temporal records"}
                        </p>
                    </div>

                    {/* View switcher tabs */}
                    <div className="flex bg-surface p-1 rounded-xl border border-border h-12 w-full sm:w-auto self-start min-w-0 shadow-shell-sm">
                        {(['daily', 'weekly', 'calendar'] as const).map(mode => (
                            <button
                                key={mode}
                                onClick={() => setViewMode(mode)}
                                className={clsx(
                                    "flex-1 px-4 min-[900px]:px-8 rounded-xl text-[11px] min-[900px]:text-[12px] font-bold transition-all h-full whitespace-nowrap",
                                    viewMode === mode
                                        ? "bg-[#F2CB00] text-[#001B4D] shadow-shell-sm"
                                        : "text-text-muted opacity-70 hover:opacity-100 hover:text-text-main"
                                )}
                            >
                                {mode.charAt(0).toUpperCase() + mode.slice(1)}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Right side: Action buttons & Date navigation */}
                <div className="flex flex-col gap-3 min-w-0 w-full min-[900px]:w-auto items-stretch shrink-0">
                    {/* Top row: Filter & Add time & Refresh */}
                    <div className="flex items-center gap-2.5 w-full">
                        {/* Filter button */}
                        <button
                            onClick={() => setShowFilters(true)}
                            className={clsx(
                                "flex items-center justify-center gap-2 h-10 rounded-xl text-[13px] font-bold shadow-shell-sm transition-all whitespace-nowrap border",
                                "flex-1 min-w-0 px-3",
                                hasActiveFilters
                                    ? "bg-primary/10 border-primary text-primary"
                                    : "bg-surface border-border text-text-muted hover:bg-surface-hover hover:text-text-main"
                            )}
                            title={hasActiveFilters ? `Filter timesheets (${activeFiltersCount} active)` : "Filter timesheets"}
                        >
                            <Filter className="w-4 h-4 shrink-0" />
                            <span>Filter</span>
                            {hasActiveFilters && (
                                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                            )}
                        </button>

                        {/* Add time, for non-reps and non-viewers */}
                        {!isRep && !isViewer && (
                            <button
                                onClick={() => {
                                    const activeMember = (selectedMember && selectedMember !== 'all')
                                        ? members.find(m => m.id === selectedMember || m.auth_user_id === selectedMember)
                                        : (isRep ? members.find(m => m.id === profile?.id || m.auth_user_id === profile?.id) : null);
                                    const prefilledUserId = activeMember ? activeMember.id : '';

                                    const memberProjects = prefilledUserId ? (projectMembersMap[prefilledUserId] || []) : [];
                                    let prefilledProjectId = '';
                                    if (filterProjectId && filterProjectId !== 'all' && memberProjects.includes(filterProjectId)) {
                                        prefilledProjectId = filterProjectId;
                                    } else if (memberProjects.length === 1) {
                                        prefilledProjectId = memberProjects[0];
                                    }

                                    const currentDateStr = getGroupingDateInTz(selectedDate, undefined) || new Date().toISOString().split('T')[0];

                                    setAddTimeData({
                                        projectId: prefilledProjectId,
                                        userId: prefilledUserId,
                                        date: currentDateStr,
                                        startTime: '09:00',
                                        endTime: '17:00'
                                    });
                                    setEntryError(null);
                                    setShowAddTime(true);
                                }}
                                className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 h-10 bg-primary text-white rounded-xl text-[13px] font-bold shadow-shell-sm hover:bg-primary/90 transition-all whitespace-nowrap"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span>Add time</span>
                            </button>
                        )}

                        {/* Refresh button */}
                        <RefreshButton
                            onClick={handleRefresh}
                            refreshing={refreshing}
                            label="Refresh timesheets"
                            className="!cursor-pointer hover:text-text-main hover:bg-surface-hover shadow-shell-sm"
                        />
                    </div>

                    {/* Bottom row: Date navigation */}
                    <div className="flex items-center w-full">
                        <div
                            ref={dayNavRef}
                            className="flex items-center h-10 bg-surface border border-border rounded-xl shadow-xs overflow-hidden w-full min-w-[288px]"
                        >
                            <button
                                type="button"
                                onClick={() => navigateDate(-1)}
                                className="h-full px-2.5 hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors border-r border-border shrink-0"
                                title="Previous period"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2} />
                            </button>

                            <DatePicker
                                value={getGroupingDateInTz(selectedDate, undefined)}
                                onChange={(val) => {
                                    if (val) {
                                        setSelectedDate(new Date(val + 'T12:00:00'));
                                    }
                                }}
                                anchorRef={dayNavRef}
                                className="h-full min-w-[150px] md:min-w-[170px] flex-1"
                                triggerClassName="h-full px-3 py-0 border-0 bg-transparent hover:bg-surface-hover shadow-none rounded-none w-full"
                            />

                            <button
                                type="button"
                                onClick={() => navigateDate(1)}
                                className="h-full px-2.5 hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors border-l border-border shrink-0"
                                title="Next period"
                            >
                                <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Active Filters */}
            {hasActiveFilters && (
                <div className="w-full flex flex-wrap items-center gap-2 animate-in fade-in duration-200">
                    <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider mr-1">Active Filters:</span>
                    {filterProjectId !== 'all' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-surface border border-border text-text-main shadow-shell-sm">
                            <FolderOpen className="w-3.5 h-3.5 text-text-muted" />
                            <span>Project: {projects.find(p => p.id === filterProjectId)?.name || filterProjectId}</span>
                            <button
                                type="button"
                                onClick={() => setFilterProjectId('all')}
                                className="p-0.5 hover:bg-surface-hover rounded text-text-muted hover:text-text-main transition-colors ml-0.5"
                                title="Remove project filter"
                            >
                                <X className="w-3 h-3" />
                            </button>
                        </span>
                    )}
                    {!isRep && selectedMember !== 'all' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-surface border border-border text-text-main shadow-shell-sm">
                            <Users className="w-3.5 h-3.5 text-text-muted" />
                            <span>Member: {members.find(m => m.id === selectedMember)?.full_name || selectedMember}</span>
                            <button
                                type="button"
                                onClick={() => setSelectedMember('all')}
                                className="p-0.5 hover:bg-surface-hover rounded text-text-muted hover:text-text-main transition-colors ml-0.5"
                                title="Remove member filter"
                            >
                                <X className="w-3 h-3" />
                            </button>
                        </span>
                    )}
                    {activeTimezone !== 'Org Local' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-surface border border-border text-text-main shadow-shell-sm">
                            <Clock className="w-3.5 h-3.5 text-text-muted" />
                            <span>Timezone: {activeTimezone}</span>
                            <button
                                type="button"
                                onClick={() => setActiveTimezone('Org Local')}
                                className="p-0.5 hover:bg-surface-hover rounded text-text-muted hover:text-text-main transition-colors ml-0.5"
                                title="Reset timezone"
                            >
                                <X className="w-3 h-3" />
                            </button>
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            setFilterProjectId('all');
                            if (!isRep) setSelectedMember('all');
                            setActiveTimezone('Org Local');
                        }}
                        className="text-[11px] font-bold text-primary hover:underline ml-2 transition-colors cursor-pointer"
                    >
                        Clear all
                    </button>
                </div>
            )}

            {/* Content View */}
            {loading ? (
                <div className="flex items-center justify-center min-h-[420px]">
                    <LoadingState />
                </div>
            ) : (
                <div className="w-full min-w-0 animate-in fade-in slide-in-from-bottom-1 duration-400">
                    {viewMode === 'daily' && (
                        <DailyView
                            entries={entries}
                            selectedMember={selectedMember}
                            toProperCase={toProperCase}
                            onEditSession={openEditModal}
                            onDeleteSession={openDeleteModal}
                            onRowClick={openMemberTimesheet}
                            isViewer={isViewer}
                        />
                    )}

                    {viewMode === 'weekly' && (
                        <WeeklyView
                            entries={entries}
                            onDayClick={(d: string) => navigate(`/dashboard/reports?start=${d}&end=${d}`)}
                        />
                    )}

                    {viewMode === 'calendar' && (
                        <CalendarView
                            entries={entries}
                            onDayClick={(d: string) => navigate(`/dashboard/reports?start=${d}&end=${d}`)}
                        />
                    )}
                </div>
            )}


            <Modal
                isOpen={showFilters}
                onClose={() => setShowFilters(false)}
                title="Filters"
                height="h-auto"
                maxWidth="max-w-lg"
                allowOverflow={true}
                footer={
                    <div className="flex items-center justify-between w-full gap-3">
                        <button
                            type="button"
                            onClick={() => {
                                setFilterProjectId('all');
                                if (!isRep) setSelectedMember('all');
                                setActiveTimezone('Org Local');
                            }}
                            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset Filters</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowFilters(false)}
                            className="px-5 py-2 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-all shadow-shell-sm"
                        >
                            Done
                        </button>
                    </div>
                }
            >
                <div className="space-y-7 py-4">
                    {/* Project Scope */}
                    <div className="space-y-1.5">
                        <label className="text-[12px] font-bold text-text-muted">Project Scope</label>
                        <div className="h-11">
                            <FilterSelect
                                icon={<FolderOpen className="w-3.5 h-3.5" />}
                                value={filterProjectId}
                                onChange={setFilterProjectId}
                                options={projectOptions}
                                dropdownDirection="down"
                            />
                        </div>
                    </div>

                    {/* Member Scope (for managers/admins) */}
                    {!isRep && (
                        <div className="space-y-1.5">
                            <label className="text-[12px] font-bold text-text-muted">Member Scope</label>
                            <div className="h-11">
                                <FilterSelect
                                    icon={<Users className="w-3.5 h-3.5" />}
                                    value={selectedMember}
                                    onChange={setSelectedMember}
                                    options={memberOptions}
                                    dropdownDirection="auto"
                                />
                            </div>
                        </div>
                    )}

                    {/* Time / Range Selector */}
                    <div className="space-y-1.5">
                        <label className="text-[12px] font-bold text-text-muted">Calendar</label>
                        <div className="flex items-center gap-2">
                            <div
                                ref={filterDayNavRef}
                                className="flex items-center bg-surface border border-border rounded-xl shadow-xs overflow-hidden h-10 flex-1 min-w-0"
                            >
                                <button
                                    type="button"
                                    onClick={() => navigateDate(-1)}
                                    className="h-full px-2.5 hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors border-r border-border shrink-0"
                                    title="Previous period"
                                >
                                    <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2} />
                                </button>
                                <DatePicker
                                    value={getGroupingDateInTz(selectedDate, undefined)}
                                    onChange={(val) => {
                                        if (val) {
                                            setSelectedDate(new Date(val + 'T12:00:00'));
                                        }
                                    }}
                                    direction="auto"
                                    anchorRef={filterDayNavRef}
                                    className="h-full min-w-0 flex-1"
                                    triggerClassName="h-full px-3 py-0 border-0 bg-transparent hover:bg-surface-hover shadow-none rounded-none w-full"
                                />
                                <button
                                    type="button"
                                    onClick={() => navigateDate(1)}
                                    className="h-full px-2.5 hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors border-l border-border shrink-0"
                                    title="Next period"
                                >
                                    <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedDate(new Date())}
                                className="px-3.5 h-10 rounded-xl text-xs font-semibold bg-surface border border-border hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors shrink-0 shadow-xs"
                            >
                                Today
                            </button>
                        </div>
                    </div>
                    {/* Timezone Changer */}
                    <div className="space-y-1.5">
                        <label className="text-[12px] font-bold text-text-muted">Timezone Changer</label>
                        <div className="h-11">
                            <FilterSelect
                                icon={<Clock className="w-3.5 h-3.5" />}
                                value={activeTimezone}
                                onChange={setActiveTimezone}
                                options={timezoneOptions}
                                dropdownDirection="down"
                                maxHeight="max-h-[174px]"
                            />
                        </div>
                    </div>
                </div>
            </Modal>

            {/* height="h-auto" so the dialog is the size of its contents. The
                default is a flat 680px whatever it holds, and this form is a
                little taller than that, so it scrolled by a few pixels — enough
                for a scrollbar down the side of a form that visibly fits. */}
            <Modal isOpen={showAddTime} onClose={() => setShowAddTime(false)} title="Manual Time Entry" height="h-auto">
                <div className="space-y-5 py-4">
                    {!isRep && (
                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-text-muted ">Team Member</label>
                            <div className="h-11">
                                <FilterSelect
                                    icon={<Users className="w-3.5 h-3.5" />}
                                    value={addTimeData.userId}
                                    onChange={(val) => setAddTimeData({ ...addTimeData, userId: val, projectId: '' })}
                                    options={[
                                        { id: '', name: 'Select member...' },
                                        ...members.map(m => ({ id: m.id, name: m.full_name }))
                                    ]}
                                />
                            </div>
                        </div>
                    )}
                    <div className="space-y-2">
                        <label className="text-[10px] font-bold text-text-muted ">Project</label>
                        <div className="h-11">
                            <FilterSelect
                                icon={<FolderOpen className="w-3.5 h-3.5" />}
                                value={addTimeData.projectId}
                                onChange={(val) => setAddTimeData({ ...addTimeData, projectId: val })}
                                options={[
                                    { id: '', name: addTimeData.userId ? 'Select project...' : 'Select a member first...' },
                                    ...projects
                                        .filter(p => !addTimeData.userId || (projectMembersMap[addTimeData.userId] || []).includes(p.id))
                                        .map(p => ({ id: p.id, name: p.name }))
                                ]}
                            />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <label className="text-[10px] font-bold text-text-muted ">Date <span className="text-text-muted/60">({orgTimezone})</span></label>
                        <DatePicker
                            value={addTimeData.date}
                            onChange={(val) => setAddTimeData({ ...addTimeData, date: val })}
                        />
                    </div>
                    <div className="space-y-4">
                        <TimeField
                            label="Start"
                            hint={orgTimezone}
                            value={addTimeData.startTime}
                            onChange={(val) => setAddTimeData({ ...addTimeData, startTime: val })}
                        />
                        <div className="space-y-2">
                            {/* An end before the start is read as an overnight shift. Say so,
                                rather than silently moving the entry to a day they did not pick. */}
                            {addTimeData.endTime && addTimeData.startTime && addTimeData.endTime < addTimeData.startTime && (
                                <span className="text-[10px] font-bold text-accent">ends next day</span>
                            )}
                            <TimeField
                                label="End"
                                hint={orgTimezone}
                                value={addTimeData.endTime}
                                onChange={(val) => setAddTimeData({ ...addTimeData, endTime: val })}
                            />
                        </div>
                    </div>
                    <div className="flex items-center gap-3 pt-2">
                        <div className="flex-1 min-w-0 h-14">
                            <EntryError message={entryError} />
                        </div>
                        <button onClick={handleManualAddTime} disabled={submittingEntry} className="shrink-0 px-8 h-11 bg-primary text-white rounded-xl text-[11px] font-bold shadow-shell-sm hover:bg-primary/90 transition-all disabled:opacity-50">{submittingEntry ? 'Saving…' : 'Submit Entry'}</button>
                    </div>
                </div>
            </Modal>

            <Modal isOpen={showEditTimeModal} onClose={() => setShowEditTimeModal(false)} title="Edit Time Entry" allowOverflow>
                <div className="space-y-5 py-4">
                    {!isRep && (
                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-text-muted ">Team Member</label>
                            <div className="h-11">
                                <FilterSelect
                                    icon={<Users className="w-3.5 h-3.5" />}
                                    value={addTimeData.userId}
                                    onChange={(val) => setAddTimeData({ ...addTimeData, userId: val, projectId: '' })}
                                    options={[
                                        { id: '', name: 'Select member...' },
                                        ...members.map(m => ({ id: m.id, name: m.full_name }))
                                    ]}
                                />
                            </div>
                        </div>
                    )}
                    <div className="space-y-2">
                        <label className="text-[10px] font-bold text-text-muted ">Project</label>
                        <div className="h-11">
                            <FilterSelect
                                icon={<FolderOpen className="w-3.5 h-3.5" />}
                                value={addTimeData.projectId}
                                onChange={(val) => setAddTimeData({ ...addTimeData, projectId: val })}
                                options={[
                                    { id: '', name: addTimeData.userId ? 'Select project...' : 'Select a member first...' },
                                    ...projects
                                        .filter(p => !addTimeData.userId || (projectMembersMap[addTimeData.userId] || []).includes(p.id))
                                        .map(p => ({ id: p.id, name: p.name }))
                                ]}
                            />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <label className="text-[10px] font-bold text-text-muted ">Date <span className="text-text-muted/60">({orgTimezone})</span></label>
                        <DatePicker
                            value={addTimeData.date}
                            onChange={(val) => setAddTimeData({ ...addTimeData, date: val })}
                        />
                    </div>
                    <div className="space-y-4">
                        <TimeField
                            label="Start"
                            hint={orgTimezone}
                            value={addTimeData.startTime}
                            onChange={(val) => setAddTimeData({ ...addTimeData, startTime: val })}
                        />
                        <div className="space-y-2">
                            {/* An end before the start is read as an overnight shift. Say so,
                                rather than silently moving the entry to a day they did not pick. */}
                            {addTimeData.endTime && addTimeData.startTime && addTimeData.endTime < addTimeData.startTime && (
                                <span className="text-[10px] font-bold text-accent">ends next day</span>
                            )}
                            <TimeField
                                label="End"
                                hint={orgTimezone}
                                value={addTimeData.endTime}
                                onChange={(val) => setAddTimeData({ ...addTimeData, endTime: val })}
                            />
                        </div>
                    </div>
                    <div className="flex items-center gap-3 pt-2">
                        <div className="flex-1 min-w-0 h-14">
                            <EntryError message={entryError} />
                        </div>
                        <button onClick={handleEditSubmit} disabled={submittingEntry} className="shrink-0 px-8 h-11 bg-primary text-white rounded-xl text-[11px] font-bold shadow-shell-sm hover:bg-primary/90 transition-all disabled:opacity-50">{submittingEntry ? 'Saving…' : 'Save Changes'}</button>
                    </div>
                </div>
            </Modal>

            <Modal isOpen={showDeleteConfirm} onClose={() => setShowDeleteConfirm(false)} title="Delete Time Entry" subtitle="This operation is destructive and irreversible." height="h-auto" allowOverflow>
                <div className="text-center space-y-6 w-full max-w-full min-w-0">
                    <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center mx-auto border border-rose-100">
                        <Trash2 className="w-8 h-8" />
                    </div>

                    <p className="text-sm font-medium text-text-muted break-words">
                        Permanently remove this time entry? This action cannot be undone.
                    </p>

                    <EntryError message={entryError} />

                    <div className="flex flex-col sm:flex-row gap-3 pt-4 w-full">
                        <Button
                            onClick={() => setShowDeleteConfirm(false)}
                            variant="secondary"
                            className="w-full sm:flex-1"
                        >
                            Cancel
                        </Button>

                        <Button
                            onClick={handleDeleteSubmit}
                            variant="danger"
                            className="w-full sm:flex-1"
                        >
                            Confirm Deletion
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

function DailyView({ entries, selectedMember, toProperCase, onEditSession, onDeleteSession, onRowClick, isViewer }: {
    entries: DailyEntry[],
    selectedMember: string,
    toProperCase: (s: string) => string,
    onEditSession: (s: any) => void,
    onDeleteSession: (s: any) => void,
    onRowClick: (userId: string) => void,
    isViewer?: boolean
}) {
    const day = entries[0];

    // 'all' shows one summary row per member and those drill in; anything else is
    // already that member's individual sessions.
    const isAggregatedView = selectedMember === 'all';

    const displayRows = useMemo(() => {
        if (!day) return [];

        // For a specific member: sessions are already filtered by the server query.
        // Return them directly as individual session rows.
        if (selectedMember !== 'all') {
            return day.sessions;
        }

        // For "All Members" view: aggregate sessions per user so each member
        // appears as a single summarised row.
        const userMap: Record<string, any> = {};

        day.sessions.forEach(s => {
            const userId = s.user_id;

            if (!userMap[userId]) {
                userMap[userId] = {
                    ...s,
                    min_start: s.started_at,
                    max_end: s.ended_at,
                    total_duration: 0,
                    weighted_activity: 0,
                    weighted_idle: 0,
                    weighted_manual: 0,
                    offline_mins: 0,
                    is_active: false,
                    isAggregated: true
                };
            }
            const row = userMap[userId];
            const dur = s.duration_mins || 0;
            row.total_duration += dur;
            row.weighted_activity += (s.activity_percent || 0) * dur;
            row.weighted_idle += (s.idle_percent || 0) * dur;
            row.weighted_manual += (s.manual_percent || 0) * dur;
            row.offline_mins += (s.offline_mins || 0);

            if (new Date(s.started_at) < new Date(row.min_start)) row.min_start = s.started_at;

            if (s.is_active) {
                row.is_active = true;
            } else if (s.ended_at && (!row.max_end || new Date(s.ended_at) > new Date(row.max_end))) {
                row.max_end = s.ended_at;
            }

            if (row.project_id !== s.project_id) row.project_name = 'Multiple Projects';
        });

        return Object.values(userMap)
            .map(row => ({
                ...row,
                activity_percent: row.total_duration > 0 ? Math.round(row.weighted_activity / row.total_duration) : 0,
                idle_percent: row.total_duration > 0 ? Math.round(row.weighted_idle / row.total_duration) : 0,
                manual_percent: row.total_duration > 0 ? Math.round(row.weighted_manual / row.total_duration) : 0,
                duration_mins: row.total_duration
            }));
    }, [day, selectedMember]);

    // Paging, the same as the People page: 20 rows to start, 10 / 20 / 50 to choose from.
    const [requestedPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(20);
    const totalPages = Math.max(1, Math.ceil(displayRows.length / pageSize));

    // A new day or a different member starts again on page 1. Keyed on the
    // date, not the rows, so the background refresh does not jump pages.
    const pagingKey = `${day?.date ?? ''}|${selectedMember}`;
    const [pagedFor, setPagedFor] = useState(pagingKey);
    if (pagedFor !== pagingKey) {
        setPagedFor(pagingKey);
        setCurrentPage(1);
    }

    // Fewer rows after a refresh: stay on the last page that still exists.
    const currentPage = Math.min(requestedPage, totalPages);

    const pagedRows = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return displayRows.slice(start, start + pageSize);
    }, [displayRows, currentPage, pageSize]);

    const pageNumbers = useMemo(() => {
        if (totalPages <= 5) {
            return Array.from({ length: totalPages }, (_, i) => i + 1);
        }
        const pages: (number | string)[] = [1];
        if (currentPage > 3) pages.push('...');
        const start = Math.max(2, currentPage - 1);
        const end = Math.min(totalPages - 1, currentPage + 1);
        for (let i = start; i <= end; i++) pages.push(i);
        if (currentPage < totalPages - 2) pages.push('...');
        pages.push(totalPages);
        return pages;
    }, [totalPages, currentPage]);

    const scrollToPageTop = () => {
        const mainEl = document.querySelector('main');
        if (mainEl) {
            mainEl.scrollTo({ top: 0, behavior: 'smooth' });
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handlePageChange = (newPage: number) => {
        if (newPage === currentPage) return;
        setCurrentPage(newPage);
        scrollToPageTop();
    };

    const handlePageSizeChange = (newSize: number) => {
        if (newSize === pageSize) return;
        setPageSize(newSize);
        setCurrentPage(1);
        scrollToPageTop();
    };

    if (!day) return <div className="flex flex-col items-center justify-center h-64"><EmptyState title="No entries found" /></div>;

    const renderTimeDisplay = (s: any) => {
        const startTime = s.isAggregated ? s.min_start : s.started_at;
        const endTime = s.isAggregated ? s.max_end : (s.effective_end || s.ended_at);

        const start = new Date(startTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: s.display_timezone }).toLowerCase();

        if (s.is_active) {
            return (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                    <span>{start} – ...</span>
                    <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                </span>
            );
        }

        const end = endTime ?
            new Date(endTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: s.display_timezone }).toLowerCase() :
            '...';

        return `${start} – ${end}`;
    };

    const getSessionTooltip = (s: any) => {
        const startTime = s.isAggregated ? s.min_start : s.started_at;
        const endTime = s.isAggregated ? s.max_end : (s.effective_end || s.ended_at);
        const start = new Date(startTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: s.display_timezone }).toLowerCase();
        const end = s.is_active ? 'Present (Live)' : endTime ? new Date(endTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: s.display_timezone }).toLowerCase() : '...';
        const project = s.project_name ? `${s.project_name} • ` : '';
        const duration = formatDuration(s.duration_mins || 0);
        const manualTag = s.manual ? ' [Manual Entry]' : '';
        return `${project}${start} – ${end} (${duration})${manualTag}`;
    };

    return (
        <div className="space-y-6 md:space-y-8 pb-16">
            <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-4">
                    <span className="text-4xl md:text-5xl font-bold text-text-main tabular-nums tracking-tight">{formatDuration(day.totalMinutes)}</span>
                    <span className="text-[12px] md:text-[13px] font-bold text-text-muted tracking-wide uppercase opacity-60">Total tracked today</span>
                </div>
            </div>

            {/* 24-Hour Visual Time Bar */}
            <div className="my-6 md:my-8 space-y-2">
                <div className="relative h-3 bg-surface-hover dark:bg-white/[0.05] rounded-full overflow-hidden ring-1 ring-border">
                    <div className="absolute inset-0 z-0 pointer-events-none">
                        <span className="absolute w-px h-full bg-border left-1/4" />
                        <span className="absolute w-px h-full bg-border left-1/2" />
                        <span className="absolute w-px h-full bg-border left-3/4" />
                    </div>
                    {day.sessions.map((s, i) => {
                        const d = new Date(s.started_at);
                        const formattedDate = new Date(d.toLocaleString('en-US', { timeZone: s.display_timezone }));
                        const left = ((formattedDate.getHours() * 60 + formattedDate.getMinutes()) / 1440) * 100;
                        const duration = s.duration_mins || 0;
                        const width = (duration / 1440) * 100;

                        // Color-coding: manual time in warning amber, live active in emerald accent, standard in brand gold
                        const sessionGradient = s.manual
                            ? 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)'
                            : s.is_active
                            ? 'linear-gradient(90deg, #10b981 0%, #059669 100%)'
                            : 'linear-gradient(90deg, var(--chart-gold-secondary) 0%, var(--gold-vibrant) 100%)';

                        return (
                            <div
                                key={i}
                                title={getSessionTooltip(s)}
                                className={clsx(
                                    "absolute inset-y-0 rounded-full z-10 shadow-sm transition-all hover:brightness-125 cursor-pointer",
                                    s.is_active && "animate-pulse"
                                )}
                                style={{
                                    left: `${left}%`,
                                    width: `${Math.max(width, 0.6)}%`,
                                    background: sessionGradient
                                }}
                            />
                        );
                    })}
                </div>
                {/* 24-hour day axis markers aligned to ticks */}
                <div className="relative text-[10px] font-semibold text-text-muted/60 h-4 select-none">
                    <span className="absolute left-0">12 AM</span>
                    <span className="absolute left-1/4 -translate-x-1/2">6 AM</span>
                    <span className="absolute left-1/2 -translate-x-1/2">12 PM</span>
                    <span className="absolute left-3/4 -translate-x-1/2">6 PM</span>
                    <span className="absolute right-0">12 AM</span>
                </div>
            </div>

            <div className="bg-surface rounded-xl border border-border shadow-shell-sm overflow-x-auto no-scrollbar">
                <table className="w-full text-left border-collapse min-w-[800px]">
                    <thead>
                        <tr className="bg-surface-hover/30">
                            <th className={clsx(
                                "py-6 px-10 text-[11px] font-bold text-text-muted border-b border-border uppercase tracking-widest",
                                // The member list keeps the layout it always had.
                                // Only the drilled-in session list takes the
                                // narrower column and the centred Window beside it.
                                isAggregatedView ? "w-1/3" : "w-[31%]"
                            )}>Scope & Member</th>
                            <th className="py-6 px-6 text-[11px] font-bold text-text-muted border-b border-border text-center uppercase tracking-widest w-32">Active</th>
                            <th className="py-6 px-6 text-[11px] font-bold text-text-muted border-b border-border text-center uppercase tracking-widest w-32">Idle</th>
                            <th className="py-6 px-6 text-[11px] font-bold text-text-muted border-b border-border text-center uppercase tracking-widest w-32">Duration</th>
                            <th className="py-6 px-6 text-[11px] font-bold text-text-muted border-b border-border text-center uppercase tracking-widest w-40">Timezone</th>
                            <th className={clsx(
                                "py-6 text-[11px] font-bold text-text-muted border-b border-border uppercase tracking-widest",
                                // The extra right padding shortens the content
                                // box, which carries the centred text further
                                // left without moving the column itself.
                                isAggregatedView ? "pl-6 pr-16 text-right" : "pl-6 pr-24 text-center"
                            )}>Window</th>
                            <th className="py-6 px-4 border-b border-border w-12"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {pagedRows.map((s, idx) => (
                            // Only the aggregated rows drill in. Once a member is
                            // selected these are their individual sessions, and
                            // clicking one has nowhere to go.
                            <tr
                                key={(currentPage - 1) * pageSize + idx}
                                onClick={isAggregatedView ? () => onRowClick(s.user_id) : undefined}
                                className={clsx(
                                    "group hover:bg-surface-hover/50 transition-all",
                                    isAggregatedView && "cursor-pointer"
                                )}
                            >
                                <td className="py-8 px-10">
                                    <div className="flex flex-col gap-1.5">
                                        <span className="text-[16px] font-bold text-text-main tracking-tight">{s.project_name}</span>
                                        <span className="text-[14px] font-bold text-text-muted group-hover:text-primary transition-colors">
                                            {s.user_name ? toProperCase(s.user_name) : 'Unknown'}
                                        </span>
                                    </div>
                                </td>
                                <td className="py-8 px-6 text-center">
                                    <div className="flex flex-col items-center gap-2.5">
                                        <span className="text-[15px] font-bold text-text-main tabular-nums">{s.activity_percent}%</span>
                                        <div className="w-14 h-1.5 bg-main rounded-full overflow-hidden">
                                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${s.activity_percent}%` }} />
                                        </div>
                                    </div>
                                </td>
                                <td className="py-8 px-6 text-center text-[15px] font-bold text-text-muted tabular-nums">{s.idle_percent}%</td>
                                <td className="py-8 px-6 text-center tabular-nums">
                                    <div className="flex flex-col items-center justify-center">
                                        <span className="text-[18px] font-bold text-text-main">{formatDuration(s.duration_mins || 0)}</span>
                                        {s.manual === true && (
                                            <span className="text-[11px] text-[var(--chart-gold)] font-bold mt-0.5 tracking-tight">(manual)</span>
                                        )}
                                    </div>
                                </td>
                                <td className="py-8 px-6 text-center text-[13px] font-bold text-text-muted">
                                    <span className="px-2.5 py-1 rounded bg-white/5 border border-white/5 font-mono text-[12px] opacity-80">
                                        {s.display_timezone || 'UTC'}
                                    </span>
                                </td>
                                <td className={clsx("py-8", isAggregatedView ? "pl-6 pr-16 text-right" : "pl-6 pr-24 text-center")}>
                                    <div className={clsx("flex flex-col gap-1", isAggregatedView ? "items-end" : "items-center")}>
                                        <span className="text-[14px] font-bold text-text-muted tabular-nums">
                                            {renderTimeDisplay(s)}
                                        </span>
                                        {s.offline_mins > 0 && (
                                            <span className="text-[11px] text-[var(--chart-gold)] font-bold tracking-tight bg-primary/5 px-2 py-0.5 rounded-md border border-primary/10">
                                                +{s.offline_mins}m offline
                                            </span>
                                        )}
                                    </div>
                                </td>
                                <td className="py-8 px-4 text-center">
                                    {!s.isAggregated && !isViewer && (
                                        <div className="relative group/actions inline-block text-left">
                                            <button
                                                type="button"
                                                onClick={(e) => e.stopPropagation()}
                                                title="Row actions"
                                                aria-label="Row actions"
                                                className="w-9 h-9 shrink-0 rounded-lg bg-surface-hover border border-border text-text-muted hover:text-text-main hover:border-[var(--border-hover)] transition-colors inline-flex items-center justify-center"
                                            >
                                                <MoreVertical className="w-4 h-4" strokeWidth={2} />
                                            </button>
                                            <div className="absolute right-full top-0 mr-2 w-36 bg-surface border border-border rounded-lg shadow-shell-md opacity-0 invisible group-hover/actions:opacity-100 group-hover/actions:visible transition-all z-50 overflow-hidden">
                                                <button onClick={(e) => { e.stopPropagation(); onEditSession(s); }} className="w-full text-left px-4 py-2.5 text-xs font-semibold text-text-main hover:bg-surface-hover flex items-center gap-2">
                                                    <Edit2 className="w-4 h-4 text-text-muted" /> Edit Time
                                                </button>
                                                <button onClick={(e) => { e.stopPropagation(); onDeleteSession(s); }} className="w-full text-left px-4 py-2.5 text-xs font-semibold text-red-500 hover:bg-red-500/10 flex items-center gap-2 border-t border-border/50">
                                                    <Trash2 className="w-4 h-4" /> Delete Time
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {displayRows.length > 0 && (
                <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 px-2">
                    {/* Left: Summary & Segmented Page Size Control */}
                    <div className="flex flex-wrap items-center gap-4 text-[12px] text-text-muted">
                        <span>
                            Showing{' '}
                            <strong className="text-text-main font-semibold tabular-nums">
                                {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, displayRows.length)}
                            </strong>{' '}
                            of{' '}
                            <strong className="text-text-main font-semibold tabular-nums">{displayRows.length}</strong>{' '}
                            {isAggregatedView ? 'members' : 'sessions'}
                        </span>

                        {displayRows.length > 10 && (
                            <div className="flex items-center gap-2 pl-3 border-l border-border/80">
                                <span className="text-[11px] font-medium text-text-muted">Rows:</span>
                                <div className="inline-flex items-center bg-surface border border-border rounded-xl p-0.5 shadow-shell-sm">
                                    {[10, 20, 50].map(sz => (
                                        <button
                                            key={sz}
                                            type="button"
                                            onClick={() => handlePageSizeChange(sz)}
                                            className={clsx(
                                                "px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums transition-all cursor-pointer",
                                                pageSize === sz
                                                    ? "bg-primary text-white shadow-shell-sm"
                                                    : "text-text-muted hover:text-text-main hover:bg-surface-hover"
                                            )}
                                        >
                                            {sz}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right: Prev, Page Numbers, Next */}
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => handlePageChange(Math.max(1, currentPage - 1))}
                            disabled={currentPage === 1}
                            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-border bg-surface text-[12px] font-bold text-text-muted hover:bg-surface-hover hover:text-text-main hover:border-border/80 disabled:opacity-30 disabled:pointer-events-none transition-all shadow-shell-sm cursor-pointer"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Prev</span>
                        </button>

                        {totalPages > 1 && (
                            <div className="flex items-center gap-1">
                                {pageNumbers.map((pg, idx) =>
                                    pg === '...' ? (
                                        <span key={`ellipsis-${idx}`} className="w-7 text-center text-xs font-bold text-text-muted select-none">
                                            …
                                        </span>
                                    ) : (
                                        <button
                                            key={pg}
                                            type="button"
                                            onClick={() => handlePageChange(pg as number)}
                                            className={clsx(
                                                "w-9 h-9 rounded-xl text-[12px] font-bold tabular-nums transition-all flex items-center justify-center cursor-pointer shadow-shell-sm",
                                                currentPage === pg
                                                    ? "bg-primary text-white font-black shadow-md"
                                                    : "bg-surface border border-border text-text-muted hover:bg-surface-hover hover:text-text-main hover:border-border/80"
                                            )}
                                        >
                                            {pg}
                                        </button>
                                    )
                                )}
                            </div>
                        )}

                        <button
                            type="button"
                            onClick={() => handlePageChange(Math.min(totalPages, currentPage + 1))}
                            disabled={currentPage === totalPages}
                            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-border bg-surface text-[12px] font-bold text-text-muted hover:bg-surface-hover hover:text-text-main hover:border-border/80 disabled:opacity-30 disabled:pointer-events-none transition-all shadow-shell-sm cursor-pointer"
                        >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

function WeeklyView({ entries, onDayClick }: { entries: DailyEntry[], onDayClick: (d: string) => void }) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-6">
            {entries.map((day, i) => (
                <div key={i} className="bg-surface border border-border rounded-md p-6 flex flex-col items-center gap-4 hover:border-primary/30 hover:shadow-lg hover:shadow-black/20 transition-all cursor-pointer group" onClick={() => onDayClick(day.date)}>
                    <span className="text-[10px] font-bold text-text-muted ">{DAYS_SHORT[new Date(day.date + 'T12:00:00').getDay()]}</span>
                    <span className="text-2xl font-bold text-text-main group-hover:text-primary transition-colors tabular-nums">{new Date(day.date + 'T12:00:00').getDate()}</span>
                    <div className="flex flex-col items-center gap-1">
                        <span className="text-[13px] font-bold text-text-main tabular-nums">{formatDuration(day.totalMinutes)}</span>
                        {day.totalMinutes > 0 && (
                            <span className="text-[10px] font-bold text-emerald-500 bg-emerald-50 px-2 py-0.5 rounded-md">{day.activityPercent}%</span>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

function CalendarView({ entries, onDayClick }: { entries: DailyEntry[], onDayClick: (d: string) => void }) {
    return (
        <div className="w-full min-w-0">
            {/* Mobile: horizontal scroll
                Desktop: normal full-width calendar */}
            <div className="w-full overflow-x-auto custom-scrollbar ">
                <div className="bg-surface border border-border rounded-md shadow-shell-sm overflow-hidden min-w-[840px] min-[1200px]:min-w-0">


                    {/* Calendar header */}
                    <div className="grid grid-cols-7 border-b border-border">
                        {DAYS_SHORT.map((day) => (
                            <div
                                key={day}
                                className="bg-surface-hover/50 px-3 py-4 text-[10px] sm:text-[11px] font-bold text-text-muted text-center"
                            >
                                {day}
                            </div>
                        ))}
                    </div>

                    {/* Calendar days */}
                    <div className="grid grid-cols-7 gap-px bg-main">
                        {entries.map((day, i) => (
                            <div
                                key={i}
                                onClick={() => onDayClick(day.date)}
                                className="
                                    bg-surface
                                    min-h-[150px]
                                    sm:min-h-[170px]
                                    px-2
                                    py-3
                                    sm:px-4
                                    sm:py-5
                                    flex
                                    flex-col
                                    gap-3
                                    hover:bg-surface-hover
                                    transition-all
                                    group
                                    cursor-pointer
                                "
                            >
                                {/* Date */}
                                <span className="text-[12px] sm:text-[13px] font-bold text-text-muted group-hover:text-text-main transition-colors">
                                    {new Date(day.date + 'T12:00:00').getDate()}
                                </span>

                                {/* Time summary */}
                                {day.totalMinutes > 0 && (
                                    <div className="bg-primary/5 border border-primary/10 text-[var(--chart-gold)] rounded-md px-2.5 py-3 flex flex-col gap-2.5 shadow-shell-sm">

                                        <span className="text-[12px] sm:text-[13px] font-bold tabular-nums whitespace-nowrap">
                                            {formatDuration(day.totalMinutes)}
                                        </span>

                                        <div className="w-full h-1.5 bg-primary/10 rounded-full overflow-hidden">
                                            <div
                                                className="h-full"
                                                style={{
                                                    width: `${day.activityPercent}%`,
                                                    background:
                                                        'linear-gradient(90deg, var(--chart-gold-secondary) 0%, var(--gold-vibrant) 100%)'
                                                }}
                                            />
                                        </div>

                                        <span className="text-[10px] sm:text-[11px] font-bold text-text-muted whitespace-nowrap">
                                            {day.activityPercent}% active
                                        </span>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                </div>
            </div>

            {/* Small mobile hint */}
            <div className="sm:hidden text-center mt-3 text-[10px] font-semibold text-text-muted">
                Swipe left or right to view the calendar
            </div>
        </div>
    );
}
