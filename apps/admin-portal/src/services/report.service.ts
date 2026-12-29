import { supabase } from '../lib/supabase';
import { getDayIndexInTz, getEffectiveEnd, getGroupingDateInTz } from '../lib/dataUtils';


export interface OwedRow {
    member_id: string;
    full_name: string;
    pay_rate: number;
    totalHours: number;
    amountOwed: number;
    lastTracked: string;
}

export interface DayTotal {
    member: string;
    totals: number[]; // 7 days (Mon-Sun)
    weeklyTotal: number;
}

export interface MemberFinancial {
    member_id: string;
    full_name: string;
    pay_rate: number;
    bill_rate: number;
    totalMinutes: number;
    totalCost: number;
    totalBillable: number;
    margin: number;
    sessions: number;
}

export interface ReportMemberLookup {
    id: string;
    auth_user_id?: string | null;
    email?: string;
    full_name?: string;
    pay_rate?: number | null;
    bill_rate?: number | null;
    timezone?: string | null;
    idle_limit?: number | null;
    employee_id?: string | null;
    status?: string | null;
}

export interface DailyActivityPoint {
    date: string;
    activity: number;
    minutes: number;
}

export interface AppBreakdownItem {
    name: string;
    value: number;
}

export interface ReportTableRow {
    memberId: string;
    fullName: string;
    email: string;
    employeeId: string;
    dailyMins: Record<string, number>;
    totalMins: number;
    activityScore: number | null;
    isDeleted: boolean;
}

export interface ReportTableData {
    dates: string[];
    rows: ReportTableRow[];
}

interface RawAmountOwedStat {
    user_id: string;
    productive_mins?: number | null;
    last_tracked?: string | null;
}

interface RawSessionRow {
    id: string;
    user_id: string | null;
    project_id?: string | null;
    started_at: string;
    ended_at: string | null;
    manual?: boolean | null;
}

interface RawBlockRow {
    business_date: string;
    user_id: string;
    active_seconds?: number | null;
    credited?: boolean | null;
    block_start: string;
    block_end: string;
}

interface RawDailyStat {
    date: string;
    sample_count?: number;
    activity_sum?: number;
    total_minutes?: number;
}

interface RawUserDailyStat {
    user_id: string;
    date: string;
    sample_count?: number;
    activity_sum?: number;
    total_minutes?: number;
}

interface RawAppStat {
    app_name: string;
    total_minutes: number;
}

interface RawAggregatedReport {
    daily_stats?: RawDailyStat[];
    user_daily_stats?: RawUserDailyStat[];
    app_stats?: RawAppStat[];
}

interface RawSessionStat {
    session_id: string;
    last_sample_at?: string | null;
}

interface MemberRowAccumulator {
    memberId: string;
    fullName: string;
    email: string;
    employeeId: string;
    isDeleted: boolean;
    dailyMins: Record<string, number>;
    totalMins: number;
    activitySum: number;
    activitySamples: number;
}

