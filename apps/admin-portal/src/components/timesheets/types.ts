export interface Session {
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
    isAggregated?: boolean;
    min_start?: string;
    max_end?: string | null;
}

export interface DailyEntry {
    date: string;
    sessions: Session[];
    totalMinutes: number;
    activeMinutes: number;
    activityPercent: number;
}

export interface MemberInfo {
    id: string;
    auth_user_id?: string;
    full_name: string;
    timezone?: string;
    idle_limit?: number | null;
}

export const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
