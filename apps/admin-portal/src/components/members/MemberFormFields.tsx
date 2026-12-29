import React from 'react';
import { motion } from 'framer-motion';
import clsx from 'clsx';
import { DatePicker } from '../ui';

export function FormField({
    label,
    value,
    onChange,
    type = 'text',
    icon,
    placeholder,
    error,
    min,
    max,
    step,
    inputMode,
}: any) {
    // min only governs the spinner and form validation; a typed minus still
    // reaches state. Strip it for fields that cannot be negative.
    const blocksNegative = type === 'number' && min !== undefined && Number(min) >= 0;
    const handleChange = (raw: string) =>
        onChange(blocksNegative ? raw.replace(/-/g, '') : raw);

    return (
        <div className="space-y-2 group flex flex-col relative min-w-0">
            <label className="text-[11px] font-bold text-text-secondary transition-colors group-focus-within:text-primary tracking-[0.05em] ml-1">
                {label}
            </label>

            <div className="relative mt-auto min-w-0">
                {type === 'date' ? (
                    <DatePicker
                        value={value}
                        onChange={onChange}
                        className="w-full h-[56px] shadow-shell-sm"
                    />
                ) : (
                    <>
                        {icon && (
                            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-primary transition-colors pointer-events-none z-10">
                                {icon}
                            </div>
                        )}

                        <input
                            type={type}
                            value={value || ''}
                            onChange={(e) => handleChange(e.target.value)}
                            placeholder={placeholder}
                            min={min}
                            max={max}
                            step={step}
                            inputMode={inputMode}
                            className={clsx(
                                'w-full h-[56px] bg-surface-solid border border-border rounded-2xl text-[14px] font-bold text-text-primary outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all shadow-shell-sm placeholder:text-text-muted/40 min-w-0',
                                icon ? 'pl-12 pr-4' : 'px-4'
                            )}
                        />

                        <div className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-transparent group-focus-within:ring-primary/20 pointer-events-none transition-all" />
                    </>
                )}
            </div>

            {error && (
                <p className="text-[11px] font-bold text-rose-400 ml-1">
                    {error}
                </p>
            )}
        </div>
    );
}

/* ============================================================
   FORM SELECT
============================================================ */


/* ============================================================
   TOGGLE ROW
============================================================ */

export function ToggleRow({
    label,
    description,
    checked,
    onChange,
}: {
    label: string;
    description: string;
    checked: boolean;
    onChange: (v: boolean) => void;
}) {
    return (
        <div
            onClick={() => onChange(!checked)}
            className="flex items-center justify-between gap-4 px-4 sm:px-6 py-4 sm:py-5 bg-surface-solid border border-border/80 rounded-2xl hover:border-text-muted/30 transition-all cursor-pointer shadow-shell-sm group min-w-0"
        >
            <div className="min-w-0 flex-1">
                <p className="text-[13px] sm:text-[14px] font-bold text-text-primary transition-colors group-hover:text-primary">
                    {label}
                </p>

                <p className="text-[11px] sm:text-[12px] font-medium text-text-muted mt-1 break-words">
                    {description}
                </p>
            </div>

            <div
                className={clsx(
                    'relative w-12 h-7 rounded-full transition-colors duration-300 shrink-0 shadow-inner',
                    checked
                        ? 'bg-primary'
                        : 'bg-surface-hover border border-border'
                )}
            >
                <motion.div
                    layout
                    transition={{
                        type: 'spring',
                        stiffness: 700,
                        damping: 30,
                    }}
                    className={clsx(
                        'absolute top-[3px] w-[22px] h-[22px] bg-white rounded-full shadow-md',
                        checked ? 'left-[23px]' : 'left-[3px]'
                    )}
                />
            </div>
        </div>
    );
}

/* ============================================================
   INFO BOX
============================================================ */

export function InfoBox({
    children,
    color,
    icon,
}: {
    children: React.ReactNode;
    color: string;
    icon: React.ReactNode;
}) {
    const styles: Record<string, string> = {
        emerald:
            'bg-emerald-500/10 border-emerald-500/20 text-emerald-500',
        amber:
            'bg-amber-500/10 border-amber-500/20 text-amber-500',
        blue:
            'bg-blue-500/10 border-blue-500/20 text-blue-500',
    };

    return (
        <div
            className={clsx(
                'flex items-start gap-4 p-5 rounded-2xl border shadow-sm',
                styles[color] || styles.blue
            )}
        >
            <div className="shrink-0 mt-0.5 bg-white/10 p-2 rounded-xl backdrop-blur-sm shadow-sm">
                {icon}
            </div>

            <p className="text-[13px] leading-relaxed font-semibold">
                {children}
            </p>
        </div>
    );
}

