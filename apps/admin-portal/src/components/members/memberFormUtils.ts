import {
    Calendar,
    Clock,
    DollarSign,
    FolderOpen,
    Phone,
    Shield,
    User,
} from 'lucide-react';

export type Role = 'Owner' | 'Admin' | 'Manager' | 'User' | 'Viewer';

// ── Hour limits ────────────────────────────────────────────────────────────
// The three limits are one set, tied by:  weekly = workingDays * daily
// The admin edits any of the three and the dependent one is recalculated, so
// the numbers on screen always describe the same schedule.
//
// Hours are written H.MM, where the digits after the point are MINUTES, not a
// decimal fraction — 8.30 is eight and a half hours, and 8.59 is the largest
// value below nine. The database stores decimal hours (8.5), because that is
// what the desktop client multiplies into seconds; the conversion happens at
// the edges, in hmToHours / hoursToHM.

export const MIN_WORKING_DAYS = 1;
export const MAX_WORKING_DAYS = 7;
export const DEFAULT_WORKING_DAYS = 5;
export const MAX_DAILY_HOURS = 24;
export const MAX_WEEKLY_HOURS = 168;

/** "8.30" -> 8.5. Empty or malformed input gives NaN, never a silent zero. */
export function hmToHours(text: string | number | null | undefined): number {
    if (text === null || text === undefined) return NaN;
    const raw = String(text).trim();
    if (raw === '') return NaN;
    const [hPart, mPart = ''] = raw.split('.');
    const hours = hPart === '' ? 0 : parseInt(hPart, 10);
    const mins = mPart === '' ? 0 : parseInt(mPart, 10);
    if (!isFinite(hours) || !isFinite(mins)) return NaN;
    return hours + Math.min(59, mins) / 60;
}

/** 8.5 -> "8.30". Minutes are always two digits so the format reads as time. */
export function hoursToHM(hours: number | string | null | undefined): string {
    const n = typeof hours === 'number' ? hours : parseFloat(String(hours ?? ''));
    if (!isFinite(n) || n < 0) return '';
    const total = Math.round(n * 60);
    return String(Math.floor(total / 60)) + '.' + String(total % 60).padStart(2, '0');
}

/**
 * Gate for each keystroke in an hour field. Returns the text to keep, or null
 * to reject the keystroke outright — which is how the caps are enforced: an
 * over-limit value cannot be typed in the first place, so there is no moment
 * where the field shows a number the form would refuse to save.
 */
export function sanitizeHM(text: string, maxHours: number): string | null {
    if (text === '') return '';
    if (!/^\d*\.?\d{0,2}$/.test(text)) return null;
    const [hPart, mPart = ''] = text.split('.');
    const hours = hPart === '' ? 0 : parseInt(hPart, 10);
    if (hours > maxHours) return null;
    if (mPart !== '' && parseInt(mPart, 10) > 59) return null;
    // 24.01 is over the cap just as surely as 25 is.
    if (hours === maxHours && mPart !== '' && parseInt(mPart, 10) > 0) return null;
    return text;
}

/** Days are whole, and there is no eighth day. Matches the DB CHECK constraint. */
export function clampWorkingDays(value: number | string): number {
    const n = Math.round(typeof value === 'number' ? value : parseFloat(value));
    if (!isFinite(n)) return DEFAULT_WORKING_DAYS;
    return Math.min(MAX_WORKING_DAYS, Math.max(MIN_WORKING_DAYS, n));
}

// ── Which days of the week ─────────────────────────────────────────────────
// ISO weekday numbers, 1 = Monday through 7 = Sunday, matching the stored
// column and EXTRACT(ISODOW FROM ts).

export const WEEK: { id: number; short: string; full: string }[] = [
    { id: 1, short: 'Mon', full: 'Monday' },
    { id: 2, short: 'Tue', full: 'Tuesday' },
    { id: 3, short: 'Wed', full: 'Wednesday' },
    { id: 4, short: 'Thu', full: 'Thursday' },
    { id: 5, short: 'Fri', full: 'Friday' },
    { id: 6, short: 'Sat', full: 'Saturday' },
    { id: 7, short: 'Sun', full: 'Sunday' },
];

/** Week order, no duplicates, nothing outside 1-7. */
export function normalizeWorkDays(days: unknown): number[] {
    if (!Array.isArray(days)) return [];
    const seen = new Set<number>();
    for (const d of days) {
        const n = Math.round(Number(d));
        if (isFinite(n) && n >= 1 && n <= 7) seen.add(n);
    }
    return [...seen].sort((a, b) => a - b);
}

/**
 * Why the schedule is not savable yet, or null when it is.
 *
 * Ticking a day keeps Working Days in step automatically, so the two only drift
 * when the count is TYPED — set it to 5 with one day ticked and the member has
 * a five-day week with four days unaccounted for. Saving that would record a
 * schedule nobody chose, so it is refused.
 */
export function workDaysMismatch(workDays: number[], workingDays: number | string): string | null {
    const required = clampWorkingDays(workingDays);
    const chosen = workDays.length;
    if (chosen === required) return null;

    const chosenText = `${chosen} ${chosen === 1 ? 'day is' : 'days are'} selected`;
    if (chosen < required) {
        const missing = required - chosen;
        return `Working Days is set to ${required}, but only ${chosenText}. `
            + `Pick ${missing} more ${missing === 1 ? 'day' : 'days'}, or change Working Days to ${chosen}.`;
    }
    return `Working Days is set to ${required}, but ${chosenText}. `
        + `Remove ${chosen - required} or change Working Days to ${chosen}.`;
}

/** [1,2,3] -> "Mon, Tue, Wed" */
export function workDayLabel(days: number[]): string {
    return days
        .map(d => WEEK.find(w => w.id === d)?.short)
        .filter(Boolean)
        .join(', ');
}


export const TAB_CONFIG = [
    {
        id: 'General',
        label: 'General',
        icon: User,
        color: 'text-primary',
        bg: 'bg-primary/10',
    },
    {
        id: 'Compensation',
        label: 'Compensation',
        icon: DollarSign,
        color: 'text-emerald-400',
        bg: 'bg-emerald-400/10',
    },
    {
        id: 'Limits',
        label: 'Limits',
        icon: Clock,
        color: 'text-amber-400',
        bg: 'bg-amber-400/10',
    },
    {
        id: 'Dates',
        label: 'Dates',
        icon: Calendar,
        color: 'text-indigo-400',
        bg: 'bg-indigo-400/10',
    },
    {
        id: 'Contact',
        label: 'Contact',
        icon: Phone,
        color: 'text-blue-400',
        bg: 'bg-blue-400/10',
    },
    {
        id: 'Additional',
        label: 'Additional',
        icon: Shield,
        color: 'text-rose-400',
        bg: 'bg-rose-400/10',
    },
    {
        id: 'Projects',
        label: 'Projects',
        icon: FolderOpen,
        color: 'text-violet-400',
        bg: 'bg-violet-400/10',
    },
] as const;

export type TabId = typeof TAB_CONFIG[number]['id'];

export const ROLE_COLORS: Record<string, string> = {
    Owner: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
    Admin: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    Manager: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    User: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
    Viewer: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
};
