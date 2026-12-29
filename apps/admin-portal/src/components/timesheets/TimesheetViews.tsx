import { useMemo, useState } from 'react';
import {
    ChevronLeft,
    ChevronRight,
    Edit2,
    MoreVertical,
    Trash2,
} from 'lucide-react';
import clsx from 'clsx';
import { EmptyState } from '../ui';
import { formatDuration } from '../../lib/dataUtils';
import { DAYS_SHORT, type DailyEntry, type Session } from './types';

export function DailyView({ entries, selectedMember, toProperCase, onEditSession, onDeleteSession, onRowClick, isViewer }: {
    entries: DailyEntry[],
    selectedMember: string,
    toProperCase: (s: string) => string,
    onEditSession: (s: Session) => void,
    onDeleteSession: (s: Session) => void,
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

    const renderTimeDisplay = (s: Session) => {
        const startTime = (s.isAggregated && s.min_start) ? s.min_start : s.started_at;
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

    const getSessionTooltip = (s: Session) => {
        const startTime = (s.isAggregated && s.min_start) ? s.min_start : s.started_at;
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

export function WeeklyView({ entries, onDayClick }: { entries: DailyEntry[], onDayClick: (d: string) => void }) {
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

export function CalendarView({ entries, onDayClick }: { entries: DailyEntry[], onDayClick: (d: string) => void }) {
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

