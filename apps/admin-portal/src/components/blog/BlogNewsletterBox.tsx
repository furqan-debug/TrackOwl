import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

interface BlogNewsletterBoxProps {
    source: string;
    compact?: boolean;
    className?: string;
}

export function BlogNewsletterBox({
    source,
    compact = false,
    className,
}: BlogNewsletterBoxProps) {
    const [email, setEmail] = useState('');
    const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = email.trim();
        if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
            setStatus('error');
            setErrorMessage('Please enter a valid work email address.');
            return;
        }

        setStatus('submitting');
        setErrorMessage(null);

        try {
            const rawKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY;
            const cleanKey = (rawKey || '').trim();
            const uuidRegex =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

            if (!cleanKey || !uuidRegex.test(cleanKey)) {
                throw new Error(
                    'Newsletter delivery is not configured in this environment yet. You can reach us at contact@trackowl.io.'
                );
            }

            const response = await fetch('https://api.web3forms.com/submit', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                body: JSON.stringify({
                    access_key: cleanKey,
                    email: trimmed,
                    subject: `TrackOwl Journal Subscription (${source})`,
                    from_name: 'TrackOwl Journal',
                    message: `New TrackOwl Journal subscriber:\n\nEmail: ${trimmed}\nSource: ${source}`,
                }),
            });

            const data = (await response.json()) as { success?: boolean; message?: string };
            if (!response.ok || !data.success) {
                throw new Error(data.message || 'Unable to subscribe right now. Please try again.');
            }

            setStatus('success');
            setEmail('');
        } catch (err) {
            setStatus('error');
            setErrorMessage(
                err instanceof Error
                    ? err.message
                    : 'Unable to subscribe right now. Please try again.'
            );
        }
    };

    return (
        <section
            aria-label="TrackOwl Journal digest signup"
            className={twMerge(
                'border-y border-slate-200 bg-[#F8FAFC]/80',
                compact ? 'py-7 px-6 sm:px-8 rounded-lg border' : 'py-10 px-6 sm:px-10',
                className
            )}
        >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="max-w-[48ch]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-1.5">
                        Workforce Operations Digest
                    </p>
                    <h3 className="font-editorial-serif text-xl sm:text-2xl font-medium tracking-[-0.015em] text-[#001338] leading-snug">
                        Practical guides on remote operations, twice a month
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                        New playbooks, timesheet benchmarks, and ethical monitoring research—no spam, unsubscribe anytime.
                    </p>
                </div>

                {status === 'success' ? (
                    <div className="inline-flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shrink-0">
                        <Check className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span>You&apos;re subscribed to the TrackOwl Journal.</span>
                    </div>
                ) : (
                    <form
                        onSubmit={handleSubmit}
                        className="w-full md:w-auto flex flex-col gap-2 shrink-0"
                        noValidate
                    >
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => {
                                    setEmail(e.target.value);
                                    if (status === 'error') {
                                        setStatus('idle');
                                        setErrorMessage(null);
                                    }
                                }}
                                placeholder="you@company.com"
                                aria-label="Work email address"
                                required
                                className="w-full sm:w-64 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#001338] placeholder:text-slate-400 focus:border-[#001338] focus:outline-none transition-colors"
                            />
                            <button
                                type="submit"
                                disabled={status === 'submitting'}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#001338] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#18315e] disabled:opacity-60 transition-colors cursor-pointer shrink-0"
                            >
                                {status === 'submitting' ? 'Subscribing...' : 'Subscribe'}
                                <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                        </div>
                        {status === 'error' && errorMessage && (
                            <p className="text-xs text-red-600 max-w-sm">{errorMessage}</p>
                        )}
                    </form>
                )}
            </div>
        </section>
    );
}
