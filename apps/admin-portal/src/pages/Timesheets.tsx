import { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useLinkedFilters } from '../lib/linkedFilters';
import {
    ChevronLeft, ChevronRight,
    Users,
    Plus, Filter,
    Clock, FolderOpen,
    Trash2,
    Star, X, RotateCcw, AlertCircle
} from 'lucide-react';
import { LoadingState, Modal, FilterSelect, DatePicker, TimeField, RefreshButton, Button } from '../components/ui';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'framer-motion';
import { getGroupingDateInTz, manualEntryInterval, utcToZonedWallClock, zonedWallClockToUtc } from '../lib/dataUtils';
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

import { type DailyEntry, type MemberInfo, type Session } from '../components/timesheets/types';
import { CalendarView, DailyView, WeeklyView } from '../components/timesheets/TimesheetViews';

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

