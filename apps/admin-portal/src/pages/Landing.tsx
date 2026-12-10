import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useInView } from 'framer-motion';
import {
    Check,
    Monitor,
    TrendingUp,
    Globe,
    Users,
    Shield,
    Eye,
    ChevronDown,
    ArrowRight,
    Download,
    ArrowUp,
    Laptop,
    X,
    Send,
    Loader2,
    Timer,
    Radar,
    House,
    UserSearch,
    UserPlus,
    Code,
    Headset,
    CalendarClock,
    Building2,
    Handshake,
    Megaphone,
    PenTool,
    ShoppingBag,
    LineChart,
    ClipboardList,
    ShieldCheck,
    HeartHandshake,
    type LucideIcon
} from 'lucide-react';
import { WindowsLogo, AppleLogo, LinuxLogo } from '../components/ui/BrandLogos';
import { twMerge } from 'tailwind-merge';

import HeaderLogo from '../assets/branding/header-2.svg';
import HeroDashboard from '../assets/branding/hero-dashboard.webp';
import ShowcaseLaptop from '../assets/branding/showcase-laptop.webp';
import ShowcaseOwl from '../assets/branding/icon.png';
import { Footer } from '../components/Footer';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface ContactModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialRequestType: 'sales' | 'demo' | 'general';
}

