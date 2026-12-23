import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowUpDown,
    CircleDollarSign,
    Download,
    ExternalLink,
    RefreshCw,
    Search,
} from 'lucide-react';
import clsx from 'clsx';
import { reportService } from '../services/report.service';
import type { MemberFinancial } from '../services/report.service';
import { useAuth } from '../context/AuthContext';
import { PageLayout, EmptyState, LoadingState } from '../components/ui';

type DateRangeKey = 'This Week' | 'This Month' | 'Last Month' | 'All Time';
type FilterMode = 'all' | 'tracked' | 'missing_rate';
type SortKey = 'full_name' | 'pay_rate' | 'bill_rate' | 'totalMinutes' | 'totalCost' | 'totalBillable' | 'margin';

const RANGE_OPTIONS: DateRangeKey[] = ['This Week', 'This Month', 'Last Month', 'All Time'];

function getDateRange(range: DateRangeKey): { start: string; end: string } {
    const now = new Date();
    if (range === 'This Week') {
        const start = new Date(now);
        const diffToMon = (now.getDay() + 6) % 7;
        start.setDate(now.getDate() - diffToMon);
        start.setHours(0, 0, 0, 0);
        return { start: start.toISOString(), end: now.toISOString() };
    }
    if (range === 'This Month') {
        return {
            start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
            end: now.toISOString(),
        };
    }
    if (range === 'Last Month') {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
        return { start: start.toISOString(), end: end.toISOString() };
    }
    return { start: new Date(0).toISOString(), end: now.toISOString() };
}

