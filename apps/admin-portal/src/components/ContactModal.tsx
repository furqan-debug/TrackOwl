import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, Loader2, Send, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export type ContactRequestType = 'sales' | 'demo' | 'general';

export interface ContactModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialRequestType: ContactRequestType;
}

const REQUEST_TYPE_OPTIONS: { value: ContactRequestType; label: string }[] = [
    { value: 'sales', label: 'Talk to Sales' },
    { value: 'demo', label: 'Book / Schedule a Demo' },
    { value: 'general', label: 'General Inquiry' },
];

const TEAM_SIZE_OPTIONS = [
    { value: '1-5', label: '1-5 members' },
    { value: '6-15', label: '6-15 members' },
    { value: '16-50', label: '16-50 members' },
    { value: '51-200', label: '51-200 members' },
    { value: '200+', label: '200+ members' },
];

export function ContactModal({ isOpen, onClose, initialRequestType }: ContactModalProps) {
    const isOnline = useOnlineStatus();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [company, setCompany] = useState('');
    const [teamSize, setTeamSize] = useState('1-5');
    const [message, setMessage] = useState('');
    const [requestType, setRequestType] = useState<ContactRequestType>(initialRequestType);
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [requestTypeOpen, setRequestTypeOpen] = useState(false);
    const [teamSizeOpen, setTeamSizeOpen] = useState(false);

    useEffect(() => {
        setRequestType(initialRequestType);
    }, [initialRequestType]);

    // Hold the page still while the dialog is up. Without this the wheel keeps
    // scrolling the landing page behind the form.
    useEffect(() => {
        if (!isOpen) return;
        const { body, documentElement: html } = document;
        const previousBodyOverflow = body.style.overflow;
        const previousHtmlOverflow = html.style.overflow;
        const previousPadding = body.style.paddingRight;
        const scrollbarWidth = window.innerWidth - html.clientWidth;
        html.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
        return () => {
            html.style.overflow = previousHtmlOverflow;
            body.style.overflow = previousBodyOverflow;
            body.style.paddingRight = previousPadding;
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            const rawKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY;
            const cleanKey = (rawKey || '').trim();

            if (!cleanKey || cleanKey === 'YOUR_KEY_HERE') {
                throw new Error('Web3Forms Access Key is not configured. Please add the VITE_WEB3FORMS_ACCESS_KEY environment variable in your Vercel settings to enable email notifications.');
            }

            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (!uuidRegex.test(cleanKey)) {
                throw new Error('The VITE_WEB3FORMS_ACCESS_KEY you entered in Vercel is not in the correct format. It must be a 36-character UUID (e.g., 12345678-abcd-1234-abcd-123456789abc). Please make sure you copied the Access Key sent to your email (furqan@digireps.co) and not a form name or other ID.');
            }

            const response = await fetch('https://api.web3forms.com/submit', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                body: JSON.stringify({
                    access_key: cleanKey,
                    name,
                    email,
                    subject: `TrackOwl Lead - ${requestType === 'sales' ? 'Talk to Sales' : 'Schedule a Demo'}: ${name} (${company})`,
                    to: 'nash@digireps.co',
                    from_name: 'TrackOwl Contact System',
                    message: `You have received a new contact submission from TrackOwl Landing Page.
                    
Request Type: ${requestType === 'sales' ? 'Talk to Sales' : 'Schedule a Demo'}
Name: ${name}
Email: ${email}
Company: ${company}
Team Size: ${teamSize}

Message:
${message}`,
                }),
            });

            const web3Data = await response.json();

            if (!response.ok || !web3Data.success) {
                throw new Error(web3Data.message || 'Failed to submit request. Please verify VITE_WEB3FORMS_ACCESS_KEY is set.');
            }

            setSuccess(true);
        } catch (err: unknown) {
            console.error('Submission failed:', err);
            setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 pt-24 sm:pt-20 bg-black/60 backdrop-blur-sm">
            <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[90vh] text-left">
                {/* Header */}
                <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-[#001338] text-white">
                    <div>
                        <h3 className="text-xl font-bold">Contact TrackOwl</h3>
                        <p className="text-xs text-slate-300">We'll get back to you shortly</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-full transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {success ? (
                    <div className="p-8 text-center flex flex-col items-center justify-center space-y-4">
                        <div className="w-16 h-16 bg-green-50 text-green-500 rounded-full flex items-center justify-center mb-2">
                            <Check className="w-8 h-8" strokeWidth={3} />
                        </div>
                        <h4 className="text-2xl font-bold text-slate-900">Thank you!</h4>
                        <p className="text-sm text-slate-500 max-w-sm">
                            Your details have been submitted. A TrackOwl sales representative will email you at <span className="font-bold">{email}</span> shortly.
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setSuccess(false);
                                setName('');
                                setEmail('');
                                setCompany('');
                                setTeamSize('1-5');
                                setMessage('');
                                onClose();
                            }}
                            className="mt-6 px-6 py-2.5 bg-[#001338] hover:bg-[#002766] text-white text-sm font-bold rounded-xl transition-all"
                        >
                            Close
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-slate-700">
                        {error && (
                            <div className="p-3 bg-red-50 text-red-600 text-xs rounded-xl border border-red-100 font-bold">
                                {error}
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Request Type</label>
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setRequestTypeOpen(!requestTypeOpen)}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 bg-slate-50 focus:border-blue-600 outline-none flex items-center justify-between cursor-pointer"
                                >
                                    <span>{REQUEST_TYPE_OPTIONS.find((o) => o.value === requestType)?.label || 'Select request type'}</span>
                                    <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${requestTypeOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {requestTypeOpen && (
                                    <>
                                        <div className="fixed inset-0 z-40" onClick={() => setRequestTypeOpen(false)} />
                                        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 py-1.5 overflow-hidden">
                                            {REQUEST_TYPE_OPTIONS.map((opt) => (
                                                <div
                                                    key={opt.value}
                                                    onClick={() => {
                                                        setRequestType(opt.value);
                                                        setRequestTypeOpen(false);
                                                    }}
                                                    className={`px-4 py-2.5 text-sm cursor-pointer transition-colors ${requestType === opt.value
                                                            ? 'bg-blue-600 text-white font-bold'
                                                            : 'text-slate-700 hover:bg-slate-50'
                                                        }`}
                                                >
                                                    {opt.label}
                                                </div>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Full Name</label>
                                <input
                                    type="text"
                                    required
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="John Doe"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 focus:border-blue-600 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Business Email</label>
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="john@company.com"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 focus:border-blue-600 outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Company Name</label>
                                <input
                                    type="text"
                                    required
                                    value={company}
                                    onChange={(e) => setCompany(e.target.value)}
                                    placeholder="Acme Corp"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 focus:border-blue-600 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Team Size</label>
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setTeamSizeOpen(!teamSizeOpen)}
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 bg-white focus:border-blue-600 outline-none flex items-center justify-between cursor-pointer"
                                    >
                                        <span>{TEAM_SIZE_OPTIONS.find((o) => o.value === teamSize)?.label || 'Select team size'}</span>
                                        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${teamSizeOpen ? 'rotate-180' : ''}`} />
                                    </button>
                                    {teamSizeOpen && (
                                        <>
                                            <div className="fixed inset-0 z-40" onClick={() => setTeamSizeOpen(false)} />
                                            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 py-1.5 overflow-hidden">
                                                {TEAM_SIZE_OPTIONS.map((opt) => (
                                                    <div
                                                        key={opt.value}
                                                        onClick={() => {
                                                            setTeamSize(opt.value);
                                                            setTeamSizeOpen(false);
                                                        }}
                                                        className={`px-4 py-2.5 text-sm cursor-pointer transition-colors ${teamSize === opt.value
                                                                ? 'bg-blue-600 text-white font-bold'
                                                                : 'text-slate-700 hover:bg-slate-50'
                                                            }`}
                                                    >
                                                        {opt.label}
                                                    </div>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Your Message</label>
                            <textarea
                                required
                                rows={3}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="Describe what you're looking for..."
                                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 focus:border-blue-600 outline-none resize-none"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={loading || !isOnline}
                            className="w-full py-3.5 bg-[#001338] hover:bg-[#002766] text-white text-base font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2 mt-4 disabled:opacity-75"
                        >
                            {loading ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                                <>
                                    <Send className="w-4 h-4" />
                                    Submit Request
                                </>
                            )}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}
