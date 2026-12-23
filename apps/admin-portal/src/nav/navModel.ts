import type { LucideIcon } from 'lucide-react';
import {
    LayoutDashboard,
    Clock,
    Activity,
    FolderKanban,
    FileText,
    Users,
    Settings,
    Calendar as CalendarIcon,
    ScanEye
} from 'lucide-react';

export type BadgeType = 'new' | 'bolt' | null;

export type Role = 'Owner' | 'Admin' | 'Manager' | 'User' | 'Viewer' | 'Client';

export interface NavChild {
    name: string;
    path: string;
    badge?: BadgeType;
    allowedRoles?: Role[];
    requiresPremium?: boolean;
}

export interface NavGroup {
    name: string;
    icon: LucideIcon;
    path?: string;
    children?: NavChild[];
    allowedRoles?: Role[];
    requiresPremium?: boolean;
}

/**
 * Owl Lens lives in its own "Intelligence" section in the sidebar,
 * separate from the main navigation list.
 */
export const owlLensNav: NavGroup = {
    name: 'Owl Lens',
    icon: ScanEye,
    path: '/dashboard/owl-lens',
    allowedRoles: ['Owner', 'Admin', 'Manager', 'Viewer'],
    requiresPremium: true,
};

export const navStructure: NavGroup[] = [
    { name: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
    { 
        name: 'Timesheets', 
        icon: Clock, 
        path: '/dashboard/timesheets' 
    },
    {
        name: 'Activity',
        icon: Activity,
        requiresPremium: true,
        children: [
            { name: 'Screenshots', path: '/dashboard/activity', requiresPremium: true },
            { name: 'Apps & URLs', path: '/dashboard/activity/apps', requiresPremium: true },
            { name: 'Activity Blocks', path: '/dashboard/activity/blocks', requiresPremium: true },
        ],
    },
    { 
        name: 'Projects', 
        icon: FolderKanban, 
        allowedRoles: ['Owner', 'Admin', 'Manager', 'Viewer'],
        children: [
            { name: 'Projects', path: '/dashboard/projects' },
            { name: 'To-Dos', path: '/dashboard/projects/todos' },
            // Clients management is admin-only — User role not included
            { name: 'Clients', path: '/dashboard/projects/clients', allowedRoles: ['Owner', 'Admin', 'Manager', 'Viewer'] },
        ]
    },
    { 
        name: 'Calendar', 
        icon: CalendarIcon, 
        path: '/dashboard/calendar',
        allowedRoles: ['Owner', 'Admin', 'Manager', 'User', 'Viewer']
    },
    {
        name: 'Reports',
        icon: FileText,
        requiresPremium: true,
        children: [
            { name: 'Overview', path: '/dashboard/reports', requiresPremium: true },
            { name: 'Financials', path: '/dashboard/reports/financials', allowedRoles: ['Owner', 'Admin', 'Manager', 'Viewer'], requiresPremium: true },
        ],
    },
    {
        // People section is entirely admin/manager/viewer — User role excluded
        name: 'People',
        icon: Users,
        allowedRoles: ['Owner', 'Admin', 'Manager', 'Viewer'],
        children: [
            { name: 'Members', path: '/dashboard/people' },
            { name: 'Teams', path: '/dashboard/people/teams' },
            { name: 'Member Timeline', path: '/dashboard/member-timeline', requiresPremium: true },
        ],
    },
    {
        name: 'Settings',
        icon: Settings,
        path: '/dashboard/settings',
        allowedRoles: ['Owner', 'Admin', 'Manager', 'User', 'Viewer', 'Client'],
        children: [
            // Org-level settings — admin/owner only
            { name: 'Org Settings', path: '/dashboard/settings', allowedRoles: ['Owner', 'Admin'] },
            // Native Integrations — Premium + admin/owner only
            { name: 'Integrations', path: '/dashboard/settings/integrations', allowedRoles: ['Owner', 'Admin'], requiresPremium: true },
            // Security & 2FA is personal — all roles including User
            { name: 'Security & 2FA', path: '/dashboard/settings/security' },
            // Billing — owner only
            { name: 'Billing & Plans', path: '/dashboard/settings/billing', allowedRoles: ['Owner'] },
        ],
    },
];

/**
 * Returns whether the current pathname matches the given item path (exact or prefix for nested routes).
 */
export function matchActive(pathname: string, itemPath: string): boolean {
    if (pathname === itemPath) return true;
    if (itemPath === '/') return false;
    return pathname.startsWith(itemPath + '/');
}

/**
 * Which of a set of sibling paths is the active one, or null if none match.
 *
 * matchActive() prefix-matches so a parent stays lit on its own sub-routes.
 * That breaks down when two SIBLINGS overlap: '/dashboard/activity' is a
 * prefix of '/dashboard/activity/apps', so opening Apps & URLs lit Screenshots
 * as well. The most specific match wins.
 */
export function activeSibling(pathname: string, paths: string[]): string | null {
    let best: string | null = null;
    for (const path of paths) {
        if (!matchActive(pathname, path)) continue;
        if (best === null || path.length > best.length) best = path;
    }
    return best;
}

/**
 * Returns the display label for a given path by looking up in nav structure.
 * Used for Header page title and favorites; falls back to a formatted path segment.
 */
export function getLabelForPath(pathname: string): string {
    const normalized = pathname.replace(/\/$/, '') || '/';
    if (owlLensNav.path === normalized) return owlLensNav.name;
    for (const group of navStructure) {
        if (group.path === normalized) return group.name;
        for (const child of group.children ?? []) {
            if (child.path === normalized) return child.name;
        }
    }
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length === 0) return 'Dashboard';
    const last = parts[parts.length - 1] ?? '';
    return last.charAt(0).toUpperCase() + last.slice(1).replace(/-/g, ' ');
}
