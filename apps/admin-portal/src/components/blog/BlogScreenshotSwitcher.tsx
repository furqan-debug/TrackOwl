import { useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import type { BlogScreenshotFrame } from '../../data/blogPosts';

interface BlogScreenshotSwitcherProps {
    frames: BlogScreenshotFrame[];
    onZoomFrame: (frames: BlogScreenshotFrame[], index: number) => void;
    variant?: 'hero' | 'inline';
}

export function BlogScreenshotSwitcher({
    frames,
    onZoomFrame,
    variant = 'inline',
}: BlogScreenshotSwitcherProps) {
    const [activeIndex, setActiveIndex] = useState(0);
    const safeIndex = activeIndex < frames.length ? activeIndex : 0;
    const activeFrame = frames[safeIndex];

    const goPrev = () => {
        setActiveIndex((prev) => (prev - 1 + frames.length) % frames.length);
    };

    const goNext = () => {
        setActiveIndex((prev) => (prev + 1) % frames.length);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
        if (e.key === 'ArrowLeft') {
            e.preventDefault();
            goPrev();
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            goNext();
        }
    };

    if (!activeFrame) return null;

    return (
        <figure
            tabIndex={0}
            onKeyDown={handleKeyDown}
            aria-label={`Interactive product screenshot gallery: ${frames.map((f) => f.label).join(', ')}`}
            className={twMerge(
                'outline-none focus-visible:ring-2 focus-visible:ring-[#001338]/30 focus-visible:ring-offset-4 rounded-lg',
                variant === 'inline' ? 'my-10' : ''
            )}
        >
            {/* 16:10 Crisp Screenshot Stage */}
            <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_6px_24px_-12px_rgba(0,19,56,0.16)]">
                <button
                    type="button"
                    onClick={() => onZoomFrame(frames, safeIndex)}
                    className="group relative block w-full aspect-[16/10] overflow-hidden bg-[#F8FAFC] cursor-zoom-in text-left focus:outline-none"
                    aria-label={`View full-size screenshot: ${activeFrame.alt}`}
                >
                    {frames.map((frame, idx) => {
                        const isActive = idx === safeIndex;
                        return (
                            <img
                                key={frame.src}
                                src={frame.src}
                                alt={frame.alt}
                                loading={variant === 'hero' && idx === 0 ? 'eager' : 'lazy'}
                                decoding="async"
                                aria-hidden={!isActive}
                                className={twMerge(
                                    'absolute inset-0 h-full w-full object-cover object-top [image-rendering:-webkit-optimize-contrast] transition-opacity duration-250 ease-out',
                                    isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                                )}
                            />
                        );
                    })}

                    <span className="pointer-events-none absolute right-3.5 bottom-3.5 z-20 inline-flex items-center gap-1.5 rounded-md bg-[#001338]/85 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 className="w-3 h-3" />
                        {variant === 'hero' ? 'View full size' : 'Zoom'}
                    </span>
                </button>
            </div>

            {/* Compact Labeled Tabs + Previous/Next Controls */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
                <div
                    role="tablist"
                    aria-label="Screenshot views"
                    className="flex items-center gap-5 overflow-x-auto no-scrollbar -mb-px"
                >
                    {frames.map((frame, idx) => {
                        const isActive = idx === safeIndex;
                        return (
                            <button
                                key={frame.label}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => setActiveIndex(idx)}
                                className={twMerge(
                                    'shrink-0 py-2.5 text-xs sm:text-[13px] border-b-2 transition-colors cursor-pointer',
                                    isActive
                                        ? 'border-[#001338] text-[#001338] font-semibold'
                                        : 'border-transparent text-slate-500 hover:text-[#001338] font-medium'
                                )}
                            >
                                {frame.label}
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-1.5 pb-1.5">
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums mr-1">
                        {safeIndex + 1} / {frames.length}
                    </span>
                    <button
                        type="button"
                        onClick={goPrev}
                        aria-label="Previous screenshot view"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-[#001338] hover:text-[#001338] transition-colors cursor-pointer"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={goNext}
                        aria-label="Next screenshot view"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-[#001338] hover:text-[#001338] transition-colors cursor-pointer"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* Dynamic Caption */}
            <figcaption className="mt-3 text-[13.5px] leading-relaxed text-slate-500 max-w-[74ch]">
                {activeFrame.caption}
            </figcaption>
        </figure>
    );
}
