import type {
    HighlightKind,
    HighlightSeverity,
    HighlightStatus,
    OwlLensHighlight,
} from '../../services/owlLens.service';

export const KIND_LABEL: Record<HighlightKind, string> = {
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

export const APP_NAME_MAP: Record<string, string> = {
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

export function mapAppName(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const key = trimmed.toLowerCase().replace(/\.exe$/i, '');
    return APP_NAME_MAP[key] || trimmed;
}

export function highlightTitle(h: OwlLensHighlight): string {
    if (h.kind === 'input_pattern') {
        const pat = h.evidence?.pattern;
        if (pat === 'held_key') return 'Held key detected';
        if (pat === 'move_only') return 'Mouse jiggler detected';
        if (pat === 'no_pause') return 'Automated activity detected';
    }
    return KIND_LABEL[h.kind];
}

export const SEVERITY_RANK: Record<HighlightSeverity, number> = { critical: 0, warning: 1, info: 2, positive: 3 };

export const SEVERITY_LABEL: Record<HighlightSeverity, string> = {
    critical: 'Critical',
    warning: 'Warning',
    info: 'Info',
    positive: 'Positive',
};

export const STATUS_LABEL: Record<Exclude<HighlightStatus, 'active'>, string> = {
    acknowledged: 'Acknowledged',
    dismissed: 'Dismissed',
    expected: 'Marked as expected',
};

export const EXPECTED_REASONS = ['Approved leave', 'Offline meeting', 'Known exception'];

export function sourceLink(h: OwlLensHighlight): { label: string; to: string } {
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

export function errorText(err: unknown, fallback: string): string {
    const message = (err as { message?: unknown } | null)?.message;
    return typeof message === 'string' && message ? message : fallback;
}

// ---------------------------------------------------------------- formatting helpers

export function fmtMins(mVal: number): string {
    const m = Math.max(0, Math.round(mVal));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h === 0) return `${r.toLocaleString('en-US')} min`;
    return r === 0 ? `${h.toLocaleString('en-US')} h` : `${h.toLocaleString('en-US')} h ${r} min`;
}

export function num(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export function pct(v: unknown): string {
    return `${Math.round(num(v) * 100).toLocaleString('en-US')}%`;
}

export function clock(minsFromMidnight: unknown): string {
    const m = num(minsFromMidnight);
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    const period = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 || 12;
    return `${h12}:${mm} ${period}`;
}

export function countFmt(v: unknown): string {
    return Math.round(num(v)).toLocaleString('en-US');
}

export function ordinalWord(n: number): string {
    if (n === 1) return 'First';
    if (n === 2) return 'Second';
    if (n === 3) return 'Third';
    if (n === 4) return 'Fourth';
    if (n === 5) return 'Fifth';
    if (n === 6) return 'Sixth';
    if (n === 7) return 'Seventh';
    return `${n}th`;
}

export function shortDate(v: unknown): string {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return '';
    return new Date(`${v.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });
}

export function firstName(fullName: string): string {
    const first = fullName.trim().split(/\s+/)[0];
    return first || fullName;
}

export function possessive(name: string): string {
    return name.endsWith('s') || name.endsWith('S') ? `${name}'` : `${name}'s`;
}

// ---------------------------------------------------------------- non-productive pop-up state

export const NP_SEEN_KEY = 'owl-lens:non-productive-seen';

export function readNpSeen(): Record<string, string> {
    try {
        const raw = window.localStorage.getItem(NP_SEEN_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch {
        return {};
    }
}

export function writeNpSeen(seen: Record<string, string>) {
    try {
        const kept = Object.fromEntries(Object.entries(seen).sort(([a], [b]) => b.localeCompare(a)).slice(0, 14));
        window.localStorage.setItem(NP_SEEN_KEY, JSON.stringify(kept));
    } catch {
        // storage unavailable
    }
}

export type SeverityFilter = 'all' | 'critical' | 'warning' | 'info';
export type View = 'open' | 'reviewed';

export const AUTO_REFRESH_MS = 5 * 60_000;
