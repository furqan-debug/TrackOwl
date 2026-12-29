import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { motion } from 'framer-motion';
import { twMerge } from 'tailwind-merge';
import HeaderLogo from '../../assets/branding/logo-dark.webp';

/**
 * Exact TrackOwl Landing navbar preserved for public blog pages.
 * Uses a solid `#001338` header bar so the editorial white paper canvas starts cleanly beneath it.
 */
export function BlogHeader() {
    const navigate = useNavigate();
    const [isScrolled, setIsScrolled] = useState(false);

    useEffect(() => {
        const handleScroll = () => {
            setIsScrolled(window.scrollY > 20);
        };
        handleScroll();
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    return (
        <header
            className={twMerge(
                'fixed top-0 left-0 right-0 z-[100] transition-all duration-500 border-b border-white/10',
                isScrolled
                    ? 'bg-[#001338]/95 backdrop-blur-xl py-2 sm:py-3 shadow-2xl'
                    : 'bg-[#001338] py-3 sm:py-4'
            )}
        >
            <nav className="mx-auto flex max-w-[1560px] 2xl:max-w-[1680px] h-16 sm:h-20 items-center justify-between px-6 sm:px-8 lg:px-12 xl:px-16 relative">
                <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-3 cursor-pointer group"
                    onClick={() => navigate('/')}
                >
                    <img
                        src={HeaderLogo}
                        alt="TrackOwl"
                        className="h-9 sm:h-11 xl:h-12 object-contain drop-shadow-[0_0_15px_rgba(250,204,21,0.5)] group-hover:scale-105 transition-transform"
                    />
                </motion.div>

                <div className="hidden xl:flex items-center gap-8 2xl:gap-10">
                    <Link
                        to="/#features"
                        className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all"
                    >
                        Features
                    </Link>
                    <Link
                        to="/#showcase"
                        className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all"
                    >
                        Solutions
                    </Link>
                    <Link
                        to="/#industries"
                        className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all"
                    >
                        Industries
                    </Link>
                    <Link
                        to="/#how-it-works"
                        className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all"
                    >
                        How it works
                    </Link>
                    <Link
                        to="/#pricing"
                        className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all"
                    >
                        Pricing
                    </Link>
                    <Link
                        to="/#faq"
                        className="text-[15px] 2xl:text-base font-semibold text-slate-200 hover:text-white hover:scale-102 tracking-wide transition-all"
                    >
                        FAQs
                    </Link>
                </div>

                <div className="flex items-center gap-3 sm:gap-7">
                    <Link
                        to="/#download"
                        className="hidden lg:flex items-center gap-2 text-[15px] font-semibold text-slate-200 hover:text-white transition-colors"
                    >
                        <Download className="w-4 h-4" /> Download
                    </Link>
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
                        <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#eab308' }}>
                            <i />
                        </span>
                        <span className="relative z-10 transition-colors duration-300 delay-700">
                            Start free trial
                        </span>
                    </button>
                </div>
            </nav>
        </header>
    );
}

/**
 * Editorial frame rendering TrackOwl product screenshots at crisp native aspect ratio.
 */
export function EditorialThumbnail({
    src,
    alt,
    aspect = '16/10',
    priority = false,
}: {
    src: string;
    alt: string;
    aspect?: '16/10' | '16/9';
    priority?: boolean;
}) {
    return (
        <div
            className={twMerge(
                'overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_1px_3px_rgba(0,19,56,0.06)] transition-all duration-200 group-hover:border-slate-300 group-hover:shadow-[0_10px_24px_-16px_rgba(0,19,56,0.22)]',
                aspect === '16/10' ? 'aspect-[16/10]' : 'aspect-video'
            )}
        >
            <img
                src={src}
                alt={alt}
                loading={priority ? 'eager' : 'lazy'}
                decoding="async"
                className="h-full w-full object-cover object-top [image-rendering:-webkit-optimize-contrast]"
            />
        </div>
    );
}

/**
 * Safely renders inline `[label](href)` links, `**bold**` spans, `*italic*` spans,
 * and `` `code` `` spans without dangerouslySetInnerHTML.
 */
export function InlineMarkdown({ text }: { text: string }) {
    const tokenPattern = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
    const parts = text.split(tokenPattern);

    return (
        <>
            {parts.map((part, index) => {
                if (!part) return null;

                const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
                if (linkMatch) {
                    const [, label, href] = linkMatch;
                    if (href.startsWith('/')) {
                        return (
                            <Link
                                key={index}
                                to={href}
                                className="font-medium text-[#001338] underline decoration-[#B8860B]/60 decoration-[1.5px] underline-offset-[4px] hover:decoration-[#001338] transition-colors"
                            >
                                {label}
                            </Link>
                        );
                    }
                    return (
                        <a
                            key={index}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-[#001338] underline decoration-[#B8860B]/60 decoration-[1.5px] underline-offset-[4px] hover:decoration-[#001338] transition-colors"
                        >
                            {label}
                        </a>
                    );
                }

                if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                    return (
                        <strong key={index} className="font-semibold text-[#001338]">
                            {part.slice(2, -2)}
                        </strong>
                    );
                }

                if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
                    return (
                        <em key={index} className="italic">
                            {part.slice(1, -1)}
                        </em>
                    );
                }

                if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
                    return (
                        <code
                            key={index}
                            className="rounded bg-slate-100 border border-slate-200/80 px-1.5 py-0.5 font-mono text-[0.88em] text-[#001338]"
                        >
                            {part.slice(1, -1)}
                        </code>
                    );
                }

                return <Fragment key={index}>{part}</Fragment>;
            })}
        </>
    );
}
