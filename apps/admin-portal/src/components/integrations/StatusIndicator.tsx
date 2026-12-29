import type { OrgIntegration } from '../../services/integrations.service';

export function StatusIndicator({
    status,
    enabled,
}: {
    status: OrgIntegration['last_status'];
    enabled: boolean;
}) {
    if (status === 'error') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                Error
            </span>
        );
    }
    if (enabled) {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Connected
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            Paused
        </span>
    );
}