export function ContactModal({ isOpen, onClose, initialRequestType }: ContactModalProps) {
    const isOnline = useOnlineStatus();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [company, setCompany] = useState('');
    const [teamSize, setTeamSize] = useState('1-5');
    const [message, setMessage] = useState('');
    const [requestType, setRequestType] = useState(initialRequestType);
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [requestTypeOpen, setRequestTypeOpen] = useState(false);
    const [teamSizeOpen, setTeamSizeOpen] = useState(false);

    const requestTypeOptions = [
        { value: 'sales', label: 'Talk to Sales' },
        { value: 'demo', label: 'Book / Schedule a Demo' },
        { value: 'general', label: 'General Inquiry' }
    ];

    const teamSizeOptions = [
        { value: '1-5', label: '1-5 members' },
        { value: '6-15', label: '6-15 members' },
        { value: '16-50', label: '16-50 members' },
        { value: '51-200', label: '51-200 members' },
        { value: '200+', label: '200+ members' }
    ];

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
        // Swap the scrollbar for padding of the same width, or the page shifts
        // sideways the moment it disappears.
        const scrollbarWidth = window.innerWidth - html.clientWidth;
        // html is the scrolling element here, so hiding body's overflow alone
        // leaves the page scrollable.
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

            if (!cleanKey || cleanKey === "YOUR_KEY_HERE" || cleanKey === "") {
                throw new Error("Web3Forms Access Key is not configured. Please add the VITE_WEB3FORMS_ACCESS_KEY environment variable in your Vercel settings to enable email notifications.");
            }

            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (!uuidRegex.test(cleanKey)) {
                throw new Error("The VITE_WEB3FORMS_ACCESS_KEY you entered in Vercel is not in the correct format. It must be a 36-character UUID (e.g., 12345678-abcd-1234-abcd-123456789abc). Please make sure you copied the Access Key sent to your email (furqan@digireps.co) and not a form name or other ID.");
            }

            const response = await fetch("https://api.web3forms.com/submit", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Accept: "application/json"
                },
                body: JSON.stringify({
                    access_key: cleanKey,
                    name: name,
                    email: email,
                    subject: `TrackOwl Lead - ${requestType === 'sales' ? 'Talk to Sales' : 'Schedule a Demo'}: ${name} (${company})`,
                    to: "nash@digireps.co",
                    from_name: "TrackOwl Contact System",
                    message: `You have received a new contact submission from TrackOwl Landing Page.
                    
Request Type: ${requestType === 'sales' ? 'Talk to Sales' : 'Schedule a Demo'}
Name: ${name}
Email: ${email}
Company: ${company}
Team Size: ${teamSize}

Message:
${message}`
                })
            });

            const web3Data = await response.json();
            console.log("Web3Forms Submission status:", web3Data);

            if (!response.ok || !web3Data.success) {
                throw new Error(web3Data.message || "Failed to submit request. Please verify VITE_WEB3FORMS_ACCESS_KEY is set.");
            }

            setSuccess(true);
        } catch (err: any) {
            console.error("Submission failed:", err);
            setError(err.message || "Something went wrong. Please try again.");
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
                                    <span>{requestTypeOptions.find(o => o.value === requestType)?.label || 'Select request type'}</span>
                                    <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${requestTypeOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {requestTypeOpen && (
                                    <>
                                        <div className="fixed inset-0 z-40" onClick={() => setRequestTypeOpen(false)} />
                                        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 py-1.5 overflow-hidden">
                                            {requestTypeOptions.map((opt) => (
                                                <div
                                                    key={opt.value}
                                                    onClick={() => {
                                                        setRequestType(opt.value as any);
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
                                        <span>{teamSizeOptions.find(o => o.value === teamSize)?.label || 'Select team size'}</span>
                                        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${teamSizeOpen ? 'rotate-180' : ''}`} />
                                    </button>
                                    {teamSizeOpen && (
                                        <>
                                            <div className="fixed inset-0 z-40" onClick={() => setTeamSizeOpen(false)} />
                                            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 py-1.5 overflow-hidden">
                                                {teamSizeOptions.map((opt) => (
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

/** Seconds each testimonial holds before the next one slides in. */
const QUOTE_INTERVAL = 7;

/** Counts up from 0 to `to` once the metric bar fades in. */
function CountUp({ to, start = true, decimals = 1, suffix = '', delay = 0, duration = 1.4 }: { to: number; start?: boolean; decimals?: number; suffix?: string; delay?: number; duration?: number }) {
    const [value, setValue] = useState(0);

    useEffect(() => {
        if (!start) return;
        let frame = 0;
        let started: number | null = null;
        const step = (ts: number) => {
            if (started === null) started = ts;
            const p = Math.min((ts - started) / (duration * 1000), 1);
            setValue(to * (1 - Math.pow(1 - p, 3)));
            if (p < 1) frame = requestAnimationFrame(step);
        };
        const timer = window.setTimeout(() => { frame = requestAnimationFrame(step); }, delay * 1000);
        return () => { window.clearTimeout(timer); cancelAnimationFrame(frame); };
    }, [to, start, delay, duration]);

    return <>{value.toFixed(decimals)}{suffix}</>;
}

/** Trending-up icon that draws itself from the starting dot upward. */
function TrendLine({ className, start = true, delay = 0 }: { className?: string; start?: boolean; delay?: number }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
            <motion.circle
                cx="2" cy="17" r="1.8" fill="currentColor" stroke="none"
                initial={{ opacity: 0, scale: 0 }}
                animate={start ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0 }}
                transition={{ duration: 0.3, delay }}
            />
            <motion.polyline
                points="2 17 8.5 10.5 13.5 15.5 22 7"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: start ? 1 : 0 }}
                transition={{ duration: 1.4, delay: delay + 0.3, ease: 'easeInOut' }}
            />
            <motion.polyline
                points="16 7 22 7 22 13"
                initial={{ opacity: 0 }}
                animate={{ opacity: start ? 1 : 0 }}
                transition={{ duration: 0.3, delay: delay + 1.6 }}
            />
        </svg>
    );
}

export function Landing() {
    const navigate = useNavigate();
    const [isScrolled, setIsScrolled] = useState(false);
    const [activeFaq, setActiveFaq] = useState<number | null>(null);
    const [recommendedOS, setRecommendedOS] = useState<'windows' | 'mac-silicon' | 'mac-intel' | 'linux' | null>(null);
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [isContactOpen, setIsContactOpen] = useState(false);
    const [contactType, setContactType] = useState<'sales' | 'demo' | 'general'>('sales');

    useEffect(() => {
        const detectOS = async () => {
            try {
                const ua = navigator.userAgent.toLowerCase();
                if (ua.includes('win')) {
                    setRecommendedOS('windows');
                } else if (ua.includes('linux') || ua.includes('x11')) {
                    setRecommendedOS('linux');
                } else if (ua.includes('mac')) {
                    if ('userAgentData' in navigator && typeof (navigator as any).userAgentData.getHighEntropyValues === 'function') {
                        const values = await (navigator as any).userAgentData.getHighEntropyValues(['architecture']);
                        if (values.architecture === 'arm') {
                            setRecommendedOS('mac-silicon');
                            return;
                        } else if (values.architecture === 'x86') {
                            setRecommendedOS('mac-intel');
                            return;
                        }
                    }

                    // Fallback for Safari/Firefox using WebGL Texture Compression support
                    // Apple Silicon GPUs (M1/M2/M3) share iOS architecture and support ASTC/ETC/PVRTC.
                    // Intel/AMD desktop GPUs on Macs do NOT support these mobile compression formats.
                    try {
                        const canvas = document.createElement('canvas');
                        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
                        if (gl) {
                            const extensions = (gl as WebGLRenderingContext).getSupportedExtensions();
                            if (extensions) {
                                const isAppleSilicon = extensions.includes('WEBGL_compressed_texture_astc') ||
                                    extensions.includes('WEBGL_compressed_texture_etc') ||
                                    extensions.includes('WEBKIT_WEBGL_compressed_texture_pvrtc');

                                if (isAppleSilicon) {
                                    setRecommendedOS('mac-silicon');
                                    return;
                                } else {
                                    setRecommendedOS('mac-intel');
                                    return;
                                }
                            }
                        }
                    } catch (webglErr) {
                        console.warn('WebGL detection failed', webglErr);
                    }

                    // Ultimate fallback: Just recommend Mac broadly, but don't explicitly recommend Silicon on Intel
                    // We'll leave it empty to avoid false positives, or just suggest Intel since Rosetta runs Intel apps on Silicon, but Silicon apps won't run on Intel.
                    // Actually, let's just not show the badge if we are totally unsure.
                    setRecommendedOS(null);
                }
            } catch (e) {
                console.warn('OS detection failed', e);
            }
        };
        detectOS();
    }, []);

    useEffect(() => {
        if (window.location.hash) {
            const target = document.getElementById(window.location.hash.slice(1));
            if (target) {
                target.scrollIntoView({ behavior: 'smooth' });
            }
        }
    }, []);

    useEffect(() => {
        const handleScroll = () => {
            setIsScrolled(window.scrollY > 20);
            setShowScrollTop(window.scrollY > 400);
        };
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const headlineSlides = ["modern teams", "remote work", "agencies", "enterprises"];
    const [currentSlide, setCurrentSlide] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            setCurrentSlide((prev) => (prev + 1) % headlineSlides.length);
        }, 3000);
        return () => clearInterval(interval);
    }, [headlineSlides.length]);

    const metricsRef = useRef<HTMLDivElement>(null);
    // The bar animates the first time it is scrolled into view, not on page load.
    const metricsInView = useInView(metricsRef, { once: true, amount: 0.5 });

    const quotesRef = useRef<HTMLDivElement>(null);
    const quotesInView = useInView(quotesRef, { once: true, amount: 0.3 });
    const [activeQuote, setActiveQuote] = useState(0);
    const [quotesPaused, setQuotesPaused] = useState(false);

    // Quotes advance on their own, and hold while the reader is hovering them.
    useEffect(() => {
        if (quotesPaused || !quotesInView) return;
        const interval = setInterval(() => {
            setActiveQuote((prev) => (prev + 1) % testimonials.length);
        }, QUOTE_INTERVAL * 1000);
        return () => clearInterval(interval);
    }, [quotesPaused, quotesInView]);

    const stepsRef = useRef<HTMLDivElement>(null);
    const stepsInView = useInView(stepsRef, { once: true, amount: 0.15 });

    const industriesRef = useRef<HTMLDivElement>(null);
    const industriesInView = useInView(industriesRef, { once: true, amount: 0.2 });

    const featuresRef = useRef<HTMLDivElement>(null);
    const featuresInView = useInView(featuresRef, { once: true, amount: 0.2 });

    const metrics: { title: string; subtitle: string; icon: LucideIcon; color: string; countTo?: number }[] = [
        { title: '99.9%', subtitle: 'Platform uptime', icon: TrendingUp, color: 'text-green-500', countTo: 99.9 },
        { title: 'Real-time', subtitle: 'Workforce insights', icon: Eye, color: 'text-blue-500' },
        { title: 'Enterprise-grade', subtitle: 'Security', icon: Shield, color: 'text-blue-600' },
        { title: 'Ethical &', subtitle: 'Transparent tracking', icon: Users, color: 'text-blue-500' }
    ];

    // One brand-consistent icon treatment: navy tile, gold glyph, inverting on hover.
    const features = [
        {
            title: 'Smart time tracking',
            desc: 'Automatically track work hours, productivity trends, and active sessions with precision.',
            icon: Timer
        },
        {
            title: 'Workforce visibility',
            desc: 'Gain real-time operational visibility across remote and distributed teams.',
            icon: Radar
        },
        {
            title: 'Productivity analytics',
            desc: 'Transform workforce data into actionable insights with detailed reports and dashboards.',
            icon: LineChart
        },
        {
            title: 'Team activity reports',
            desc: 'Review productivity patterns, attendance, and operational performance in one place.',
            icon: ClipboardList
        },
        {
            title: 'Enterprise security',
            desc: 'Built with enterprise-grade infrastructure, encryption, and secure access controls.',
            icon: ShieldCheck
        },
        {
            title: 'Ethical monitoring',
            desc: 'Transparent, consent-based tracking built around trust and accountability.',
            icon: HeartHandshake
        }
    ];

    // Blue-family treatment, deliberately distinct from the navy/gold feature tiles.
    const industries = [
        { name: 'Remote teams', icon: House },
        { name: 'Staffing agencies', icon: UserSearch },
        { name: 'Software houses', icon: Code },
        { name: 'Customer support teams', icon: Headset },
        { name: 'Virtual assistants', icon: CalendarClock },
        { name: 'Enterprise operations', icon: Building2 },
        { name: 'Distributed workforces', icon: Globe },
        { name: 'Consulting firms', icon: Handshake },
        { name: 'Marketing agencies', icon: Megaphone },
        { name: 'Design studios', icon: PenTool },
        { name: 'Freelancers & Contractors', icon: Laptop },
        { name: 'E-commerce teams', icon: ShoppingBag }
    ];

    const steps = [
        { num: 1, title: 'Create your admin account', desc: 'Set up your TrackOwl™ workspace with secure, free admin account creation and enterprise-ready onboarding.', icon: UserPlus },
        { num: 2, title: 'Create your organization', desc: 'Configure your organization structure, workforce settings, operational policies, and tracking preferences.', icon: Building2 },
        { num: 3, title: 'Invite your team members', desc: 'Easily invite employees, contractors, and remote staff to join your organization\'s workspace.', icon: Send },
        { num: 4, title: 'Install TrackOwl™', desc: 'Deploy the TrackOwl™ desktop application with secure, consent-based workforce tracking.', icon: Download },
        { num: 5, title: 'Monitor operations', desc: 'Track productivity, attendance, app usage, screenshots, and workforce activity in real time through a centralized dashboard.', icon: Monitor },
        { num: 6, title: 'Optimize performance', desc: 'Use analytics, reports, and operational insights to improve accountability, efficiency, and team performance.', icon: TrendingUp }
    ];

    const testimonials = [
        {
            quote: "TrackOwl™ gave us complete operational visibility across our remote workforce without creating a culture of micromanagement.",
            author: "Operations Director",
            role: "Remote BPO",
            avatar: "https://i.pravatar.cc/160?img=10",
            highlight: "Visibility without micromanagement"
        },
        {
            quote: "The analytics and reporting capabilities helped us identify inefficiencies we never noticed before.",
            author: "Founder",
            role: "Digital Agency",
            avatar: "https://i.pravatar.cc/160?img=11",
            highlight: "Inefficiencies we never noticed"
        },
        {
            quote: "Clean interface, powerful insights, and enterprise-level reliability.",
            author: "Workforce Manager",
            role: "Distributed Team",
            avatar: "https://i.pravatar.cc/160?img=12",
            highlight: "Enterprise-level reliability"
        }
    ];

    const faqs = [
        {
            q: "Does TrackOwl™ monitor employees secretly?",
            a: "No. TrackOwl™ is designed around ethical and transparent workforce visibility with consent-based tracking."
        },
        {
            q: "Is TrackOwl™ suitable for enterprise organizations?",
            a: "Yes. TrackOwl™ is built for scalability, operational reliability, and enterprise workforce management."
        },
        {
            q: "Is workforce data secure?",
            a: "Yes. We implement enterprise-grade security measures, encryption, and role-based access controls."
        },
        {
            q: "Does TrackOwl™ support remote teams?",
            a: "Absolutely. TrackOwl™ was specifically built for remote, hybrid, and distributed workforces."
        },
        {
            q: "Can employees access their own activity data?",
            a: "Yes. Users can access information associated with their own accounts."
        },
        {
            q: "Which platforms does the desktop app support?",
            a: "The TrackOwl™ desktop app runs on Windows 10 and 11 (64-bit) and macOS 11.0 (Big Sur) or later, with separate builds for Apple Silicon and Intel processors."
        }
    ];

    return (
        <div className="min-h-screen bg-slate-50 font-sans text-slate-900 selection:bg-blue-500/20 selection:text-blue-900 overflow-x-hidden relative">

            {/* Navigation */}
            <header className={twMerge(
                "fixed top-0 left-0 right-0 z-[100] transition-all duration-500",
                isScrolled
                    ? "bg-[#001338]/95 backdrop-blur-xl border-b border-white/10 py-2 sm:py-3 shadow-2xl"
                    : "bg-transparent border-transparent py-3 sm:py-5"
            )}>
                <nav className="mx-auto flex max-w-[1560px] 2xl:max-w-[1680px] h-16 sm:h-20 items-center justify-between px-6 sm:px-8 lg:px-12 xl:px-16 relative">
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex items-center gap-3 cursor-pointer group"
                        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    >
                        <img src={HeaderLogo} alt="TrackOwl" className="h-9 sm:h-11 xl:h-12 object-contain drop-shadow-[0_0_15px_rgba(250,204,21,0.5)] group-hover:scale-105 transition-transform" />
                    </motion.div>

                    <div className="hidden xl:flex items-center gap-8 2xl:gap-10">
                        <a href="#features" className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all">Features</a>
                        <a href="#showcase" className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all">Solutions</a>
                        <a href="#industries" className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all">Industries</a>
                        <a href="#how-it-works" className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all">How it works</a>
                        <a href="#pricing" className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all">Pricing</a>
                        <a href="#faq" className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all">FAQs</a>
                    </div>

                    <div className="flex items-center gap-3 sm:gap-7">
                        <a
                            href="#download"
                            className="hidden lg:flex items-center gap-2 text-[15px] font-semibold text-slate-200 hover:text-white transition-colors"
                        >
                            <Download className="w-4 h-4" /> Download
                        </a>
                        <button
                            onClick={() => navigate('/login')}
                            className="shrink-0 whitespace-nowrap rounded-full border border-white/20 px-4 py-2 text-[14px] sm:text-[15px] font-semibold text-slate-200 hover:text-white hover:border-white/40 cursor-pointer transition-colors sm:border-0 sm:px-0 sm:py-0"
                        >
                            Log in
                        </button>
                        <button
                            onClick={() => navigate('/signup')}
                            className="group relative overflow-hidden px-6 sm:px-7 py-2.5 sm:py-3 bg-[#facc15] text-[#001338] text-[15px] sm:text-base font-bold rounded-full shadow-[0_4px_14px_rgba(250,204,21,0.4)] cursor-pointer transition-all hover:scale-105 active:scale-95"
                        >
                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#eab308' }}><i /></span>
                            <span className="relative z-10 transition-colors duration-300 delay-700">Start free trial</span>
                        </button>
                    </div>
                </nav>
            </header>

            <main className="relative z-10">
                {/* HERO SECTION - DARK NAVY */}
                <section className="bg-[#001338] relative pt-28 sm:pt-32 lg:pt-36 xl:pt-36 pb-20 sm:pb-24 lg:pb-32 overflow-hidden">
                    {/* Background glowing effects */}
                    <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-[#002766] blur-[150px] rounded-full pointer-events-none" />
                    <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/20 blur-[150px] rounded-full pointer-events-none" />

                    <div className="mx-auto max-w-[1560px] 2xl:max-w-[1680px] px-6 sm:px-8 lg:px-12 xl:px-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 xl:gap-14 items-center relative z-10 w-full">

                        {/* Hero Text Content */}
                        <div className="col-span-1 lg:col-span-5 xl:col-span-5 flex flex-col items-start text-left w-full min-w-0">
                            <motion.div
                                initial={{ opacity: 0, y: -10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#facc15]/10 border border-[#facc15]/25 text-xs sm:text-[13px] font-semibold text-[#facc15] mb-6 shadow-[0_0_15px_rgba(250,204,21,0.08)] backdrop-blur-sm tracking-wide"
                            >
                                
                                <span>#1 Workforce Analytics Platform</span>
                            </motion.div>

                            <motion.h1
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.1 }}
                                className="text-4xl sm:text-5xl lg:text-[56px] xl:text-[68px] 2xl:text-[76px] font-extrabold tracking-tight leading-[1.08] text-white mb-8 sm:mb-10"
                            >
                                Time tracking<br />built for<br />
                                <span className="text-[#facc15] block mt-1.5 sm:mt-2 min-h-[52px] sm:min-h-[64px] lg:min-h-[74px] xl:min-h-[88px] 2xl:min-h-[98px]">
                                    <AnimatePresence mode="wait">
                                        <motion.span
                                            key={currentSlide}
                                            initial={{ y: 20, opacity: 0 }}
                                            animate={{ y: 0, opacity: 1 }}
                                            exit={{ y: -20, opacity: 0 }}
                                            transition={{ duration: 0.4, ease: "easeOut" }}
                                            className="block"
                                        >
                                            {headlineSlides[currentSlide]}
                                        </motion.span>
                                    </AnimatePresence>
                                </span>
                            </motion.h1>

                            <motion.p
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.2 }}
                                className="text-base sm:text-lg xl:text-[19px] text-slate-300/90 leading-relaxed mb-8 max-w-xl font-normal tracking-wide"
                            >
                                TrackOwl™ helps businesses monitor productivity, track work hours, and gain real-time workforce visibility, without micromanagement.<br /><br />
                                Built for remote, hybrid, and distributed teams that need operational clarity at scale.
                            </motion.p>

                            <motion.div
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.3 }}
                                className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto mb-8"
                            >
                                <button
                                    onClick={() => navigate('/signup')}
                                    className="group relative overflow-hidden w-full sm:w-auto px-8 sm:px-9 py-3.5 sm:py-4 bg-[#facc15] text-[#001338] text-base font-bold rounded-full shadow-[0_4px_14px_rgba(250,204,21,0.25)] transition-all hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#eab308' }}><i /></span>
                                    <span className="relative z-10 transition-colors duration-300 delay-700">Start free trial</span>
                                    <ArrowRight className="relative z-10 w-5 h-5 group-hover:translate-x-1 transition-transform" />
                                </button>
                                <button
                                    onClick={() => { setContactType('demo'); setIsContactOpen(true); }}
                                    className="group relative overflow-hidden w-full sm:w-auto px-8 sm:px-9 py-3.5 sm:py-4 bg-transparent border-2 border-white/20 hover:border-white/40 text-white text-base font-bold rounded-full transition-all active:scale-95 flex items-center justify-center cursor-pointer">
                                    <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: 'rgba(255,255,255,0.16)' }}><i /></span>
                                    <span className="relative z-10">Book a demo</span>
                                </button>
                            </motion.div>

                            {/* Trust Line */}
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ delay: 0.5 }}
                                className="flex items-start sm:items-center gap-3 text-slate-300 text-sm font-medium"
                            >
                                <div className="w-6 h-6 rounded-full bg-green-500/20 flex items-center justify-center shrink-0">
                                    <Check className="w-4 h-4 text-green-400" />
                                </div>
                                Trusted by remote teams, agencies, and modern enterprises worldwide.
                            </motion.div>
                        </div>

                        {/* Hero Dashboard Mockup Container */}
                        <div className="col-span-1 lg:col-span-7 xl:col-span-7 relative z-20 mt-8 lg:mt-5 w-full min-w-0 flex justify-center lg:justify-end">
                            {/* Hover scale lives on its own wrapper so it never inherits the entrance delay. */}
                            <motion.div
                                whileHover={{ scale: 1.02 }}
                                transition={{ type: 'spring', stiffness: 220, damping: 22 }}
                                className="will-change-transform w-full"
                            >
                                <motion.div
                                    initial={{ opacity: 0, y: 40, rotateY: 8 }}
                                    animate={{ opacity: 1, y: 0, rotateY: 0 }}
                                    transition={{ duration: 0.8, delay: 0.4 }}
                                >
                    
                                    {/* Mockup Content (Simulated Dashboard) */}
                                    <img src={HeroDashboard} alt="Dashboard Preview" loading="lazy" decoding="async" />
                                </motion.div>
                            </motion.div>
                        </div>
                    </div>
                </section>

                {/* HERO METRICS OVERLAP */}
                <div ref={metricsRef} className="relative z-30 mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12 -mt-10 sm:-mt-12 lg:-mt-14 mb-16 lg:mb-24">
                    <div className="bg-white rounded-3xl md:rounded-full shadow-[0_12px_40px_rgba(0,0,0,0.08)] py-6 md:py-7 px-8 md:px-12 flex flex-col md:flex-row items-center justify-between border border-slate-100">
                        {metrics.map((m, i) => {
                            const Icon = m.icon;
                            const appear = 0.15 + i * 0.35;
                            return (
                                <motion.div
                                    key={i}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: metricsInView ? 1 : 0 }}
                                    transition={{ duration: 0.5, delay: appear, ease: 'easeOut' }}
                                    className="flex items-center gap-3.5 w-full md:w-auto justify-start py-3.5 md:py-0 border-b md:border-b-0 md:border-r border-slate-100 last:border-0 px-4 xl:px-6"
                                >
                                    <div className={`p-2.5 rounded-xl bg-slate-50 ${m.color}`}>
                                        {m.countTo !== undefined
                                            ? <TrendLine className="w-6 h-6" start={metricsInView} delay={appear + 0.2} />
                                            : <Icon
                                                className={`w-6 h-6 ${metricsInView ? 'metric-icon-draw' : 'opacity-0'}`}
                                                strokeWidth={2.5}
                                                style={{ '--draw-delay': `${appear + 0.2}s` } as CSSProperties}
                                            />}
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-lg xl:text-xl font-black text-slate-900 leading-tight tabular-nums">
                                            {m.countTo !== undefined
                                                ? <CountUp to={m.countTo} start={metricsInView} suffix="%" delay={appear + 0.2} duration={1.7} />
                                                : m.title}
                                        </span>
                                        <span className="text-xs sm:text-sm font-semibold text-slate-500 leading-tight">{m.subtitle}</span>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                </div>

                {/* FEATURES SECTION */}
                <section id="features" className="py-20 lg:py-28 bg-slate-50">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12">
                        <div className="text-center max-w-3xl mx-auto mb-16 lg:mb-20">
                            <h2 className="text-[#facc15] text-sm sm:text-base font-black tracking-wider uppercase mb-3">Powerful features</h2>
                            <h3 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#001b4d] mb-4">Powerful workforce intelligence</h3>
                            <p className="text-lg sm:text-xl font-medium text-slate-500">Everything you need to track, monitor, and optimize your team performance.</p>
                        </div>

                        <div ref={featuresRef} className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 w-full">
                            {features.map((f, i) => {
                                const Icon = f.icon;
                                const row = Math.floor(i / 2);
                                const fromX = i % 2 === 0 ? -24 : 24;
                                return (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, x: fromX }}
                                        animate={featuresInView ? { opacity: 1, x: 0 } : { opacity: 0, x: fromX }}
                                        transition={{ duration: 0.9, delay: row * 0.18, ease: [0.22, 1, 0.36, 1] }}
                                        // The lift goes through framer, not a Tailwind hover: the entrance animates
                                        // `x` on this same element, and a CSS transform would fight it.
                                        whileHover={{ y: -4 }}
                                        className="group p-7 sm:p-8 lg:p-9 rounded-[1.75rem] bg-white border border-slate-100 shadow-sm hover:shadow-[0_16px_34px_-20px_rgba(0,27,77,0.55)] hover:border-[#facc15]/40 transition-[box-shadow,border-color] duration-300 flex gap-6 items-start"
                                    >
                                        <div className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 bg-[#001b4d] text-[#facc15] ring-1 ring-[#001b4d]/10 shadow-[0_6px_16px_-6px_rgba(0,27,77,0.6)] group-hover:bg-[#facc15] group-hover:text-[#001b4d] group-hover:shadow-[0_6px_18px_-6px_rgba(250,204,21,0.8)] transition-colors duration-300">
                                            <Icon className="w-7 h-7" strokeWidth={2} />
                                        </div>
                                        <div>
                                            <h4 className="text-xl sm:text-2xl font-bold text-slate-900 mb-2">{f.title}</h4>
                                            <p className="text-base sm:text-lg font-medium text-slate-500 leading-relaxed">{f.desc}</p>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* PLATFORM SHOWCASE SECTION */}
                <section id="showcase" className="py-24 lg:py-32 bg-white overflow-hidden">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
                        <div className="lg:col-span-7 relative">
                            {/* The owl is its own layer now. It used to be baked
                                into the showcase image with the laptop and the
                                plant, so nothing could move it on its own, so the
                                owl has been cleared out of that image and is
                                drawn here instead, behind the laptop so its lower
                                body stays tucked out of sight. Only the owl
                                responds to hover; the laptop and plant do not
                                move. */}
                            <motion.div initial="rest" whileHover="lift" animate="rest" className="relative">
                                <motion.img
                                    src={ShowcaseOwl}
                                    alt=""
                                    aria-hidden="true"
                                    variants={{ rest: { y: 0 }, lift: { y: -52 } }}
                                    transition={{ type: 'spring', stiffness: 220, damping: 20 }}
                                    className="absolute left-[24%] top-[11%] w-[34%] h-auto z-0 will-change-transform pointer-events-none"
                                />
                                <motion.img
                                    src={ShowcaseLaptop}
                                    alt="Platform Showcase"
                                    loading="lazy"
                                    decoding="async"
                                    variants={{ rest: { scale: 1 }, lift: { scale: 1.02 } }}
                                    transition={{ type: 'spring', stiffness: 220, damping: 22 }}
                                    className="relative z-10 w-full h-auto object-contain block origin-bottom will-change-transform"
                                />
                            </motion.div>
                        </div>

                        <div className="lg:col-span-5">
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#001b4d] mb-6 leading-tight">One platform.<br />Complete operational visibility.</h2>
                            <p className="text-lg sm:text-xl text-slate-500 mb-8 leading-relaxed max-w-lg text-left font-normal">
                                TrackOwl™ centralizes time tracking, team monitoring, analytics, screenshots, attendance, app usage, and reporting into a unified operational dashboard.
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-5 gap-x-6">
                                {[
                                    'Real-time team monitoring',
                                    'Productivity analytics',
                                    'Operational reporting',
                                    'App & website usage',
                                    'Workforce analytics',
                                    'Screenshot visibility system'
                                ].map((hl, i) => (
                                    <div key={i} className="flex items-start gap-3">
                                        <div className="w-5 h-5 rounded-full bg-[#facc15] flex items-center justify-center shrink-0 mt-0.5">
                                            <Check className="w-3.5 h-3.5 text-[#001b4d]" strokeWidth={3.5} />
                                        </div>
                                        <span className="text-base font-semibold text-slate-700 leading-tight">{hl}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* INDUSTRIES SECTION */}
                <section id="industries" className="py-20 lg:py-28 bg-slate-50">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12 text-center">
                        <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#001b4d] mb-16 lg:mb-20">Built for modern businesses</h2>
                        <div ref={industriesRef} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 sm:gap-x-8 gap-y-10 sm:gap-y-12 max-w-6xl mx-auto justify-items-center">
                            {industries.map((ind, i) => {
                                const Icon = ind.icon;
                                return (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, y: 16 }}
                                        animate={industriesInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
                                        transition={{ duration: 0.75, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                                        className="group flex flex-col items-center gap-3.5"
                                    >
                                        <div className="w-16 h-16 rounded-2xl flex items-center justify-center bg-white text-[#18315e] ring-1 ring-[#18315e]/15 shadow-[0_4px_14px_-6px_rgba(24,49,94,0.35)] group-hover:bg-[#18315e] group-hover:text-white group-hover:ring-[#18315e] group-hover:shadow-[0_8px_20px_-6px_rgba(24,49,94,0.55)] group-hover:-translate-y-1 transition-[background-color,color,box-shadow,transform] duration-300">
                                            <Icon className="w-7 h-7" strokeWidth={1.75} />
                                        </div>
                                        <span className="text-sm sm:text-base font-bold text-[#18315e] transition-colors duration-300">{ind.name}</span>
                                    </motion.div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* HOW IT WORKS */}
                <section id="how-it-works" className="py-24 lg:py-32 bg-[#001b4d]">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12">
                        <div className="text-center mb-16 lg:mb-20">
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">Simple setup. <span className="text-[#facc15]">Powerful insights.</span></h2>
                        </div>

                        <div ref={stepsRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
                            {steps.map((s, i) => {
                                const Icon = s.icon;
                                return (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={stepsInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
                                        transition={{ duration: 0.8, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                                        className="group relative flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-slate-200/80 bg-white p-8 lg:p-9 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#18315e]/25 hover:shadow-[0_18px_40px_-24px_rgba(24,49,94,0.45)] transition-[box-shadow,border-color] duration-300"
                                    >
                                        {/* Oversized step numeral, sitting behind the content as a watermark. */}
                                        <span className="pointer-events-none absolute -right-2 -top-6 text-[7rem] font-black leading-none text-[#18315e]/[0.05] select-none">
                                            {s.num}
                                        </span>

                                        <div className="relative flex items-center gap-4">
                                            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#18315e] text-[#facc15] shadow-[0_8px_18px_-8px_rgba(24,49,94,0.7)] group-hover:scale-105 transition-transform duration-300">
                                                <Icon className="h-6 w-6" strokeWidth={2} />
                                            </div>
                                            <div>
                                                <span className="block text-xs font-black uppercase tracking-[0.18em] text-[#18315e]/45">Step {s.num}</span>
                                                <h3 className="text-lg sm:text-xl font-bold leading-snug text-[#18315e]">{s.title}</h3>
                                            </div>
                                        </div>

                                        <p className="relative mt-4 text-base font-medium leading-relaxed text-slate-500">{s.desc}</p>

                                        {/* Progress rail: fills to this step's share of the six. */}
                                        {/* mt-auto pins every rail to the same baseline across the row. */}
                                        <div className="relative mt-auto pt-6">
                                            <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#18315e]/10">
                                                <div className="h-full rounded-full bg-[#18315e]" style={{ width: `${(s.num / steps.length) * 100}%` }} />
                                            </div>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* TESTIMONIALS */}
                <section className="py-24 lg:py-32 bg-slate-50">
                    <div
                        ref={quotesRef}
                        className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12"
                        onMouseEnter={() => setQuotesPaused(true)}
                        onMouseLeave={() => setQuotesPaused(false)}
                    >
                        <div className="text-center mb-16">
                            <span className="text-[#facc15] text-sm font-black uppercase tracking-[0.2em]">Customer stories</span>
                            <h2 className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#001b4d]">What teams are saying</h2>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                            {/* Featured quote */}
                            <motion.div
                                initial={{ opacity: 0, y: 24 }}
                                animate={quotesInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
                                transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                                className="lg:col-span-7 relative flex flex-col overflow-hidden rounded-[2rem] bg-[#001b4d] p-8 sm:p-12 lg:p-14 text-white shadow-[0_30px_60px_-30px_rgba(0,27,77,0.7)]"
                            >
                                {/* Oversized gold quote mark behind the words. */}
                                <span className="pointer-events-none absolute -top-16 right-2 select-none font-serif text-[16rem] leading-none text-[#facc15]/10">&rdquo;</span>

                                {/* All three quotes share one grid cell, so the panel is always
                                    as tall as the longest and never resizes between them. */}
                                <div className="relative grid flex-1 grid-cols-1">
                                    {testimonials.map((t, i) => {
                                        const isActive = i === activeQuote;
                                        return (
                                            <motion.div
                                                key={i}
                                                aria-hidden={!isActive}
                                                initial={false}
                                                animate={{ opacity: isActive ? 1 : 0, y: isActive ? 0 : 10 }}
                                                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                                                className={twMerge(
                                                    "col-start-1 row-start-1 flex h-full flex-col",
                                                    isActive ? "" : "pointer-events-none"
                                                )}
                                            >
                                                <span className="text-xs font-black uppercase tracking-[0.22em] text-[#facc15]">
                                                    {t.highlight}
                                                </span>
                                                <p className="mt-6 text-xl sm:text-2xl lg:text-[1.85rem] font-semibold leading-snug text-white">
                                                    {t.quote}
                                                </p>
                                                <div className="mt-auto flex items-center gap-4 pt-10">
                                                    <img
                                                        src={t.avatar}
                                                        alt=""
                                                        loading="lazy"
                                                        className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-[#facc15] ring-offset-2 ring-offset-[#001b4d]"
                                                    />
                                                    <div>
                                                        <div className="text-base sm:text-lg font-bold text-white">{t.author}</div>
                                                        <div className="text-sm font-semibold text-white/55">{t.role}</div>
                                                    </div>
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>

                                {/* Timer rail: restarts with each quote, freezes while hovered. */}
                                <div className="relative mt-8 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                                    <motion.div
                                        key={`${activeQuote}-${quotesPaused}`}
                                        className="h-full rounded-full bg-[#facc15]"
                                        initial={{ width: quotesPaused ? '100%' : '0%' }}
                                        animate={{ width: '100%' }}
                                        transition={{ duration: quotesPaused ? 0 : QUOTE_INTERVAL, ease: 'linear' }}
                                    />
                                </div>
                            </motion.div>

                            {/* Pick a voice */}
                            <div className="lg:col-span-5 flex flex-col gap-4">
                                {testimonials.map((t, i) => {
                                    const isActive = i === activeQuote;
                                    return (
                                        <motion.button
                                            key={i}
                                            type="button"
                                            onClick={() => setActiveQuote(i)}
                                            aria-pressed={isActive}
                                            initial={{ opacity: 0, x: 24 }}
                                            animate={quotesInView ? { opacity: 1, x: 0 } : { opacity: 0, x: 24 }}
                                            transition={{ duration: 0.7, delay: 0.15 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                                            className={twMerge(
                                                "group relative flex flex-1 items-center gap-4 overflow-hidden rounded-[1.5rem] border p-5 sm:p-6 text-left transition-[background-color,border-color,box-shadow] duration-300 cursor-pointer",
                                                isActive
                                                    ? "border-[#18315e] bg-[#18315e] shadow-[0_16px_34px_-22px_rgba(24,49,94,0.9)]"
                                                    : "border-slate-200/80 bg-white hover:border-[#18315e]/30"
                                            )}
                                        >
                                            {/* Same rising blob as the page's other buttons. */}
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#18315e' }}><i /></span>

                                            {/* Gold rail marks the quote being shown. */}
                                            <span className={twMerge(
                                                "absolute left-0 top-0 z-10 h-full w-1 bg-[#facc15] transition-transform duration-300 origin-top",
                                                isActive ? "scale-y-100" : "scale-y-0"
                                            )} />
                                            <img
                                                src={t.avatar}
                                                alt=""
                                                loading="lazy"
                                                className={twMerge(
                                                    "relative z-10 h-12 w-12 shrink-0 rounded-full object-cover ring-2 transition-[box-shadow,filter] duration-300",
                                                    isActive ? "ring-[#facc15]" : "ring-[#18315e]/15 grayscale group-hover:grayscale-0"
                                                )}
                                            />
                                            <div className="relative z-10 min-w-0">
                                                <div className={twMerge("text-base font-bold transition-colors duration-300", isActive ? "text-white" : "text-[#18315e] group-hover:text-white")}>
                                                    {t.author}
                                                </div>
                                                <div className={twMerge("text-xs sm:text-sm font-semibold transition-colors duration-300", isActive ? "text-white/55" : "text-slate-500 group-hover:text-white/55")}>
                                                    {t.role}
                                                </div>
                                                <p className={twMerge(
                                                    "mt-1 truncate text-xs sm:text-sm font-medium transition-colors duration-300",
                                                    isActive ? "text-[#facc15]" : "text-slate-400 group-hover:text-[#facc15]"
                                                )}>
                                                    {t.highlight}
                                                </p>
                                            </div>
                                        </motion.button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </section>

                {/* SECURITY & PRIVACY SECTION */}
                <section id="security" className="py-24 lg:py-32 bg-white">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12">
                        <div className="text-center mb-12 lg:mb-16">
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#001b4d]">Security &amp; privacy</h2>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 lg:gap-8">

                            {/* Security Card - Dark */}
                            <div className="col-span-1 lg:col-span-3 rounded-[2rem] bg-[#001338] p-8 sm:p-12 lg:p-14 flex flex-col justify-center relative overflow-hidden text-white shadow-xl">
                                <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/4 opacity-20 pointer-events-none">
                                    <Shield className="w-72 h-72 text-[#facc15]" strokeWidth={1} />
                                </div>

                                <h3 className="text-3xl sm:text-4xl font-extrabold tracking-tight mb-4 relative z-10">Enterprise-grade security & privacy</h3>
                                <p className="text-lg sm:text-xl text-slate-300 mb-8 max-w-lg relative z-10">
                                    TrackOwl™ is built with security, transparency, and ethical monitoring at its core.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-6 relative z-10">
                                    {[
                                        'HTTPS/TLS encryption', 'Consent-based tracking',
                                        'Secure cloud infrastructure', 'Secure data storage',
                                        'Role-based access control', 'Continuous security monitoring'
                                    ].map((s, i) => (
                                        <div key={i} className="flex items-center gap-2.5">
                                            <Check className="w-6 h-6 text-[#facc15] shrink-0" strokeWidth={3} />
                                            <span className="text-base font-bold text-slate-200">{s}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Privacy Card - Light */}
                            <div className="col-span-1 lg:col-span-2 rounded-[2rem] bg-blue-50 border border-blue-100 p-8 sm:p-12 lg:p-14 flex flex-col justify-center relative">
                                <div className="relative mb-8 w-24 h-24 bg-white rounded-full flex items-center justify-center shadow-lg lg:absolute lg:top-10 lg:right-10 lg:mb-0">
                                    <Users className="w-10 h-10 text-blue-600" />
                                    <div className="absolute bottom-0 right-0 w-8 h-8 bg-green-500 rounded-full border-4 border-white flex items-center justify-center">
                                        <Check className="w-4 h-4 text-white" strokeWidth={4} />
                                    </div>
                                </div>

                                <h3 className="text-2xl sm:text-3xl font-bold text-[#001b4d] mb-4 max-w-[240px]">Privacy commitment</h3>
                                <p className="text-lg text-slate-600 font-medium leading-relaxed max-w-[340px]">
                                    Tracking-related information is visible only to authorized administrators and the associated user account owner.
                                </p>
                            </div>

                        </div>
                    </div>
                </section>

                {/* PRICING SECTION */}
                <section id="pricing" className="py-20 lg:py-28 bg-slate-50">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12">
                        <div className="text-center mb-16">
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#001b4d]">Flexible plans for every team</h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-6 lg:gap-8 items-stretch">

                            {/* Basic */}
                            <div className="p-8 lg:p-10 rounded-[1.75rem] bg-white border border-slate-200 flex flex-col h-full shadow-sm">
                                <div className="flex-1 mb-8">
                                    <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3">Basic</h3>
                                    <p className="text-base font-medium text-slate-500 leading-relaxed">For small teams getting started with time tracking.</p>
                                </div>
                                <div className="mb-6">
                                    <span className="text-4xl sm:text-5xl font-extrabold text-slate-900">$2.99</span>
                                    <span className="text-base font-bold text-slate-500"> /user</span>
                                </div>
                                <button
                                    onClick={() => navigate('/signup')}
                                    className="group relative overflow-hidden w-full py-4 rounded-xl bg-[#f8fafc] text-[#18315e] text-lg font-bold cursor-pointer border border-[#18315e]/20 hover:border-[#18315e] transition-colors shadow-sm mt-auto">
                                    <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#e2e8f0' }}><i /></span>
                                    <span className="relative z-10">Get started</span>
                                </button>
                            </div>

                            {/* Premium (Most Popular) */}
                            <div className="p-8 lg:p-10 rounded-[1.75rem] bg-white border-2 border-blue-600 flex flex-col relative shadow-[0_15px_35px_rgba(37,99,235,0.18)] transform md:-translate-y-2 md:h-full">
                                <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-5 py-1.5 bg-[#facc15] text-[#001b4d] text-sm font-bold rounded-full tracking-wider shadow-sm border-2 border-white">
                                    Most popular
                                </div>
                                <div className="flex-1 mb-8 pt-2">
                                    <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3">Premium</h3>
                                    <p className="text-base font-medium text-slate-500 leading-relaxed pr-4">Advanced analytics and operational reporting for scaling businesses.</p>
                                </div>
                                <div className="mb-6">
                                    <span className="text-4xl sm:text-5xl font-extrabold text-slate-900">$4.99</span>
                                    <span className="text-base font-bold text-slate-500"> /user</span>
                                </div>
                                <button
                                    onClick={() => navigate('/signup')}
                                    className="group relative overflow-hidden w-full py-4 rounded-xl bg-[#facc15] text-[#001b4d] text-lg font-bold cursor-pointer transition-colors shadow-[0_10px_24px_-12px_rgba(234,179,8,0.9)] mt-auto">
                                    <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#eab308' }}><i /></span>
                                    <span className="relative z-10">Start free trial</span>
                                </button>
                            </div>

                            {/* Enterprise */}
                            <div className="p-8 lg:p-10 rounded-[1.75rem] bg-white border border-slate-200 flex flex-col h-full shadow-sm">
                                <div className="flex-1 mb-8">
                                    <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3">Enterprise</h3>
                                    <p className="text-base font-medium text-slate-500 leading-relaxed">Custom infrastructure, enterprise onboarding, and large-scale workforce management solutions.</p>
                                </div>
                                <div className="mb-6 flex items-center h-[48px]">
                                    <span className="text-3xl sm:text-4xl font-extrabold text-slate-900">Custom</span>
                                </div>
                                <button
                                    onClick={() => { setContactType('sales'); setIsContactOpen(true); }}
                                    className="group relative overflow-hidden w-full py-4 rounded-xl bg-[#18315e] text-white text-lg font-bold cursor-pointer transition-colors shadow-[0_10px_24px_-12px_rgba(24,49,94,0.9)] mt-auto">
                                    <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#001b4d' }}><i /></span>
                                    <span className="relative z-10">Talk to sales</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* FAQ SECTION */}
                <section id="faq" className="py-24 lg:py-32 bg-white">
                    <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12">
                        <div className="text-center mb-16">
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-[#001b4d]">Frequently asked questions</h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 lg:gap-x-12 gap-y-4">
                            {/* Left Column */}
                            <div className="space-y-4">
                                {faqs.map((_, i) => i).filter((i) => i % 2 === 0).map((i) => (
                                    <div key={i} className={twMerge("rounded-xl border bg-white overflow-hidden transition-all duration-300", activeFaq === i ? "border-[#facc15] shadow-[0_10px_30px_rgba(0,27,77,0.08)]" : "border-slate-200")}>
                                        <button
                                            onClick={() => setActiveFaq(activeFaq === i ? null : i)}
                                            className="w-full px-5 py-5 flex items-center justify-between gap-4 text-left text-lg font-bold text-[#18315e] focus:outline-none"
                                        >
                                            {faqs[i].q}
                                            <ChevronDown className={twMerge("w-5 h-5 transition-all", activeFaq === i ? "rotate-180 text-[#facc15]" : "text-[#18315e]")} />
                                        </button>
                                        <AnimatePresence>
                                            {activeFaq === i && (
                                                <motion.div
                                                    initial={{ height: 0 }}
                                                    animate={{ height: 'auto' }}
                                                    exit={{ height: 0 }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="px-5 pb-5 text-slate-500 text-base font-medium leading-relaxed text-justify">
                                                        {faqs[i].a}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                ))}
                            </div>

                            {/* Right Column */}
                            <div className="space-y-4">
                                {faqs.map((_, i) => i).filter((i) => i % 2 === 1).map((i) => (
                                    <div key={i} className={twMerge("rounded-xl border bg-white overflow-hidden transition-all duration-300", activeFaq === i ? "border-[#facc15] shadow-[0_10px_30px_rgba(0,27,77,0.08)]" : "border-slate-200")}>
                                        <button
                                            onClick={() => setActiveFaq(activeFaq === i ? null : i)}
                                            className="w-full px-5 py-5 flex items-center justify-between gap-4 text-left text-lg font-bold text-[#18315e] focus:outline-none"
                                        >
                                            {faqs[i].q}
                                            <ChevronDown className={twMerge("w-5 h-5 transition-all", activeFaq === i ? "rotate-180 text-[#facc15]" : "text-[#18315e]")} />
                                        </button>
                                        <AnimatePresence>
                                            {activeFaq === i && (
                                                <motion.div
                                                    initial={{ height: 0 }}
                                                    animate={{ height: 'auto' }}
                                                    exit={{ height: 0 }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="px-5 pb-5 text-slate-500 text-base font-medium leading-relaxed text-justify">
                                                        {faqs[i].a}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* DOWNLOAD SECTION */}
                <section id="download" className="py-24 lg:py-32 bg-[linear-gradient(165deg,#fde047_0%,#facc15_28%,#eab308_62%,#ca9a04_100%)] relative overflow-hidden">
                    {/* Curved top edge: the white section above sweeps down into the band. */}
                    <div aria-hidden className="pointer-events-none absolute inset-x-[-15%] -top-28 h-44 rounded-[100%] bg-white" />

                    {/* Background decorations */}
                    <div className="absolute top-0 right-0 w-96 h-96 bg-white/20 rounded-full blur-3xl opacity-30 translate-x-1/3 -translate-y-1/3 pointer-events-none" />
                    <div className="absolute bottom-0 left-0 w-96 h-96 bg-[#001b4d]/25 rounded-full blur-3xl opacity-30 -translate-x-1/3 translate-y-1/3 pointer-events-none" />

                    <div className="mx-auto w-full max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12 relative z-10">
                        <div className="text-center mb-16">
                            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-[#001B4D] mb-6">Download the TrackOwl™ desktop app</h2>
                            <p className="text-lg sm:text-xl text-[#001B4D]/80 font-medium max-w-2xl mx-auto">
                                The lightweight, secure desktop client your team needs to log time, capture activity, and stay productive.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8 w-full max-w-6xl mx-auto">
                            {/* Windows */}
                            <div className="w-full bg-white rounded-2xl p-8 lg:p-10 flex flex-col items-center text-center shadow-xl hover:-translate-y-2 transition-transform duration-300">

                                <div className="w-16 h-16 bg-[#F5E6CA] rounded-2xl flex items-center justify-center text-[#B8860B] mb-6">
                                    <WindowsLogo className="w-8 h-8" />
                                </div>
                                <h3 className="text-2xl font-bold text-slate-900 mb-2">Windows</h3>
                                <p className="text-slate-500 font-medium mb-6">Windows 10 and 11 (64-bit)</p>
                                <div className="w-full flex flex-col gap-3 mt-auto">
                                    <div className="relative w-full">
                                        <a
                                            href="https://github.com/furqan-debug/TrackOwl/releases/download/v2.0.75/TrackOwl_2.0.75_x64-setup.exe"
                                            className="group relative overflow-hidden w-full py-3 px-4 bg-[#B8860B] text-white text-base font-bold rounded-lg transition-transform active:scale-[0.98] flex items-center justify-center cursor-pointer shadow-sm">
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#9E7209' }}><i /></span>
                                            <span className="relative z-10 flex items-center justify-center gap-2">
                                                <Download className="w-4 h-4" /> Download .exe
                                            </span>
                                        </a>
                                        {recommendedOS === 'windows' && <span className="absolute -top-3 -right-2 z-20 bg-amber-400 text-amber-900 text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full shadow-md pointer-events-none">⭐ Recommended</span>}
                                    </div>
                                    <div className="relative w-full">
                                        <a
                                            href="https://github.com/furqan-debug/TrackOwl/releases/download/v2.0.75/TrackOwl_2.0.75_x64_en-US.msi"
                                            className="group relative overflow-hidden w-full py-3 px-4 bg-[#F5E6CA] text-[#B8860B] border border-[#EADCBF] text-base font-bold rounded-lg transition-transform active:scale-[0.98] flex items-center justify-center cursor-pointer shadow-sm">
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#EADCBF' }}><i /></span>
                                            <span className="relative z-10 flex items-center justify-center gap-2">
                                                <Download className="w-4 h-4" /> Download .msi
                                            </span>
                                        </a>
                                    </div>
                                </div>
                            </div>

                            {/* Mac */}
                            <div className="w-full bg-white rounded-2xl p-8 lg:p-10 flex flex-col items-center text-center shadow-xl hover:-translate-y-2 transition-transform duration-300">

                                <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-800 mb-6">
                                    <AppleLogo className="w-8 h-8" />
                                </div>
                                <h3 className="text-2xl font-bold text-slate-900 mb-2">macOS</h3>
                                <p className="text-slate-500 font-medium mb-6">macOS 11.0 (Big Sur) or later</p>
                                <div className="w-full flex flex-col gap-3 mt-auto">
                                    <div className="relative w-full">
                                        <a
                                            href="https://github.com/furqan-debug/TrackOwl/releases/download/v2.0.71/TrackOwl_2.0.71_aarch64.dmg"
                                            className="group relative overflow-hidden w-full py-3 px-4 bg-slate-800 text-white text-base font-bold rounded-lg transition-transform active:scale-[0.98] flex items-center justify-center cursor-pointer shadow-sm">
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#020617' }}><i /></span>
                                            <span className="relative z-10 flex items-center justify-center gap-2">
                                                <Download className="w-4 h-4" /> Apple Silicon (M1/M2/M3)
                                            </span>
                                        </a>
                                        {recommendedOS === 'mac-silicon' && <span className="absolute -top-3 -right-2 z-20 bg-amber-400 text-amber-900 text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full shadow-md pointer-events-none">⭐ Recommended</span>}
                                    </div>
                                    <div className="relative w-full">
                                        <a
                                            href="https://github.com/furqan-debug/TrackOwl/releases/download/v2.0.71/TrackOwl_2.0.71_x64.dmg"
                                            className="group relative overflow-hidden w-full py-3 px-4 bg-slate-50 text-slate-800 border border-slate-200 text-base font-bold rounded-lg transition-transform active:scale-[0.98] flex items-center justify-center cursor-pointer shadow-sm">
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#e2e8f0' }}><i /></span>
                                            <span className="relative z-10 flex items-center justify-center gap-2">
                                                <Download className="w-4 h-4" /> Intel Processor
                                            </span>
                                        </a>
                                        {recommendedOS === 'mac-intel' && <span className="absolute -top-3 -right-2 z-20 bg-amber-400 text-amber-900 text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full shadow-md pointer-events-none">⭐ Recommended</span>}
                                    </div>
                                </div>
                            </div>

                            {/* Linux */}
                            <div className="w-full bg-white rounded-2xl p-8 lg:p-10 flex flex-col items-center text-center shadow-xl hover:-translate-y-2 transition-transform duration-300">

                                <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-600 mb-6">
                                    <LinuxLogo className="w-8 h-8" />
                                </div>
                                <h3 className="text-2xl font-bold text-slate-900 mb-2">Linux</h3>
                                <p className="text-slate-500 font-medium mb-6">Ubuntu, Debian & AppImage (64-bit)</p>
                                <div className="w-full flex flex-col gap-3 mt-auto">
                                    <div className="relative w-full">
                                        <a
                                            href="https://github.com/furqan-debug/TrackOwl/releases/download/v2.0.75/TrackOwl_2.0.75_amd64.deb"
                                            className="group relative overflow-hidden w-full py-3 px-4 bg-amber-700 text-white text-base font-bold rounded-lg transition-transform active:scale-[0.98] flex items-center justify-center cursor-pointer shadow-sm">
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#78350f' }}><i /></span>
                                            <span className="relative z-10 flex items-center justify-center gap-2">
                                                <Download className="w-4 h-4" /> Download .deb
                                            </span>
                                        </a>
                                        {recommendedOS === 'linux' && <span className="absolute -top-3 -right-2 z-20 bg-amber-400 text-amber-900 text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full shadow-md pointer-events-none">⭐ Recommended</span>}
                                    </div>
                                    <div className="relative w-full">
                                        <a
                                            href="https://github.com/furqan-debug/TrackOwl/releases/download/v2.0.75/TrackOwl_2.0.75_amd64.AppImage"
                                            className="group relative overflow-hidden w-full py-3 px-4 bg-amber-50 text-amber-900 border border-amber-200 text-base font-bold rounded-lg transition-transform active:scale-[0.98] flex items-center justify-center cursor-pointer shadow-sm">
                                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#fde68a' }}><i /></span>
                                            <span className="relative z-10 flex items-center justify-center gap-2">
                                                <Download className="w-4 h-4" /> Download .AppImage
                                            </span>
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

            </main>

            {/* FINAL CTA SECTION */}
            <section className="bg-[#001338] py-20 lg:py-32 relative z-10 border-b border-white/10 overflow-hidden">
                {/* Background glowing effects, same pair the hero uses */}
                <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-[#002766] blur-[150px] rounded-full pointer-events-none" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/20 blur-[150px] rounded-full pointer-events-none" />

                <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12 text-center flex flex-col items-center relative z-10">
                    <img src={HeaderLogo} className="h-14 sm:h-16 object-contain drop-shadow-[0_0_15px_rgba(250,204,21,0.5)] mb-6" alt="TrackOwl" />
                    <h2 className="text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-extrabold tracking-tight text-white mb-6">Gain complete workforce visibility</h2>
                    <p className="text-xl sm:text-2xl text-slate-300 font-medium mb-10 max-w-3xl leading-relaxed">
                        Track productivity, improve accountability, and operate with confidence using TrackOwl™.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center gap-4 mb-8">
                        <button
                            onClick={() => navigate('/signup')}
                            className="group relative overflow-hidden w-full sm:w-auto px-10 sm:px-12 py-4 sm:py-5 bg-[#facc15] text-[#001338] text-lg font-bold rounded-full shadow-[0_4px_14px_rgba(250,204,21,0.25)] cursor-pointer transition-all hover:scale-105 active:scale-95">
                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#eab308' }}><i /></span>
                            <span className="relative z-10 transition-colors duration-300 delay-700">Start free trial</span>
                        </button>
                        <button
                            onClick={() => { setContactType('demo'); setIsContactOpen(true); }}
                            className="group relative overflow-hidden w-full sm:w-auto px-10 sm:px-12 py-4 sm:py-5 bg-transparent border-2 border-white/20 hover:border-white/40 text-white text-lg font-bold cursor-pointer rounded-full transition-all active:scale-95">
                            <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: 'rgba(255,255,255,0.16)' }}><i /></span>
                            <span className="relative z-10">Schedule a demo</span>
                        </button>
                    </div>
                    <p className="text-base sm:text-lg font-medium text-slate-400">Built for modern businesses managing remote teams at scale.</p>
                </div>
            </section>

            {/* FOOTER */}
            <Footer onContactClick={() => { setContactType('general'); setIsContactOpen(true); }} />

            <ContactModal
                isOpen={isContactOpen}
                onClose={() => setIsContactOpen(false)}
                initialRequestType={contactType}
            />

            {/* Scroll to Top Button */}
            <AnimatePresence>
                {showScrollTop && (
                    <motion.button
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                        className="fixed bottom-6 right-6 z-[120] p-3.5 rounded-full bg-[#001338] text-[#F7BC00] shadow-2xl hover:bg-[#002766] transition-all hover:scale-110 active:scale-95 border border-white/10 cursor-pointer flex items-center justify-center"
                        title="Scroll to Top"
                    >
                        <ArrowUp className="w-5 h-5" strokeWidth={3} />
                    </motion.button>
                )}
            </AnimatePresence>
        </div>
    );
}