function fmtMoney(amount: number): string {
    const sign = amount < 0 ? '-' : '';
    return `${sign}$${Math.abs(amount).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function fmtDuration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h === 0) return `${m}m`;
    return `${h}h ${m}m`;
}

function escapeCsvCell(value: string | number): string {
    const str = String(value);
    if (/[",\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export function Financials() {
    const { profile, managedMemberIds } = useAuth();
    const isManagerScoped = profile?.role === 'Manager';

    const [members, setMembers] = useState<MemberFinancial[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [range, setRange] = useState<DateRangeKey>('This Month');
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<FilterMode>('all');
    const [sortKey, setSortKey] = useState<SortKey>('totalCost');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

    const loadFinancials = useCallback(async () => {
        if (isManagerScoped && managedMemberIds === null) return;
        setLoading(true);
        setError(null);
        const { start, end } = getDateRange(range);
        try {
            const scopedIds = isManagerScoped ? managedMemberIds : null;
            const result = await reportService.fetchFinancials(start, end, scopedIds);
            setMembers(result);
        } catch (err) {
            console.error('Error fetching financials:', err);
            setError('Could not load financial data. Try refreshing.');
            setMembers([]);
        } finally {
            setLoading(false);
        }
    }, [range, isManagerScoped, managedMemberIds]);

    useEffect(() => {
        loadFinancials();
    }, [loadFinancials]);

    const totals = useMemo(() => {
        return members.reduce(
            (acc, m) => ({
                cost: acc.cost + m.totalCost,
                billable: acc.billable + m.totalBillable,
                margin: acc.margin + m.margin,
                minutes: acc.minutes + m.totalMinutes,
                sessions: acc.sessions + m.sessions,
            }),
            { cost: 0, billable: 0, margin: 0, minutes: 0, sessions: 0 }
        );
    }, [members]);

    const totalHours = totals.minutes / 60;
    const avgCostRate = totalHours > 0 ? totals.cost / totalHours : 0;
    const avgBillRate = totalHours > 0 ? totals.billable / totalHours : 0;
    const marginPct = totals.billable > 0 ? (totals.margin / totals.billable) * 100 : null;
    const missingRateCount = useMemo(
        () => members.filter((m) => m.totalMinutes > 0 && m.pay_rate <= 0).length,
        [members]
    );
    const activeMembersCount = useMemo(
        () => members.filter((m) => m.totalMinutes > 0).length,
        [members]
    );

    const filteredMembers = useMemo(() => {
        const q = search.trim().toLowerCase();
        const list = members.filter((m) => {
            if (q && !(m.full_name || '').toLowerCase().includes(q)) return false;
            if (filter === 'tracked' && m.totalMinutes <= 0) return false;
            if (filter === 'missing_rate' && !(m.totalMinutes > 0 && m.pay_rate <= 0)) return false;
            return true;
        });

        return [...list].sort((a, b) => {
            const dir = sortDir === 'asc' ? 1 : -1;
            if (sortKey === 'full_name') {
                return (a.full_name || '').localeCompare(b.full_name || '') * dir;
            }
            return ((a[sortKey] ?? 0) - (b[sortKey] ?? 0)) * dir;
        });
    }, [members, search, filter, sortKey, sortDir]);

    const filteredTotals = useMemo(() => {
        return filteredMembers.reduce(
            (acc, m) => ({
                cost: acc.cost + m.totalCost,
                billable: acc.billable + m.totalBillable,
                margin: acc.margin + m.margin,
                minutes: acc.minutes + m.totalMinutes,
                sessions: acc.sessions + m.sessions,
            }),
            { cost: 0, billable: 0, margin: 0, minutes: 0, sessions: 0 }
        );
    }, [filteredMembers]);

    const topContributors = useMemo(() => {
        return [...members]
            .filter((m) => m.totalCost > 0 || m.totalBillable > 0)
            .sort((a, b) => Math.max(b.totalCost, b.totalBillable) - Math.max(a.totalCost, a.totalBillable))
            .slice(0, 8);
    }, [members]);

    const maxBarValue = useMemo(() => {
        return topContributors.reduce(
            (max, m) => Math.max(max, m.totalCost, m.totalBillable),
            0
        );
    }, [topContributors]);

    function toggleSort(key: SortKey) {
        if (sortKey === key) {
            setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setSortKey(key);
            setSortDir(key === 'full_name' ? 'asc' : 'desc');
        }
    }

    function exportCsv() {
        const headers = [
            'Member',
            'Pay Rate ($/hr)',
            'Bill Rate ($/hr)',
            'Tracked Hours',
            'Labor Cost ($)',
            'Billable Revenue ($)',
            'Gross Margin ($)',
            'Sessions',
        ];
        const rows = filteredMembers.map((m) => [
            m.full_name || 'Unknown Member',
            m.pay_rate.toFixed(2),
            m.bill_rate.toFixed(2),
            (m.totalMinutes / 60).toFixed(2),
            m.totalCost.toFixed(2),
            m.totalBillable.toFixed(2),
            m.margin.toFixed(2),
            m.sessions,
        ]);
        const csv = [headers, ...rows]
            .map((row) => row.map(escapeCsvCell).join(','))
            .join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trackowl-financials-${range.toLowerCase().replace(/\s+/g, '-')}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    const canEditMembers = profile?.role === 'Owner' || profile?.role === 'Admin';

    return (
        <PageLayout
            title="Financials"
            description="Labor cost, billable revenue, and gross margin across tracked sessions."
            maxWidth="full"
            actions={
                <div className="flex flex-wrap items-center gap-2.5">
                    <div
                        className="inline-flex items-center rounded-xl border border-border bg-surface-subtle p-1"
                        role="group"
                        aria-label="Date range"
                    >
                        {RANGE_OPTIONS.map((r) => (
                            <button
                                key={r}
                                type="button"
                                onClick={() => setRange(r)}
                                className={clsx(
                                    'px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors',
                                    range === r
                                        ? 'bg-primary text-white dark:bg-[#FFD700] dark:text-[#001B4D] font-semibold'
                                        : 'text-text-muted hover:text-text-main'
                                )}
                            >
                                {r}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={loadFinancials}
                        disabled={loading}
                        aria-label="Refresh financials"
                        className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-border bg-surface text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors disabled:opacity-50"
                    >
                        <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} />
                    </button>

                    <button
                        type="button"
                        onClick={exportCsv}
                        disabled={filteredMembers.length === 0}
                        className="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl border border-border bg-surface text-text-main text-[13px] font-medium hover:bg-surface-hover transition-colors disabled:opacity-40"
                    >
                        <Download className="w-4 h-4 text-text-muted" />
                        Export CSV
                    </button>
                </div>
            }
        >
            <div className="space-y-6 pb-16">
                {/* 4-Metric Executive Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-2xl border border-border bg-surface divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                    <div className="p-5">
                        <p className="text-[13px] font-medium text-text-muted">Labor cost</p>
                        <p className="mt-1.5 text-[28px] font-semibold tracking-tight text-text-main tabular-nums">
                            {loading ? '—' : fmtMoney(totals.cost)}
                        </p>
                        <p className="mt-1 text-[13px] text-text-muted tabular-nums">
                            {totalHours > 0 ? `${fmtMoney(avgCostRate)}/hr blended` : range}
                        </p>
                    </div>

                    <div className="p-5">
                        <p className="text-[13px] font-medium text-text-muted">Billable revenue</p>
                        <p className="mt-1.5 text-[28px] font-semibold tracking-tight text-text-main tabular-nums">
                            {loading ? '—' : fmtMoney(totals.billable)}
                        </p>
                        <p className="mt-1 text-[13px] text-text-muted tabular-nums">
                            {totalHours > 0 ? `${fmtMoney(avgBillRate)}/hr avg bill rate` : 'Based on member bill rates'}
                        </p>
                    </div>

                    <div className="p-5">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-[13px] font-medium text-text-muted">Gross margin</p>
                            {!loading && marginPct !== null && (
                                <span
                                    className={clsx(
                                        'inline-flex items-center px-2 py-0.5 rounded-md text-[12px] font-semibold tabular-nums',
                                        totals.margin >= 0
                                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                            : 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                                    )}
                                >
                                    {marginPct >= 0 ? '+' : ''}
                                    {marginPct.toFixed(1)}%
                                </span>
                            )}
                        </div>
                        <p
                            className={clsx(
                                'mt-1.5 text-[28px] font-semibold tracking-tight tabular-nums',
                                loading
                                    ? 'text-text-main'
                                    : totals.margin >= 0
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-rose-700 dark:text-rose-400'
                            )}
                        >
                            {loading ? '—' : fmtMoney(totals.margin)}
                        </p>
                        <p className="mt-1 text-[13px] text-text-muted">
                            Billable revenue minus labor cost
                        </p>
                    </div>

                    <div className="p-5">
                        <p className="text-[13px] font-medium text-text-muted">Tracked time</p>
                        <p className="mt-1.5 text-[28px] font-semibold tracking-tight text-text-main tabular-nums">
                            {loading ? '—' : fmtDuration(totals.minutes)}
                        </p>
                        <p className="mt-1 text-[13px] text-text-muted tabular-nums">
                            {activeMembersCount} {activeMembersCount === 1 ? 'member' : 'members'} · {totals.sessions.toLocaleString()} sessions
                        </p>
                    </div>
                </div>

                {/* Missing Rate Callout */}
                {!loading && missingRateCount > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13.5px]">
                        <div className="flex items-start sm:items-center gap-2.5 text-amber-900 dark:text-amber-200">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-amber-600 dark:text-amber-400" />
                            <span>
                                <strong>
                                    {missingRateCount} active {missingRateCount === 1 ? 'member has' : 'members have'}
                                </strong>{' '}
                                no pay rate configured, so their labor cost is counted as $0.00.
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setFilter(filter === 'missing_rate' ? 'all' : 'missing_rate')}
                            className="shrink-0 text-[13px] font-semibold text-amber-900 dark:text-amber-200 underline underline-offset-4 hover:opacity-80 text-left sm:text-right"
                        >
                            {filter === 'missing_rate' ? 'Show all members' : 'Filter missing rates'}
                        </button>
                    </div>
                )}

                {/* Error Banner */}
                {error && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13.5px] text-rose-700 dark:text-rose-300">
                        {error}
                    </div>
                )}

                {/* Cost vs Billable Comparison Bars (Top 8 Contributors) */}
                {!loading && topContributors.length > 0 && (
                    <section className="rounded-2xl border border-border bg-surface p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                            <div>
                                <h2 className="text-[15px] font-semibold text-text-main">
                                    Cost vs. billable by member
                                </h2>
                                <p className="text-[13px] text-text-muted mt-0.5">
                                    Top {topContributors.length} contributors for {range.toLowerCase()}
                                </p>
                            </div>
                            <div className="flex items-center gap-4 text-[12.5px] text-text-muted">
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-sm bg-primary dark:bg-[#FFD700]" />
                                    Labor cost
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                                    Billable revenue
                                </span>
                            </div>
                        </div>

                        <div className="space-y-3.5">
                            {topContributors.map((m) => {
                                const costPct = maxBarValue > 0 ? (m.totalCost / maxBarValue) * 100 : 0;
                                const billPct = maxBarValue > 0 ? (m.totalBillable / maxBarValue) * 100 : 0;
                                return (
                                    <div key={m.member_id} className="grid grid-cols-1 sm:grid-cols-[180px_1fr_170px] items-center gap-2 sm:gap-4">
                                        <div className="text-[13.5px] font-medium text-text-main truncate">
                                            {m.full_name}
                                        </div>
                                        <div className="space-y-1.5">
                                            <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-primary dark:bg-[#FFD700]"
                                                    style={{ width: `${Math.max(costPct, m.totalCost > 0 ? 2 : 0)}%` }}
                                                />
                                            </div>
                                            {m.totalBillable > 0 && (
                                                <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-emerald-500"
                                                        style={{ width: `${Math.max(billPct, 2)}%` }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex sm:flex-col sm:items-end justify-between text-[12.5px] tabular-nums">
                                            <span className="font-semibold text-text-main">{fmtMoney(m.totalCost)}</span>
                                            {m.totalBillable > 0 && (
                                                <span className="text-emerald-700 dark:text-emerald-400">
                                                    {fmtMoney(m.totalBillable)} billable
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* Member Financial Ledger */}
                <section className="rounded-2xl border border-border bg-surface overflow-hidden">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-4 border-b border-border">
                        <div>
                            <h2 className="text-[15px] font-semibold text-text-main">
                                Member financial ledger
                            </h2>
                            <p className="text-[13px] text-text-muted mt-0.5">
                                Showing {filteredMembers.length} of {members.length}{' '}
                                {members.length === 1 ? 'member' : 'members'}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="inline-flex items-center rounded-xl border border-border bg-surface-subtle p-1 text-[12.5px]">
                                {(
                                    [
                                        { id: 'all', label: 'All' },
                                        { id: 'tracked', label: 'With hours' },
                                        { id: 'missing_rate', label: `Missing rate (${missingRateCount})` },
                                    ] as { id: FilterMode; label: string }[]
                                ).map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setFilter(tab.id)}
                                        className={clsx(
                                            'px-2.5 py-1 rounded-lg font-medium transition-colors',
                                            filter === tab.id
                                                ? 'bg-surface text-text-main shadow-sm'
                                                : 'text-text-muted hover:text-text-main'
                                        )}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="relative">
                                <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Filter by member..."
                                    aria-label="Filter by member"
                                    className="h-9 pl-9 pr-3 w-52 rounded-xl border border-border bg-surface-subtle text-[13px] text-text-main placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
                                />
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div className="py-20">
                            <LoadingState message="Calculating financials..." />
                        </div>
                    ) : filteredMembers.length === 0 ? (
                        <div className="py-20 px-6">
                            <EmptyState
                                icon={<CircleDollarSign className="w-8 h-8 text-text-muted" />}
                                title={members.length === 0 ? 'No tracked sessions in this period' : 'No matching members'}
                                description={
                                    members.length === 0
                                        ? 'Try switching to a wider date range or wait for team members to log time.'
                                        : 'Adjust your search or filter to see member financial rows.'
                                }
                            />
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-border bg-surface-subtle/60 text-[12.5px] font-medium text-text-muted">
                                        <th className="px-5 py-3">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('full_name')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Member <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('pay_rate')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Pay rate <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('bill_rate')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Bill rate <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('totalMinutes')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Tracked <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('totalCost')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Labor cost <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('totalBillable')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Billable <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => toggleSort('margin')}
                                                className="inline-flex items-center gap-1 hover:text-text-main"
                                            >
                                                Margin <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                                            </button>
                                        </th>
                                        <th className="px-5 py-3 text-right w-32">Cost share</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border text-[13.5px]">
                                    {filteredMembers.map((m) => {
                                        const sharePct = totals.cost > 0 ? (m.totalCost / totals.cost) * 100 : 0;
                                        return (
                                            <tr
                                                key={m.member_id}
                                                className="hover:bg-surface-hover/60 transition-colors"
                                            >
                                                <td className="px-5 py-3.5">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-lg bg-primary/10 dark:bg-white/10 text-primary dark:text-white flex items-center justify-center text-[12px] font-semibold shrink-0">
                                                            {(m.full_name || '?').charAt(0).toUpperCase()}
                                                        </div>
                                                        <div className="min-w-0">
                                                            {canEditMembers ? (
                                                                <Link
                                                                    to={`/dashboard/people/${m.member_id}/edit`}
                                                                    className="inline-flex items-center gap-1 font-medium text-text-main hover:underline underline-offset-4 truncate"
                                                                >
                                                                    <span>{m.full_name || 'Unknown Member'}</span>
                                                                    <ExternalLink className="w-3 h-3 text-text-muted opacity-60 shrink-0" />
                                                                </Link>
                                                            ) : (
                                                                <span className="font-medium text-text-main truncate block">
                                                                    {m.full_name || 'Unknown Member'}
                                                                </span>
                                                            )}
                                                            <p className="text-[12px] text-text-muted tabular-nums">
                                                                {m.sessions} {m.sessions === 1 ? 'session' : 'sessions'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3.5 text-right tabular-nums">
                                                    {m.pay_rate > 0 ? (
                                                        <span className="text-text-main">{fmtMoney(m.pay_rate)}/h</span>
                                                    ) : (
                                                        <span className="text-amber-600 dark:text-amber-400 text-[12.5px] font-medium">
                                                            Not set
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3.5 text-right tabular-nums text-text-muted">
                                                    {m.bill_rate > 0 ? `${fmtMoney(m.bill_rate)}/h` : '—'}
                                                </td>
                                                <td className="px-4 py-3.5 text-right tabular-nums font-medium text-text-main">
                                                    {fmtDuration(m.totalMinutes)}
                                                </td>
                                                <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-text-main">
                                                    {fmtMoney(m.totalCost)}
                                                </td>
                                                <td className="px-4 py-3.5 text-right tabular-nums text-text-main">
                                                    {m.totalBillable > 0 ? fmtMoney(m.totalBillable) : '—'}
                                                </td>
                                                <td className="px-4 py-3.5 text-right tabular-nums font-medium">
                                                    {m.totalBillable > 0 || m.totalCost > 0 ? (
                                                        <span
                                                            className={clsx(
                                                                m.margin >= 0
                                                                    ? 'text-emerald-700 dark:text-emerald-400'
                                                                    : 'text-rose-700 dark:text-rose-400'
                                                            )}
                                                        >
                                                            {fmtMoney(m.margin)}
                                                        </span>
                                                    ) : (
                                                        <span className="text-text-muted">—</span>
                                                    )}
                                                </td>
                                                <td className="px-5 py-3.5 text-right tabular-nums">
                                                    <div className="flex items-center justify-end gap-2">
                                                        <div className="w-12 h-1.5 rounded-full bg-surface-subtle overflow-hidden">
                                                            <div
                                                                className="h-full rounded-full bg-primary dark:bg-[#FFD700]"
                                                                style={{ width: `${Math.min(100, sharePct)}%` }}
                                                            />
                                                        </div>
                                                        <span className="text-[12px] text-text-muted w-9 text-right">
                                                            {sharePct.toFixed(0)}%
                                                        </span>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t-2 border-border bg-surface-subtle/70 text-[13.5px] font-semibold text-text-main tabular-nums">
                                        <td className="px-5 py-3.5" colSpan={3}>
                                            Total ({filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'})
                                        </td>
                                        <td className="px-4 py-3.5 text-right">{fmtDuration(filteredTotals.minutes)}</td>
                                        <td className="px-4 py-3.5 text-right">{fmtMoney(filteredTotals.cost)}</td>
                                        <td className="px-4 py-3.5 text-right">{fmtMoney(filteredTotals.billable)}</td>
                                        <td
                                            className={clsx(
                                                'px-4 py-3.5 text-right',
                                                filteredTotals.margin >= 0
                                                    ? 'text-emerald-700 dark:text-emerald-400'
                                                    : 'text-rose-700 dark:text-rose-400'
                                            )}
                                        >
                                            {fmtMoney(filteredTotals.margin)}
                                        </td>
                                        <td className="px-5 py-3.5 text-right text-text-muted">100%</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        </PageLayout>
    );
}