export const reportService = {
  async fetchAmountsOwed(start: Date): Promise<OwedRow[]> {
    const { data: members, error: memberErr } = await supabase
        .from('members')
        .select('id, full_name, pay_rate, organization_id');

    if (memberErr || !members || members.length === 0) {
        return [];
    }

    const orgId = members[0].organization_id;
    const { data: stats, error: statsErr } = await supabase.rpc('get_amounts_owed_stats', {
        p_org_id: orgId,
        p_start_iso: start.toISOString()
    });

    if (statsErr) {
        console.error("Error fetching amounts owed stats:", statsErr);
        return [];
    }

    const memberMap: Record<string, { name: string; pay_rate: number }> = {};
    members.forEach((m) => {
        memberMap[m.id] = { name: m.full_name, pay_rate: m.pay_rate ?? 0 };
    });

    const result: OwedRow[] = ((stats || []) as RawAmountOwedStat[])
        .filter((s) => memberMap[s.user_id])
        .map((s) => {
            const hours = (s.productive_mins || 0) / 60;
            const payRate = memberMap[s.user_id].pay_rate;
            return {
                member_id: s.user_id,
                full_name: memberMap[s.user_id].name,
                pay_rate: payRate,
                totalHours: Math.round(hours * 100) / 100,
                amountOwed: Math.round(hours * payRate * 100) / 100,
                lastTracked: s.last_tracked ? new Date(s.last_tracked).toLocaleDateString() : 'Never'
            };
        }).sort((a, b) => b.amountOwed - a.amountOwed);

    return result;
  },

  async fetchDailyTotals(options: {
    start: Date;
    end: Date;
    organizationId?: string;
    selectedMemberId: string;
    weekDateStrings?: string[]; // ['2026-09-14', ..., '2026-09-20'] Mon-Sun
    allowedMemberIds?: string[];
  }): Promise<{ data: DayTotal[]; members: ReportMemberLookup[] }> {
    const { start, end, organizationId, selectedMemberId, weekDateStrings, allowedMemberIds } = options;

    // Auto-terminate any ghost sessions in database based on Termination Grace Period
    if (organizationId) {
        try {
            await supabase.rpc('rpc_auto_terminate_inactive_sessions', { p_org_id: organizationId });
        } catch {
            // Non-blocking cleanup RPC
        }
    }

    let membersQuery = supabase.from('members')
        .select('id, full_name, timezone, idle_limit, auth_user_id')
        .eq('organization_id', organizationId)
        .order('full_name', { ascending: true });

    if (allowedMemberIds) {
        const filterIds = allowedMemberIds.length > 0
            ? allowedMemberIds
            : ['00000000-0000-0000-0000-000000000000'];
        membersQuery = membersQuery.in('id', filterIds);
    }

    const { data: membersData } = await membersQuery;

    const members = (membersData || []) as ReportMemberLookup[];
    const allowedUserIds = allowedMemberIds
        ? Array.from(new Set(members.flatMap((m) => [m.id, m.auth_user_id].filter(Boolean) as string[])))
        : [];

    // Paginate sessions to avoid Supabase's 1000-row PostgREST cap
    const allSessions: RawSessionRow[] = [];
    const PAGE_SIZE = 1000;
    let page = 0;
    while (true) {
        let sessQuery = supabase.from('sessions')
            .select('id, user_id, started_at, ended_at, manual')
            .eq('organization_id', organizationId)
            .lt('started_at', end.toISOString())
            .or(`ended_at.is.null,ended_at.gt.${start.toISOString()}`)
            .order('id', { ascending: true })
            .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

        if (selectedMemberId.toLowerCase() !== 'all') {
            sessQuery = sessQuery.eq('user_id', selectedMemberId);
        } else if (allowedMemberIds) {
            sessQuery = sessQuery.in('user_id', allowedUserIds.length > 0 ? allowedUserIds : ['00000000-0000-0000-0000-000000000000']);
        }

        const { data: batch } = await sessQuery;
        if (!batch || batch.length === 0) break;
        allSessions.push(...batch);
        if (batch.length < PAGE_SIZE) break;
        page++;
    }
    const sessions = allSessions;

    const memberMap: Record<string, ReportMemberLookup> = {};
    members.forEach((m) => {
        memberMap[m.id] = m;
        if (m.auth_user_id) memberMap[m.auth_user_id] = m;
    });

    const stats: Record<string, number[]> = {};
    members.forEach((m) => stats[m.id] = [0, 0, 0, 0, 0, 0, 0]);

    const dateToSlot = (timestampIso: string, memberTz: string): number => {
        if (weekDateStrings && weekDateStrings.length === 7) {
            const laDate = getGroupingDateInTz(timestampIso, memberTz);
            const idx = weekDateStrings.indexOf(laDate);
            return idx;
        }
        const dayIdxRaw = getDayIndexInTz(timestampIso, memberTz);
        return (dayIdxRaw + 6) % 7;
    };

    // 1. Process manual sessions first
    sessions.forEach((s) => {
        if (s.manual === true) {
            const uid = s.user_id;
            const member = uid ? memberMap[uid] : null;
            if (!member) return;
            const { endMs } = getEffectiveEnd(s.started_at, s.ended_at);
            const startMs = new Date(s.started_at).getTime();
            const durationHrs = (endMs - startMs) / (1000 * 60 * 60);

            const dayIdx = dateToSlot(s.started_at, member.timezone || 'UTC');
            if (dayIdx < 0) return; // session starts outside the displayed week — skip
            stats[member.id][dayIdx] += durationHrs;
        }
    });

    // 2. Query block_records (the single source of truth for all tracked time)
    let blocksQuery = supabase
        .from('block_records')
        .select('business_date, user_id, active_seconds, credited, block_start, block_end')
        .gte('block_start', start.toISOString())
        .lte('block_end', end.toISOString())
        .eq('credited', true);

    if (organizationId) {
        blocksQuery = blocksQuery.eq('organization_id', organizationId);
    }
    if (selectedMemberId.toLowerCase() !== 'all') {
        const selectedMember = members.find((m) => m.id === selectedMemberId);
        const scopedUserIds = Array.from(new Set([selectedMember?.id, selectedMember?.auth_user_id].filter(Boolean) as string[]));
        if (scopedUserIds.length > 0) {
            blocksQuery = blocksQuery.in('user_id', scopedUserIds);
        }
    }

    const { data: blocksData, error: blocksErr } = await blocksQuery;
    if (blocksErr) {
        console.error("Error fetching daily totals block records:", blocksErr);
    }
    const blocks = (blocksData || []) as RawBlockRow[];

    blocks.forEach((b) => {
        const member = memberMap[b.user_id];
        if (!member) return;
        const startMs = new Date(b.block_start).getTime();
        const endMs = new Date(b.block_end).getTime();
        const rawSecs = Math.max(0, (endMs - startMs) / 1000);
        const durSecs = Math.min(720, rawSecs);
        const durHours = durSecs / 3600;

        let slotIdx = -1;
        if (weekDateStrings && weekDateStrings.length === 7) {
            slotIdx = weekDateStrings.indexOf(b.business_date);
        }
        if (slotIdx < 0) {
            slotIdx = dateToSlot(b.block_start, member.timezone || 'UTC');
        }
        if (slotIdx >= 0 && slotIdx < 7 && stats[member.id]) {
            stats[member.id][slotIdx] += durHours;
        }
    });


    const result: DayTotal[] = Object.entries(stats).map(([uid, totals]) => ({
        member: memberMap[uid]?.full_name || 'Unknown',
        totals: totals.map(t => Math.round(t * 10) / 10),
        weeklyTotal: Math.round(totals.reduce((a, b) => a + b, 0) * 10) / 10
    })).sort((a, b) => b.weeklyTotal - a.weeklyTotal);

    return { data: result, members };
  },

  async fetchFinancials(start: string, end: string, allowedMemberIds?: string[] | null): Promise<MemberFinancial[]> {
    const [{ data: membersData, error: memberErr }, { data: sessions, error: sessionErr }] = await Promise.all([
        supabase.from('members').select('id, full_name, pay_rate, bill_rate, auth_user_id'),
        supabase.from('sessions')
            .select('id, user_id, started_at, ended_at')
            .gte('started_at', start)
            .lte('started_at', end),
    ]);

    if (memberErr) throw memberErr;
    if (sessionErr) throw sessionErr;

    const allowedSet = allowedMemberIds ? new Set(allowedMemberIds) : null;
    const memberMap: Record<string, { id: string; name: string; pay_rate: number; bill_rate: number }> = {};
    ((membersData || []) as ReportMemberLookup[]).forEach((m) => {
        if (allowedSet && !allowedSet.has(m.id) && !(m.auth_user_id && allowedSet.has(m.auth_user_id))) {
            return;
        }
        const info = {
            id: m.id,
            name: m.full_name || 'Unknown Member',
            pay_rate: Number(m.pay_rate ?? 0),
            bill_rate: Number(m.bill_rate ?? 0),
        };
        memberMap[m.id] = info;
        if (m.auth_user_id) {
            memberMap[m.auth_user_id] = info;
        }
    });

    const statsMap: Record<string, { minutes: number; sessions: number }> = {};
    ((sessions || []) as RawSessionRow[]).forEach((s) => {
        const mid = s.user_id;
        if (!mid) return;
        const info = memberMap[mid];
        if (allowedSet && !info) return;
        const canonicalId = info ? info.id : mid;
        if (!statsMap[canonicalId]) statsMap[canonicalId] = { minutes: 0, sessions: 0 };
        statsMap[canonicalId].sessions++;
        const startMs = new Date(s.started_at).getTime();
        const endMs = s.ended_at ? new Date(s.ended_at).getTime() : Date.now();
        statsMap[canonicalId].minutes += Math.max(0, Math.round((endMs - startMs) / 60000));
    });

    const result: MemberFinancial[] = Object.entries(statsMap).map(([uid, data]) => {
        const info = memberMap[uid];
        const hours = data.minutes / 60;
        const totalCost = info ? Math.round(hours * info.pay_rate * 100) / 100 : 0;
        const totalBillable = info ? Math.round(hours * info.bill_rate * 100) / 100 : 0;
        const margin = Math.round((totalBillable - totalCost) * 100) / 100;
        return {
            member_id: info ? info.id : uid,
            full_name: info ? info.name : (uid.slice(0, 8) + '…'),
            pay_rate: info ? info.pay_rate : 0,
            bill_rate: info ? info.bill_rate : 0,
            totalMinutes: data.minutes,
            totalCost,
            totalBillable,
            margin,
            sessions: data.sessions,
        };
    }).sort((a, b) => b.totalCost - a.totalCost || b.totalMinutes - a.totalMinutes);

    return result;
  },

  async fetchReports(options: {
    start: string;
    end: string;
    organizationId?: string;
    selectedTeamId: string;
    selectedMemberId: string;
    membersForLookup: ReportMemberLookup[];
    orgTimezone?: string;
    isScoped?: boolean;
    managedProjectIds?: string[] | null;
  }): Promise<{
    dailyActivityList: DailyActivityPoint[];
    appBreakdownList: AppBreakdownItem[];
    screenshotCount: number;
    totalSessions: number;
    calculatedTotalMins: number;
    calculatedAvgActivity: number;
    totalCosts: number;
    totalBilled: number;
    tableData: ReportTableData;
  }> {
    const { start, end, organizationId, selectedTeamId, selectedMemberId, membersForLookup, isScoped, managedProjectIds } = options;

    let filteredSessionUserIds: string[] = [];

    if (selectedMemberId !== 'All') {
        const selectedMember = membersForLookup.find(m => m.id === selectedMemberId);
        filteredSessionUserIds = selectedMember
            ? Array.from(new Set([selectedMember.id, selectedMember.auth_user_id].filter(Boolean) as string[]))
            : ['00000000-0000-0000-0000-000000000000'];
    } else if (selectedTeamId !== 'All') {
        const { data: tm } = await supabase.from('team_members').select('member_id').eq('team_id', selectedTeamId);
        const teamMemberIds = tm?.map(t => t.member_id) || [];

        if (teamMemberIds.length > 0) {
            const membersById = new Map(membersForLookup.map(m => [m.id, m]));
            filteredSessionUserIds = Array.from(
                new Set(
                    teamMemberIds.flatMap(memberId => {
                        const member = membersById.get(memberId);
                        return member ? Array.from(new Set([member.id, member.auth_user_id].filter(Boolean) as string[])) : [memberId];
                    })
                )
            );
        } else {
            filteredSessionUserIds = ['00000000-0000-0000-0000-000000000000'];
        }
    } else if (isScoped) {
        // Scoped user viewing All Members -> restrict to their assigned members
        const allowedIds = Array.from(
            new Set(membersForLookup.flatMap(m => [m.id, m.auth_user_id].filter(Boolean) as string[]))
        );
        filteredSessionUserIds = allowedIds.length > 0 ? allowedIds : ['00000000-0000-0000-0000-000000000000'];
    }

    const isFiltered = (selectedMemberId !== 'All' || selectedTeamId !== 'All' || !!isScoped);
    const scopedUserIds = isFiltered ? filteredSessionUserIds : [];
    if (isFiltered && scopedUserIds.length === 0) {
        return {
            dailyActivityList: [], appBreakdownList: [], screenshotCount: 0,
            totalSessions: 0, calculatedTotalMins: 0, calculatedAvgActivity: 0,
            totalCosts: 0, totalBilled: 0, tableData: { dates: [], rows: [] }
        };
    }

    // Auto-terminate any ghost sessions in database based on Termination Grace Period
    if (organizationId) {
        try {
            await supabase.rpc('rpc_auto_terminate_inactive_sessions', { p_org_id: organizationId });
        } catch {
            // Non-blocking cleanup RPC
        }
    }

    // Paginate sessions to avoid Supabase's 1000-row PostgREST cap
    const t0 = performance.now();
    const SESS_PAGE = 1000;
    let sessPage = 0;
    const allSessionData: RawSessionRow[] = [];
    while (true) {
        let sessionsQuery = supabase
            .from('sessions')
            .select('id, user_id, project_id, started_at, ended_at, manual')
            .lt('started_at', end)
            .or(`ended_at.is.null,ended_at.gt.${start}`)
            .order('id', { ascending: true })
            .range(sessPage * SESS_PAGE, (sessPage + 1) * SESS_PAGE - 1);

        if (organizationId) {
            sessionsQuery = sessionsQuery.eq('organization_id', organizationId);
        }

        if (scopedUserIds.length > 0) {
            sessionsQuery = sessionsQuery.in('user_id', scopedUserIds);
        }

        if (isScoped && managedProjectIds) {
            const projectFilter = managedProjectIds.length > 0 ? managedProjectIds : ['00000000-0000-0000-0000-000000000000'];
            sessionsQuery = sessionsQuery.in('project_id', projectFilter);
        }

        const { data: sessBatch } = await sessionsQuery;
        if (!sessBatch || sessBatch.length === 0) break;
        allSessionData.push(...sessBatch);
        if (sessBatch.length < SESS_PAGE) break;
        sessPage++;
    }
    const t1 = performance.now();
    console.log(`[Reports Timing] Sessions Query took ${(t1 - t0).toFixed(2)}ms, found ${allSessionData.length} sessions`);
    const filteredSessions = allSessionData;
    if (isFiltered && filteredSessions.length === 0) {
        return {
            dailyActivityList: [], appBreakdownList: [], screenshotCount: 0,
            totalSessions: 0, calculatedTotalMins: 0, calculatedAvgActivity: 0,
            totalCosts: 0, totalBilled: 0, tableData: { dates: [], rows: [] }
        };
    }

    let ssQuery = supabase
        .from('screenshots')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .gte('recorded_at', start)
        .lte('recorded_at', end);

    if (scopedUserIds.length > 0) {
        ssQuery = ssQuery.in('user_id', scopedUserIds);
    }

    const orgTz = options.orgTimezone || 'UTC';

    const t2 = performance.now();
    const sessionIds = filteredSessions.map(s => s.id);
    const statsQuery = sessionIds.length > 0 
        ? supabase.rpc('get_sessions_activity_stats', { p_session_ids: sessionIds }) 
        : Promise.resolve({ data: [] });

    const [samplesResult, { count: ssCount }, { data: statsData }] = await Promise.all([
        supabase.rpc('get_reports_aggregated_data', {
            p_org_id: organizationId,
            p_start_iso: start,
            p_end_iso: end,
            p_org_tz: orgTz,
            p_member_ids: scopedUserIds.length > 0 ? scopedUserIds : null
        }),
        ssQuery,
        statsQuery
    ]);
    const t3 = performance.now();
    const sessionStats = (statsData || []) as RawSessionStat[];

    const aggregatedData = (samplesResult.data as RawAggregatedReport | null) || { daily_stats: [], user_daily_stats: [], app_stats: [] };
    const dbDailyStats = aggregatedData.daily_stats || [];
    const dbUserDailyStats = aggregatedData.user_daily_stats || [];
    const dbAppStats = aggregatedData.app_stats || [];

    console.log(`[Reports Timing] Aggregated RPC took ${(t3 - t2).toFixed(2)}ms`);

    const t4 = performance.now();

    const membersMap = new Map<string, ReportMemberLookup>();

    membersForLookup.forEach((m) => {
        membersMap.set(m.id, m);
        if (m.auth_user_id) {
            membersMap.set(m.auth_user_id, m);
        }
    });

    // Lookup any members (e.g. Deleted members with historical time) present in stats but not in active members lookup
    // Unrestricted roles (Owner, Admin, Viewer) can discover extra org members; scoped roles never see foreign members.
    const missingUserIds = new Set<string>();
    if (!isScoped) {
        dbUserDailyStats.forEach((row) => {
            if (!membersMap.has(row.user_id)) {
                missingUserIds.add(row.user_id);
            }
        });
    }

    if (missingUserIds.size > 0) {
        const { data: extraMembers } = await supabase
            .from('members')
            .select('id, auth_user_id, email, full_name, pay_rate, bill_rate, timezone, idle_limit, employee_id, status')
            .in('id', Array.from(missingUserIds));

        if (extraMembers) {
            (extraMembers as ReportMemberLookup[]).forEach((m) => {
                membersMap.set(m.id, m);
                if (m.auth_user_id) membersMap.set(m.auth_user_id, m);
            });
        }
    }

    const dailyMap: Record<string, { activitySum: number; total_samples: number; total_minutes: number }> = {};
    let costs = 0;
    let billed = 0;

    // Build dateList from the UTC midnight boundaries returned by getDateRange().
    function utcDatePart(isoStr: string): string {
        const d = new Date(isoStr);
        const yyyy = d.getUTCFullYear();
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(d.getUTCDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    function utcToOrgLocalDatePart(isoStr: string, tz: string): string {
        const d = new Date(isoStr);
        try {
            return d.toLocaleDateString('en-CA', { timeZone: tz });
        } catch {
            return utcDatePart(isoStr);
        }
    }

    const startLocalDate = utcToOrgLocalDatePart(start, orgTz);
    const endLocalDate = utcToOrgLocalDatePart(end, orgTz);

    const dateList: string[] = [];
    let walkDate = startLocalDate;
    while (walkDate <= endLocalDate) {
        dateList.push(walkDate);
        const [y, m, d2] = walkDate.split('-').map(Number);
        const next = new Date(Date.UTC(y, m - 1, d2 + 1, 12, 0, 0));
        const ny = next.getUTCFullYear();
        const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
        const nd = String(next.getUTCDate()).padStart(2, '0');
        walkDate = `${ny}-${nm}-${nd}`;
    }

    const memberRows: Record<string, MemberRowAccumulator> = {};

    membersForLookup.forEach(m => {
        if (selectedMemberId !== 'All' && m.id !== selectedMemberId) return;

        memberRows[m.id] = {
            memberId: m.id,
            fullName: m.full_name || m.email || 'Unknown',
            email: m.email || '',
            employeeId: m.employee_id || '',
            isDeleted: m.status === 'Deleted',
            dailyMins: {},
            totalMins: 0,
            activitySum: 0,
            activitySamples: 0
        };
    });

    const dateListSet = new Set(dateList);

    // 1. Populate dailyMap from database aggregated daily stats
    dbDailyStats.forEach((row) => {
        if (dateListSet.has(row.date)) {
            const sampleCount = row.sample_count || 0;
            const actSum = row.activity_sum || 0;
            const weightedActSum = (sampleCount > 1 && actSum <= 100) ? (actSum * sampleCount) : actSum;
            dailyMap[row.date] = {
                activitySum: weightedActSum,
                total_samples: sampleCount,
                total_minutes: row.total_minutes || 0
            };
        }
    });

    // 2. Populate memberRows and financial totals from database aggregated user daily stats
    dbUserDailyStats.forEach((row) => {
        const uid = row.user_id;
        const day = row.date;
        const sampleCount = row.sample_count || 0;
        const actSum = row.activity_sum || 0;
        const weightedActSum = (sampleCount > 1 && actSum <= 100) ? (actSum * sampleCount) : actSum;
        const mins = row.total_minutes || 0;

        if (dateListSet.has(day)) {
            const member = membersMap.get(uid);
            if (isScoped && !member) return;

            const canonicalId = member ? member.id : uid;
            const isDeleted = member?.status === 'Deleted';

            if (!memberRows[canonicalId]) {
                if (isScoped && !member) return;
                memberRows[canonicalId] = {
                    memberId: canonicalId,
                    fullName: member ? (member.full_name || member.email || 'Unknown') : ('Member (' + canonicalId.slice(0, 6) + ')'),
                    email: member?.email || '',
                    employeeId: member?.employee_id || '',
                    isDeleted: isDeleted,
                    dailyMins: {},
                    totalMins: 0,
                    activitySum: 0,
                    activitySamples: 0
                };
            }

            const r = memberRows[canonicalId];
            if (!isDeleted) {
                r.activitySum += weightedActSum;
                r.activitySamples += sampleCount;
            }
            r.dailyMins[day] = (r.dailyMins[day] || 0) + mins;
            r.totalMins += mins;

            if (member) {
                costs += (mins / 60) * (member.pay_rate || 0);
                billed += (mins / 60) * (member.bill_rate || 0);
            }
        }
    });

    // 5. Process Manual Sessions using elapsed mathematical time
    filteredSessions.forEach(sess => {
        if (!sess.manual) return;
        const uid = sess.user_id;
        const member = uid ? membersMap.get(uid) : null;
        if (isScoped && !member) return;
        
        const stat = sessionStats.find((st) => st.session_id === sess.id);
        const lastSampleAt = stat?.last_sample_at || null;
        
        const { endMs, isLive } = getEffectiveEnd(sess.started_at, sess.ended_at, lastSampleAt);
        const startMs = new Date(sess.started_at).getTime();

        const tz = orgTz;

        const startLocalStr = new Date(startMs).toLocaleString('en-US', { timeZone: tz });
        const endLocalStr = new Date(endMs).toLocaleString('en-US', { timeZone: tz });
        const startLocal = new Date(startLocalStr);
        const endLocal = new Date(endLocalStr);

        dateList.forEach(key => {
            const dayStartLocal = new Date(`${key}T00:00:00`);
            const dayEndLocal = new Date(`${key}T23:59:59.999`);

            const overlapStartMs = Math.max(startLocal.getTime(), dayStartLocal.getTime());
            const overlapEndMs = Math.min(endLocal.getTime(), dayEndLocal.getTime());

            if (overlapEndMs > overlapStartMs || (isLive && overlapEndMs >= overlapStartMs && overlapEndMs === dayEndLocal.getTime())) {
                const segmentAbsoluteStartMs = startMs + (overlapStartMs - startLocal.getTime());
                const segmentAbsoluteEndMs = endMs + (overlapEndMs - endLocal.getTime());
                
                let segmentDurationMins = (segmentAbsoluteEndMs - segmentAbsoluteStartMs) / 60000;
                if (segmentDurationMins < 0) segmentDurationMins = 0;
                
                const sessionMins = Math.max(0, Math.round(segmentDurationMins));

                if (sessionMins > 0) {
                    if (!dailyMap[key]) dailyMap[key] = { activitySum: 0, total_samples: 0, total_minutes: 0 };
                    
                    dailyMap[key].total_minutes += sessionMins;

                    if (member) {
                        costs += (sessionMins / 60) * (member.pay_rate || 0);
                        billed += (sessionMins / 60) * (member.bill_rate || 0);
                    }

                    if (member && memberRows[member.id]) {
                        const row = memberRows[member.id];
                        row.dailyMins[key] = (row.dailyMins[key] || 0) + sessionMins;
                        row.totalMins += sessionMins;
                    }
                }
            }
        });
    });

    const dailyActivityList = dateList.map(date => {
        const v = dailyMap[date] || { activitySum: 0, total_samples: 0, total_minutes: 0 };
        return {
            date: new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: orgTz }),
            activity: v.total_samples > 0 ? Math.round(v.activitySum / v.total_samples) : 0,
            minutes: Math.round(v.total_minutes),
        };
    });

    const appBreakdownList: AppBreakdownItem[] = dbAppStats.map((row) => ({
        name: row.app_name,
        value: row.total_minutes
    })).slice(0, 8);

    const calculatedTotalMins = Math.round(Object.values(dailyMap).reduce((sum, v) => sum + v.total_minutes, 0));
    
    const finalRows: ReportTableRow[] = Object.values(memberRows)
        .map((row) => ({
            memberId: row.memberId,
            fullName: row.fullName,
            email: row.email,
            employeeId: row.employeeId,
            dailyMins: row.dailyMins,
            totalMins: row.totalMins,
            activityScore: row.isDeleted ? null : (row.activitySamples > 0 ? Math.round(row.activitySum / row.activitySamples) : 0),
            isDeleted: !!row.isDeleted
        }))
        .filter(row => row.totalMins > 0) 
        .sort((a, b) => b.totalMins - a.totalMins);

    const activeRowsWithScore = finalRows.filter((r) => !r.isDeleted && r.activityScore !== null);
    const calculatedAvgActivity = activeRowsWithScore.length > 0
        ? Math.round(activeRowsWithScore.reduce((sum: number, r) => sum + (r.activityScore || 0), 0) / activeRowsWithScore.length)
        : 0;

    const t5 = performance.now();
    console.log(`[Reports Timing] Frontend Processing took ${(t5 - t4).toFixed(2)}ms`);

    return {
        dailyActivityList,
        appBreakdownList,
        screenshotCount: ssCount || 0,
        totalSessions: filteredSessions.length,
        calculatedTotalMins,
        calculatedAvgActivity,
        totalCosts: costs,
        totalBilled: billed,
        tableData: { dates: dateList, rows: finalRows }
    };
  }
};
