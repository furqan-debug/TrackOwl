import {
    Calendar,
    CheckCircle2,
    Circle,
    Pencil,
    Trash2,
    User,
} from 'lucide-react';
import clsx from 'clsx';
import type { Todo } from './types';

// eslint-disable-next-line react-refresh/only-export-components
export function getInitials(nameOrEmail: string) {
    if (!nameOrEmail) {
        return '?';
    }

    const clean = nameOrEmail.includes('@')
        ? nameOrEmail.split('@')[0]
        : nameOrEmail;

    const parts = clean
        .trim()
        .split(/[\s._-]+/);

    if (parts.length >= 2) {
        return (
            parts[0].charAt(0) +
            parts[parts.length - 1].charAt(0)
        ).toUpperCase();
    }

    return clean
        .charAt(0)
        .toUpperCase();
}

/* =========================================================
   LIST ITEM
========================================================= */

export function TodoListItem({
    todo,
    onToggle,
    onEdit,
    onDelete,
    isViewer
}: {
    todo: Todo;
    onToggle: () => void;
    onEdit: () => void;
    onDelete: () => void;
    isViewer: boolean;
}) {
    const assigneeNames =
        todo.todo_assignees
            ?.map(
                a => a.members?.full_name
            )
            .filter(Boolean) as
        | string[]
        | undefined;

    return (
        <div
            className="
                py-4 sm:py-5
                px-1 sm:px-3 md:px-5 lg:px-6
                hover:bg-surface-hover/50
                transition-all
                group
                border-b border-slate-100
                last:border-0
                rounded-2xl
                min-w-0
                w-full
                max-w-full
                overflow-hidden
            "
        >
            <div className="flex items-start gap-2 sm:gap-4 min-w-0 w-full max-w-full">

                {/* Checkbox */}
                <button
                    onClick={onToggle}
                    disabled={isViewer}
                    className={clsx(
                        'shrink-0 mt-0.5 transition-all',
                        todo.status === 'Done'
                            ? 'text-emerald-500'
                            : 'text-text-muted hover:text-primary'
                    )}
                >
                    {todo.status === 'Done' ? (
                        <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                    ) : (
                        <Circle className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                    )}
                </button>

                {/* Main */}
                <div className="flex-1 min-w-0 w-0 max-w-full">

                    {/* Title + Project */}
                    <div className="flex flex-col sm:flex-row sm:items-start gap-2 min-w-0 w-full max-w-full">
                        <h4
                            className={clsx(
                                `
                                min-w-0
                                flex-1
                                max-w-full
                                text-[14px] sm:text-[15px]
                                font-bold
                                tracking-tight
                                leading-snug
                                break-words
                                whitespace-normal
                                overflow-wrap-anywhere
                                `,
                                todo.status === 'Done'
                                    ? 'text-text-muted line-through'
                                    : 'text-text-main'
                            )}
                        >
                            {todo.title}
                        </h4>

                        {todo.projects && (
                            <span
                                className="
                                    self-start
                                    max-w-full
                                    sm:max-w-[180px]
                                    shrink-0
                                    truncate
                                    px-2.5 py-1
                                    rounded-lg
                                    text-[9px] sm:text-[10px]
                                    font-bold
                                    border
                                "
                                style={{
                                    backgroundColor: `${todo.projects.color}10`,
                                    color: todo.projects.color,
                                    borderColor: `${todo.projects.color}20`
                                }}
                                title={
                                    todo.projects.name
                                }
                            >
                                {todo.projects.name}
                            </span>
                        )}
                    </div>

                    {/* Description */}
                    {todo.description && (
                        <p
                            className={clsx(
                                `
                                w-full
                                max-w-full
                                mt-2
                                text-[11px] sm:text-[12px]
                                font-medium
                                text-text-muted
                                leading-relaxed
                                line-clamp-2
                                break-words
                                whitespace-normal
                                overflow-wrap-anywhere
                                `,
                                todo.status === 'Done' &&
                                    'line-through opacity-70'
                            )}
                        >
                            {todo.description}
                        </p>
                    )}

                    {/* Metadata */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 max-w-full">

                        {/* Assignee */}
                        {assigneeNames &&
                        assigneeNames.length >
                            0 ? (
                            <div className="flex items-center gap-2 min-w-0 max-w-full">
                                <div className="flex items-center -space-x-1.5 shrink-0">
                                    {assigneeNames
                                        .slice(0, 3)
                                        .map(
                                            (
                                                name,
                                                index
                                            ) => (
                                                <div
                                                    key={
                                                        index
                                                    }
                                                    className="
                                                        inline-flex
                                                        items-center
                                                        justify-center
                                                        w-6 h-6
                                                        rounded-full
                                                        border
                                                        border-surface
                                                        bg-primary/10
                                                        text-primary
                                                        text-[10px]
                                                        font-bold
                                                        shadow-shell-sm
                                                        shrink-0
                                                    "
                                                    title={
                                                        name
                                                    }
                                                >
                                                    {getInitials(
                                                        name
                                                    )}
                                                </div>
                                            )
                                        )}

                                    {assigneeNames.length >
                                        3 && (
                                        <div className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-surface bg-slate-900 text-white text-[9px] font-bold shadow-shell-sm shrink-0">
                                            +
                                            {assigneeNames.length -
                                                3}
                                        </div>
                                    )}
                                </div>

                                <span className="text-[10px] sm:text-[11px] font-bold text-text-muted truncate max-w-[100px] sm:max-w-[160px]">
                                    {
                                        assigneeNames[0].split(
                                            ' '
                                        )[0]
                                    }

                                    {assigneeNames.length >
                                        1
                                        ? ` +${
                                              assigneeNames.length -
                                              1
                                          }`
                                        : ''}
                                </span>
                            </div>
                        ) : todo.members?.full_name ? (
                            <div className="flex items-center gap-2 min-w-0">
                                <div className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-surface bg-primary/10 text-primary text-[10px] font-bold shadow-shell-sm shrink-0">
                                    {getInitials(
                                        todo.members
                                            .full_name
                                    )}
                                </div>

                                <span className="text-[10px] sm:text-[11px] font-bold text-text-muted truncate max-w-[100px]">
                                    {
                                        todo.members.full_name.split(
                                            ' '
                                        )[0]
                                    }
                                </span>
                            </div>
                        ) : null}

                        {/* Due date */}
                        {todo.due_date && (
                            <div
                                className={clsx(
                                    `
                                    inline-flex
                                    items-center
                                    gap-1.5
                                    px-2 py-1
                                    rounded-lg
                                    border
                                    text-[10px] sm:text-[11px]
                                    font-semibold
                                    shrink-0
                                    `,
                                    new Date(
                                        todo.due_date
                                    ) < new Date() &&
                                        todo.status !==
                                            'Done'
                                        ? 'bg-rose-50 border-rose-100 text-rose-500'
                                        : 'bg-surface border-border text-text-muted'
                                )}
                            >
                                <Calendar className="w-3 h-3 shrink-0" />

                                {new Date(
                                    todo.due_date
                                ).toLocaleDateString(
                                    undefined,
                                    {
                                        month: 'short',
                                        day: 'numeric'
                                    }
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-0.5 shrink-0">
                    <button
                        type="button"
                        onClick={onEdit}
                        title="Edit task"
                        aria-label="Edit task"
                        className="w-9 h-9 shrink-0 rounded-lg bg-surface-hover border border-border text-text-main hover:text-primary hover:border-primary/40 transition-colors inline-flex items-center justify-center"
                    >
                        <Pencil className="w-4 h-4" strokeWidth={2} />
                    </button>

                    <button
                        type="button"
                        onClick={() => !isViewer && onDelete()}
                        disabled={isViewer}
                        title="Delete task"
                        aria-label="Delete task"
                        /* rose-50 was a light-mode wash that lit the whole
                           button near-white on the dark card; a tint of the
                           colour works either way. */
                        className="w-9 h-9 shrink-0 rounded-lg bg-surface-hover border border-border text-text-main hover:text-rose-500 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors inline-flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none"
                    >
                        <Trash2 className="w-4 h-4" strokeWidth={2} />
                    </button>
                </div>
            </div>
        </div>
    );
}

/* =========================================================
   GRID ITEM
========================================================= */

export function TodoGridItem({
    todo,
    onToggle,
    onEdit,
    onDelete,
    isViewer
}: {
    todo: Todo;
    onToggle: () => void;
    onEdit: () => void;
    onDelete: () => void;
    isViewer: boolean;
}) {
    const assigneeNames =
        todo.todo_assignees
            ?.map(
                a => a.members?.full_name
            )
            .filter(Boolean) as
        | string[]
        | undefined;

    return (
        <div
            className="
                bg-surface
                border border-border
                rounded-2xl
                p-4 sm:p-5 lg:p-6
                hover:shadow-elevated
                hover:border-primary/20
                transition-all
                group
                flex flex-col
                h-full
                relative
                overflow-hidden
                min-w-0
                max-w-full
            "
        >
            <div className="flex justify-between items-start gap-3 mb-4 min-w-0">
                {todo.projects ? (
                    <span
                        className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold border truncate max-w-[75%]"
                        style={{
                            backgroundColor: `${todo.projects.color}10`,
                            color: todo.projects.color,
                            borderColor: `${todo.projects.color}20`
                        }}
                    >
                        {todo.projects.name}
                    </span>
                ) : (
                    <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-surface-hover text-text-muted border border-border">
                        Sandbox
                    </span>
                )}

                <button
                    onClick={onToggle}
                    disabled={isViewer}
                    className={clsx(
                        'transition-all shrink-0',
                        todo.status === 'Done'
                            ? 'text-emerald-500'
                            : 'text-text-muted hover:text-primary'
                    )}
                >
                    {todo.status === 'Done' ? (
                        <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                    ) : (
                        <Circle className="w-5 h-5 stroke-[2.5]" />
                    )}
                </button>
            </div>

            <button
                onClick={onEdit}
                className={clsx(
                    `
                    text-base
                    font-bold
                    mb-3
                    tracking-tight
                    text-left
                    leading-tight
                    hover:text-primary
                    transition-all
                    break-words
                    whitespace-normal
                    overflow-wrap-anywhere
                    max-w-full
                    `,
                    todo.status === 'Done'
                        ? 'text-text-muted line-through'
                        : 'text-text-main'
                )}
            >
                {todo.title}
            </button>

            {todo.description && (
                <p
                    className={clsx(
                        `
                        text-[12px]
                        font-medium
                        text-text-muted
                        mb-4
                        line-clamp-3
                        leading-relaxed
                        break-words
                        overflow-wrap-anywhere
                        `,
                        todo.status === 'Done' &&
                            'line-through opacity-70'
                    )}
                >
                    {todo.description}
                </p>
            )}

            <div className="mt-auto pt-4 border-t border-border flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    {assigneeNames &&
                    assigneeNames.length > 0 ? (
                        <div className="flex items-center -space-x-1.5 overflow-hidden shrink-0">
                            {assigneeNames
                                .slice(0, 3)
                                .map(
                                    (
                                        name,
                                        index
                                    ) => (
                                        <div
                                            key={
                                                index
                                            }
                                            className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-surface bg-primary/10 text-primary text-[10px] font-bold shadow-shell-sm shrink-0"
                                            title={
                                                name
                                            }
                                        >
                                            {getInitials(
                                                name
                                            )}
                                        </div>
                                    )
                                )}

                            {assigneeNames.length >
                                3 && (
                                <div
                                    className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-surface bg-slate-900 text-white text-[9px] font-bold shadow-shell-sm"
                                    title={assigneeNames
                                        .slice(
                                            3
                                        )
                                        .join(
                                            ', '
                                        )}
                                >
                                    +
                                    {assigneeNames.length -
                                        3}
                                </div>
                            )}
                        </div>
                    ) : todo.members?.full_name ? (
                        <div className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-surface bg-primary/10 text-primary text-[10px] font-bold shadow-shell-sm shrink-0">
                            {getInitials(
                                todo.members.full_name
                            )}
                        </div>
                    ) : (
                        <div className="w-6 h-6 rounded-full bg-main flex items-center justify-center shrink-0">
                            <User className="w-3 h-3 text-text-muted" />
                        </div>
                    )}

                    <span className="text-[11px] font-bold text-text-muted truncate max-w-[100px] sm:max-w-[140px]">
                        {assigneeNames &&
                        assigneeNames.length > 0
                            ? `${assigneeNames[0].split(' ')[0]}${
                                  assigneeNames.length >
                                  1
                                      ? ` +${
                                            assigneeNames.length -
                                            1
                                        }`
                                      : ''
                              }`
                            : todo.members?.full_name?.split(
                                  ' '
                              )[0] ||
                              'Unassigned'}
                    </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {todo.due_date && (
                        <div
                            className={clsx(
                                'flex items-center gap-1 text-[10px] font-bold text-text-muted',
                                new Date(
                                    todo.due_date
                                ) <
                                    new Date() &&
                                    todo.status !==
                                        'Done' &&
                                    'text-rose-500 bg-rose-50 px-1.5 py-0.5 rounded-md border border-rose-100'
                            )}
                        >
                            <Calendar className="w-3 h-3" />

                            {new Date(
                                todo.due_date
                            ).toLocaleDateString(
                                undefined,
                                {
                                    month: 'short',
                                    day: 'numeric'
                                }
                            )}
                        </div>
                    )}

                    <button
                        onClick={() =>
                            !isViewer &&
                            onDelete()
                        }
                        className="
                            opacity-0
                            group-hover:opacity-100
                            p-1.5
                            text-text-muted
                            hover:text-rose-600
                            hover:bg-rose-50
                            rounded-lg
                            transition-all
                        "
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {todo.status === 'Done' && (
                <div className="absolute top-0 right-0 w-12 h-12 bg-emerald-500/5 [clip-path:polygon(100%_0,0_0,100%_100%)]" />
            )}
        </div>
    );
}

