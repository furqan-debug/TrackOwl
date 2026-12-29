import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft,
    ArrowRight,
    Calculator,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Link2,
    Maximize2,
    Share2,
    X,
} from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import {
    BLOG_POSTS,
    formatBlogDate,
    getBlogPostBySlug,
    getBlogPostWordCount,
    getRelatedBlogPosts,
    type BlogBlock,
    type BlogScreenshotFrame,
} from '../data/blogPosts';
import { SITE_ORIGIN, useSeo } from '../lib/useSeo';
import {
    BlogHeader,
    EditorialThumbnail,
    InlineMarkdown,
} from '../components/blog/BlogChrome';
import { BlogDiagram } from '../components/blog/BlogDiagrams';
import { BlogNewsletterBox } from '../components/blog/BlogNewsletterBox';
import { BlogScreenshotSwitcher } from '../components/blog/BlogScreenshotSwitcher';
import { Footer } from '../components/Footer';
import { ContactModal } from '../components/ContactModal';

const SERIF = 'font-editorial-serif';

interface LightboxState {
    frames: BlogScreenshotFrame[];
    index: number;
}

function BlogContentBlock({
    block,
    onZoomFrame,
}: {
    block: BlogBlock;
    onZoomFrame: (frames: BlogScreenshotFrame[], index: number) => void;
}) {
    if (block.type === 'paragraph') {
        return (
            <p className="text-[16.5px] leading-[1.78] text-[#1e293b]">
                <InlineMarkdown text={block.text} />
            </p>
        );
    }

    if (block.type === 'subheading') {
        return (
            <h3 className="text-[18px] sm:text-[19px] font-semibold tracking-[-0.01em] text-[#001338] pt-3">
                {block.text}
            </h3>
        );
    }

    if (block.type === 'quote') {
        return (
            <blockquote className="my-8 border-l-2 border-[#B8860B] pl-5 sm:pl-7 py-1">
                <p
                    className={twMerge(
                        SERIF,
                        'italic text-[21px] sm:text-[23px] leading-[1.45] text-[#001338]'
                    )}
                >
                    &ldquo;{block.text}&rdquo;
                </p>
                {block.attribution && (
                    <footer className="mt-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                        - {block.attribution}
                    </footer>
                )}
            </blockquote>
        );
    }

    if (block.type === 'figure') {
        return (
            <figure className="my-8">
                <button
                    type="button"
                    onClick={() =>
                        onZoomFrame(
                            [
                                {
                                    label: 'Screenshot',
                                    src: block.src,
                                    alt: block.alt,
                                    caption: block.caption,
                                },
                            ],
                            0
                        )
                    }
                    className="group relative block w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_6px_24px_-12px_rgba(0,19,56,0.14)] hover:border-slate-300 transition-colors cursor-zoom-in text-left"
                    aria-label={`View full-size screenshot: ${block.alt}`}
                >
                    <img
                        src={block.src}
                        alt={block.alt}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-auto block [image-rendering:-webkit-optimize-contrast]"
                    />
                    <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-md bg-[#001338]/85 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 className="w-3 h-3" />
                        Zoom
                    </span>
                </button>
                <figcaption className="mt-3 text-[13.5px] leading-relaxed text-slate-500">
                    {block.caption}
                </figcaption>
            </figure>
        );
    }

    if (block.type === 'gallery') {
        return (
            <BlogScreenshotSwitcher
                key={block.frames[0]?.src}
                frames={block.frames}
                onZoomFrame={onZoomFrame}
                variant="inline"
            />
        );
    }

    if (block.type === 'diagram') {
        return (
            <BlogDiagram
                id={block.id}
                title={block.title}
                caption={block.caption}
            />
        );
    }

    if (block.type === 'list') {
        if (block.style === 'numbered') {
            return (
                <ol className="my-5 divide-y divide-slate-200/80 border-y border-slate-200/80">
                    {block.items.map((item, idx) => (
                        <li
                            key={idx}
                            className="py-4 flex items-baseline gap-4"
                        >
                            <span className="font-mono text-xs font-semibold text-[#B8860B] tabular-nums shrink-0">
                                {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="text-[16px] leading-[1.72] text-[#1e293b]">
                                {item.title && (
                                    <strong className="font-semibold text-[#001338]">
                                        {item.title}.{' '}
                                    </strong>
                                )}
                                <InlineMarkdown text={item.text} />
                            </div>
                        </li>
                    ))}
                </ol>
            );
        }

        return (
            <ul className="my-4 space-y-3 pl-0.5">
                {block.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                        <span
                            aria-hidden="true"
                            className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#B8860B]"
                        />
                        <div className="text-[16px] leading-[1.74] text-[#1e293b]">
                            {item.title && (
                                <strong className="font-semibold text-[#001338]">
                                    {item.title}:{' '}
                                </strong>
                            )}
                            <InlineMarkdown text={item.text} />
                        </div>
                    </li>
                ))}
            </ul>
        );
    }

    if (block.type === 'callout') {
        return (
            <aside className="my-8 border-l-2 border-[#001338] bg-[#F8FAFC] px-5 py-4 sm:px-6 sm:py-5">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8860B] mb-1.5">
                    {block.label}
                </span>
                <h4 className="text-[16.5px] font-semibold text-[#001338] mb-1.5 leading-snug">
                    {block.title}
                </h4>
                <p className="text-[15px] leading-[1.7] text-slate-600">
                    <InlineMarkdown text={block.text} />
                </p>
            </aside>
        );
    }

    if (block.type === 'comparison') {
        return (
            <div className="my-8 overflow-x-auto border-y border-slate-200">
                <table className="w-full min-w-[540px] text-left border-collapse">
                    <thead>
                        <tr className="border-b border-slate-200 bg-[#F8FAFC]">
                            {block.headers.map((header, idx) => (
                                <th
                                    key={idx}
                                    scope="col"
                                    className={twMerge(
                                        'px-4 py-3 text-xs font-semibold uppercase tracking-[0.08em]',
                                        idx === 2 ? 'text-[#001338]' : 'text-slate-500'
                                    )}
                                >
                                    {header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 text-[14.5px] leading-relaxed">
                        {block.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                                <td className="px-4 py-3.5 font-semibold text-[#001338] align-top">
                                    {row[0]}
                                </td>
                                <td className="px-4 py-3.5 text-slate-600 align-top">
                                    {row[1]}
                                </td>
                                <td className="px-4 py-3.5 font-medium text-[#001338] align-top">
                                    {row[2]}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    }

    return null;
}

export function BlogPost() {
    const { slug } = useParams<{ slug: string }>();
    const navigate = useNavigate();
    const [isContactOpen, setIsContactOpen] = useState(false);
    const [contactType, setContactType] = useState<'sales' | 'demo' | 'general'>('demo');
    const [lightbox, setLightbox] = useState<LightboxState | null>(null);

    const openZoomFrame = (frames: BlogScreenshotFrame[], index: number) => {
        setLightbox({ frames, index });
    };

    useEffect(() => {
        if (!lightbox) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setLightbox(null);
            } else if (e.key === 'ArrowLeft' && lightbox.frames.length > 1) {
                setLightbox((prev) =>
                    prev
                        ? {
                              ...prev,
                              index: (prev.index - 1 + prev.frames.length) % prev.frames.length,
                          }
                        : null
                );
            } else if (e.key === 'ArrowRight' && lightbox.frames.length > 1) {
                setLightbox((prev) =>
                    prev
                        ? {
                              ...prev,
                              index: (prev.index + 1) % prev.frames.length,
                          }
                        : null
                );
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightbox]);

    const post = useMemo(() => getBlogPostBySlug(slug), [slug]);
    const relatedPosts = useMemo(
        () => (post ? getRelatedBlogPosts(post, 3) : BLOG_POSTS.slice(0, 3)),
        [post]
    );
    const [readingProgress, setReadingProgress] = useState(0);
    const [activeSectionId, setActiveSectionId] = useState<string>('');
    const [copiedLink, setCopiedLink] = useState(false);

    useEffect(() => {
        if (!post) return;
        const onScroll = () => {
            const doc = document.documentElement;
            const scrollable = doc.scrollHeight - window.innerHeight;
            if (scrollable <= 0) {
                setReadingProgress(0);
                return;
            }
            const pct = Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100));
            setReadingProgress(pct);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, [post]);

    useEffect(() => {
        if (!post) return;
        const ids = [
            ...post.sections.map((s) => s.id),
            ...(post.faqs.length > 0 ? ['frequently-asked-questions'] : []),
        ];
        const elements = ids
            .map((id) => document.getElementById(id))
            .filter((el): el is HTMLElement => el !== null);

        if (elements.length === 0) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries
                    .filter((entry) => entry.isIntersecting)
                    .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
                if (visible.length > 0 && visible[0].target.id) {
                    setActiveSectionId(visible[0].target.id);
                }
            },
            {
                rootMargin: '-110px 0px -65% 0px',
                threshold: [0, 0.25],
            }
        );

        elements.forEach((el) => observer.observe(el));
        return () => observer.disconnect();
    }, [post]);

    const handleCopyLink = async () => {
        if (!post) return;
        const shareUrl = `${SITE_ORIGIN}/blog/${post.slug}`;
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopiedLink(true);
            window.setTimeout(() => setCopiedLink(false), 2000);
        } catch {
            // Fallback ignored if clipboard permissions are restricted
        }
    };

    const handleLinkedInShare = () => {
        if (!post) return;
        const shareUrl = encodeURIComponent(`${SITE_ORIGIN}/blog/${post.slug}`);
        window.open(
            `https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}`,
            '_blank',
            'noopener,noreferrer'
        );
    };

    const postJsonLd = useMemo(() => {
        if (!post) return undefined;
        const postUrl = `${SITE_ORIGIN}/blog/${post.slug}`;

        return {
            '@context': 'https://schema.org',
            '@graph': [
                {
                    '@type': 'BlogPosting',
                    '@id': `${postUrl}#article`,
                    mainEntityOfPage: {
                        '@type': 'WebPage',
                        '@id': postUrl,
                    },
                    isPartOf: {
                        '@type': 'Blog',
                        '@id': `${SITE_ORIGIN}/blog#blog`,
                    },
                    inLanguage: 'en-US',
                    headline: post.title,
                    description: post.metaDescription,
                    image: {
                        '@type': 'ImageObject',
                        url: `${SITE_ORIGIN}${post.coverImage.src}`,
                        caption: post.coverImage.caption,
                    },
                    datePublished: post.publishedAt,
                    dateModified: post.updatedAt,
                    articleSection: post.category,
                    keywords: post.keywords.join(', '),
                    wordCount: getBlogPostWordCount(post),
                    timeRequired: `PT${post.readingTimeMinutes}M`,
                    author: {
                        '@type': 'Organization',
                        name: post.author.name,
                        description: post.author.role,
                        url: `${SITE_ORIGIN}/about`,
                    },
                    publisher: {
                        '@type': 'Organization',
                        name: 'TrackOwl',
                        url: SITE_ORIGIN,
                        logo: {
                            '@type': 'ImageObject',
                            url: `${SITE_ORIGIN}/logo.png`,
                        },
                    },
                },
                {
                    '@type': 'BreadcrumbList',
                    itemListElement: [
                        {
                            '@type': 'ListItem',
                            position: 1,
                            name: 'Home',
                            item: `${SITE_ORIGIN}/`,
                        },
                        {
                            '@type': 'ListItem',
                            position: 2,
                            name: 'Blog',
                            item: `${SITE_ORIGIN}/blog`,
                        },
                        {
                            '@type': 'ListItem',
                            position: 3,
                            name: post.shortTitle,
                            item: postUrl,
                        },
                    ],
                },
                ...(post.faqs.length > 0
                    ? [
                          {
                              '@type': 'FAQPage',
                              '@id': `${postUrl}#faq`,
                              mainEntity: post.faqs.map((faq) => ({
                                  '@type': 'Question',
                                  name: faq.question,
                                  acceptedAnswer: {
                                      '@type': 'Answer',
                                      text: faq.answer,
                                  },
                              })),
                          },
                      ]
                    : []),
            ],
        };
    }, [post]);

    useSeo(
        post
            ? {
                  title: post.metaTitle,
                  description: post.metaDescription,
                  canonicalPath: `/blog/${post.slug}`,
                  keywords: post.keywords,
                  ogType: 'article',
                  ogImage: post.coverImage.src,
                  ogImageAlt: post.coverImage.alt,
                  authorName: post.author.name,
                  tags: post.keywords,
                  publishedTime: post.publishedAt,
                  modifiedTime: post.updatedAt,
                  section: post.category,
                  jsonLd: postJsonLd,
              }
            : {
                  title: 'Article Not Found | TrackOwl Blog',
                  description:
                      'Explore TrackOwl workforce management, employee time tracking, and productivity analytics guides.',
                  canonicalPath: '/blog',
                  noindex: true,
              }
    );

    const openDemoModal = () => {
        setContactType('demo');
        setIsContactOpen(true);
    };

    const openGeneralContactModal = () => {
        setContactType('general');
        setIsContactOpen(true);
    };

    if (!post) {
        return (
            <div className="light blog-editorial min-h-screen bg-white font-sans text-slate-900 flex flex-col justify-between">
                <BlogHeader />

                <main className="flex-1 pt-24 sm:pt-28">
                    <div className="mx-auto max-w-[1120px] px-6 lg:px-10 py-14 sm:py-20">
                        <div className="max-w-xl border-b border-slate-200 pb-12 mb-12">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-3">
                                404 · Article Not Found
                            </p>
                            <h1
                                className={twMerge(
                                    SERIF,
                                    'text-3xl sm:text-4xl text-[#001338] mb-4'
                                )}
                            >
                                We couldn&apos;t find that article
                            </h1>
                            <p className="text-base text-slate-600 leading-relaxed mb-7">
                                The link may have moved or been mistyped. Return to the TrackOwl Journal or browse recent guides below.
                            </p>
                            <Link
                                to="/blog"
                                className="inline-flex items-center gap-2 text-sm font-semibold text-[#001338] hover:text-[#B8860B] transition-colors"
                            >
                                <ArrowLeft className="w-4 h-4" />
                                Back to TrackOwl Journal
                            </Link>
                        </div>

                        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#001338] mb-8">
                            Recent Guides
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
                            {relatedPosts.map((item) => (
                                <article key={item.slug} className="group flex flex-col">
                                    <Link to={`/blog/${item.slug}`} className="block mb-4">
                                        <EditorialThumbnail
                                            src={item.coverImage.src}
                                            alt={item.coverImage.alt}
                                        />
                                    </Link>
                                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#B8860B] mb-2">
                                        {item.category}
                                    </span>
                                    <h3
                                        className={twMerge(
                                            SERIF,
                                            'text-xl leading-snug text-[#001338] group-hover:text-blue-900 transition-colors'
                                        )}
                                    >
                                        <Link to={`/blog/${item.slug}`}>{item.title}</Link>
                                    </h3>
                                </article>
                            ))}
                        </div>
                    </div>
                </main>

                <Footer onContactClick={openGeneralContactModal} />
                <ContactModal
                    isOpen={isContactOpen}
                    onClose={() => setIsContactOpen(false)}
                    initialRequestType={contactType}
                />
            </div>
        );
    }

    return (
        <div className="light blog-editorial min-h-screen bg-white font-sans text-slate-900 flex flex-col justify-between">
            {/* Subtle Reading Progress Bar */}
            <div
                aria-hidden="true"
                className="fixed top-0 left-0 right-0 z-50 h-[2.5px] bg-transparent pointer-events-none"
            >
                <div
                    className="h-full bg-[#B8860B] transition-[width] duration-75 ease-out"
                    style={{ width: `${readingProgress}%` }}
                />
            </div>

            <BlogHeader />

            <main className="flex-1 pt-24 sm:pt-28">
                {/* UNIFIED 1120px EDITORIAL CONTAINER: HEADER -> HERO -> 12-COL BODY */}
                <div className="mx-auto max-w-[1120px] px-6 lg:px-10">
                    {/* ARTICLE HEADER (LEFT-ALIGNED TO SHARED GRID AXIS) */}
                    <header className="pt-6 sm:pt-8 pb-8">
                        <nav aria-label="Breadcrumb" className="mb-4">
                            <ol className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                                <li>
                                    <Link
                                        to="/blog"
                                        className="hover:text-[#001338] transition-colors"
                                    >
                                        Blog
                                    </Link>
                                </li>
                                <li aria-hidden="true" className="text-slate-300">
                                    /
                                </li>
                                <li className="text-[#B8860B] font-semibold uppercase tracking-[0.12em]">
                                    {post.category}
                                </li>
                            </ol>
                        </nav>

                        <h1
                            className={twMerge(
                                SERIF,
                                'max-w-[820px] text-[30px] sm:text-[38px] lg:text-[42px] tracking-[-0.02em] leading-[1.15] text-[#001338] text-balance'
                            )}
                        >
                            {post.title}
                        </h1>

                        <p className="mt-4 max-w-[760px] text-[16.5px] sm:text-[18px] leading-[1.6] text-slate-600 font-normal">
                            {post.excerpt}
                        </p>

                        <div className="mt-6 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-[13.5px] text-slate-500">
                            <div>
                                <span className="font-semibold text-[#001338]">
                                    {post.author.name}
                                </span>
                                <span className="mx-2 text-slate-300">·</span>
                                <span>{post.author.role}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 tabular-nums">
                                <time dateTime={post.publishedAt}>
                                    {formatBlogDate(post.publishedAt)}
                                </time>
                                <span className="text-slate-300">·</span>
                                <span>{post.readingTimeMinutes} min read</span>
                                <span className="hidden sm:inline text-slate-300">·</span>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleCopyLink}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#001338] transition-colors cursor-pointer"
                                        aria-label="Copy article link"
                                    >
                                        {copiedLink ? (
                                            <>
                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                <span className="text-emerald-700">Copied</span>
                                            </>
                                        ) : (
                                            <>
                                                <Link2 className="w-3.5 h-3.5" />
                                                <span>Copy link</span>
                                            </>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleLinkedInShare}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#001338] transition-colors cursor-pointer"
                                        aria-label="Share article on LinkedIn"
                                    >
                                        <Share2 className="w-3.5 h-3.5" />
                                        <span>Share</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </header>

                    {/* HERO PRODUCT FIGURE (FULL 1120px SHARED CONTAINER WIDTH) */}
                    <div className="mb-12 sm:mb-14">
                        {post.coverGallery && post.coverGallery.length > 1 ? (
                            <BlogScreenshotSwitcher
                                key={post.slug}
                                frames={post.coverGallery}
                                onZoomFrame={openZoomFrame}
                                variant="hero"
                            />
                        ) : (
                            <figure>
                                <button
                                    type="button"
                                    onClick={() =>
                                        openZoomFrame(
                                            [
                                                {
                                                    label: post.shortTitle,
                                                    src: post.coverImage.src,
                                                    alt: post.coverImage.alt,
                                                    caption: post.coverImage.caption,
                                                },
                                            ],
                                            0
                                        )
                                    }
                                    className="group relative block w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_6px_24px_-12px_rgba(0,19,56,0.16)] hover:border-slate-300 transition-colors cursor-zoom-in text-left"
                                    aria-label={`View full-size screenshot: ${post.coverImage.alt}`}
                                >
                                    <img
                                        src={post.coverImage.src}
                                        alt={post.coverImage.alt}
                                        className="w-full h-auto block [image-rendering:-webkit-optimize-contrast]"
                                    />
                                    <span className="pointer-events-none absolute right-3.5 bottom-3.5 inline-flex items-center gap-1.5 rounded-md bg-[#001338]/85 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Maximize2 className="w-3 h-3" />
                                        View full size
                                    </span>
                                </button>
                                <figcaption className="mt-3 text-[13.5px] leading-relaxed text-slate-500 max-w-[74ch]">
                                    {post.coverImage.caption}
                                </figcaption>
                            </figure>
                        )}
                    </div>

                    {/* 12-COLUMN READING GRID: LEFT PROSE (8 COLS) + RIGHT STICKY TOC RAIL (4 COLS) */}
                    <div className="pb-18 sm:pb-22 grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
                        {/* Main Article Prose Column (Left-Aligned Directly Under Header & Hero) */}
                        <article className="lg:col-span-8 min-w-0">
                            {/* Mobile Table of Contents */}
                            <details className="lg:hidden mb-8 border-y border-slate-200 py-3.5 group">
                                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.14em] text-[#001338]">
                                    <span>Contents</span>
                                    <ChevronDown className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180" />
                                </summary>
                                <ol className="mt-3.5 space-y-2.5 text-sm">
                                    {post.sections.map((section) => (
                                        <li key={section.id}>
                                            <a
                                                href={`#${section.id}`}
                                                className="text-slate-600 hover:text-[#001338] block"
                                            >
                                                {section.heading}
                                            </a>
                                        </li>
                                    ))}
                                    {post.faqs.length > 0 && (
                                        <li>
                                            <a
                                                href="#frequently-asked-questions"
                                                className="text-slate-600 hover:text-[#001338] block"
                                            >
                                                Frequently Asked Questions
                                            </a>
                                        </li>
                                    )}
                                </ol>
                            </details>

                            {/* Executive Summary ("In Brief") */}
                            <section
                                aria-label="Key takeaways"
                                className="border-y border-slate-200 py-5 mb-10"
                            >
                                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-3">
                                    In Brief
                                </div>
                                <ul className="space-y-2.5">
                                    {post.keyTakeaways.map((item, idx) => (
                                        <li
                                            key={idx}
                                            className="flex items-start gap-3 text-[15px] leading-[1.65] text-slate-700"
                                        >
                                            <span
                                                aria-hidden="true"
                                                className="text-slate-400 select-none"
                                            >
                                                •
                                            </span>
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>

                            {/* Article Sections */}
                            <div className="space-y-11">
                                {post.sections.map((section, sectionIdx) => (
                                    <div key={section.id}>
                                        <section
                                            id={section.id}
                                            className="scroll-mt-28 space-y-4"
                                        >
                                            <h2
                                                className={twMerge(
                                                    SERIF,
                                                    'text-[24px] sm:text-[28px] tracking-[-0.015em] leading-[1.24] text-[#001338]'
                                                )}
                                            >
                                                {section.heading}
                                            </h2>
                                            <div className="space-y-4">
                                                {section.blocks.map((block, idx) => (
                                                    <BlogContentBlock
                                                        key={idx}
                                                        block={block}
                                                        onZoomFrame={openZoomFrame}
                                                    />
                                                ))}
                                            </div>
                                        </section>

                                        {/* Contextual Mid-Article Inline CTA */}
                                        {sectionIdx === 1 && post.sections.length >= 4 && (
                                            <aside
                                                aria-label="Try TrackOwl"
                                                className="mt-11 rounded-lg border border-slate-200 bg-[#F8FAFC] px-6 py-5 sm:px-7 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8860B] mb-1">
                                                        See It In Practice
                                                    </p>
                                                    <p className="text-[15px] font-semibold text-[#001338] leading-snug">
                                                        {post.cta.heading}
                                                    </p>
                                                    <p className="mt-1 text-[13.5px] text-slate-600 leading-relaxed">
                                                        Transparent time tracking, automated timesheets, and Owl Lens starting at $2.99/user.
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2.5 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => navigate('/signup')}
                                                        className="px-4 py-2 rounded-lg bg-[#001338] text-white text-xs sm:text-sm font-semibold hover:bg-[#18315e] transition-colors cursor-pointer whitespace-nowrap"
                                                    >
                                                        {post.cta.primaryLabel}
                                                    </button>
                                                    <Link
                                                        to="/tools"
                                                        className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-[#001338] text-xs sm:text-sm font-semibold hover:border-[#001338] transition-colors whitespace-nowrap"
                                                    >
                                                        Free calculators
                                                    </Link>
                                                </div>
                                            </aside>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {/* Frequently Asked Questions */}
                            {post.faqs.length > 0 && (
                                <section
                                    id="frequently-asked-questions"
                                    className="scroll-mt-28 mt-14 pt-10 border-t border-slate-200"
                                >
                                    <h2
                                        className={twMerge(
                                            SERIF,
                                            'text-[24px] sm:text-[28px] tracking-[-0.015em] text-[#001338] mb-5'
                                        )}
                                    >
                                        Frequently Asked Questions
                                    </h2>
                                    <div className="divide-y divide-slate-200 border-y border-slate-200">
                                        {post.faqs.map((faq, idx) => (
                                            <details
                                                key={`${post.slug}-faq-${idx}`}
                                                open={idx === 0}
                                                className="group py-4"
                                            >
                                                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none text-[16px] sm:text-[16.5px] font-semibold text-[#001338]">
                                                    <span>{faq.question}</span>
                                                    <ChevronDown className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                                                </summary>
                                                <div className="pt-2.5 text-[15px] leading-[1.72] text-slate-600 pr-6">
                                                    {faq.answer}
                                                </div>
                                            </details>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* Author Bio & Editorial Standards (E-E-A-T) */}
                            <section
                                aria-label="About the author"
                                className="mt-12 pt-8 border-t border-slate-200 flex flex-col sm:flex-row items-start gap-4"
                            >
                                <div className="w-11 h-11 rounded-full bg-[#001338] text-white font-editorial-serif text-lg font-medium flex items-center justify-center shrink-0">
                                    TO
                                </div>
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                                        <h3 className="text-[15px] font-semibold text-[#001338]">
                                            {post.author.name}
                                        </h3>
                                        <span className="text-xs font-medium text-slate-500">
                                            {post.author.role}
                                        </span>
                                    </div>
                                    <p className="mt-1.5 text-[14px] leading-[1.68] text-slate-600">
                                        Researched and verified against live TrackOwl product workflows by our workforce operations and engineering team. Last reviewed on{' '}
                                        <time dateTime={post.updatedAt}>
                                            {formatBlogDate(post.updatedAt)}
                                        </time>
                                        .
                                    </p>
                                </div>
                            </section>

                            {/* End-of-Article Editorial CTA */}
                            <section className="mt-10 pt-9 border-t-2 border-[#001338]">
                                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-2">
                                    {post.cta.eyebrow}
                                </span>
                                <h2
                                    className={twMerge(
                                        SERIF,
                                        'text-2xl sm:text-[28px] tracking-[-0.015em] leading-[1.22] text-[#001338] mb-2.5'
                                    )}
                                >
                                    {post.cta.heading}
                                </h2>
                                <p className="text-[15.5px] leading-[1.7] text-slate-600 mb-6 max-w-[56ch]">
                                    {post.cta.description}
                                </p>
                                <div className="flex flex-wrap items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => navigate('/signup')}
                                        className="px-5 py-2.5 rounded-lg bg-[#001338] text-white text-sm font-semibold hover:bg-[#18315e] transition-colors cursor-pointer"
                                    >
                                        {post.cta.primaryLabel}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={openDemoModal}
                                        className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-[#001338] text-sm font-semibold hover:border-[#001338] transition-colors cursor-pointer"
                                    >
                                        {post.cta.secondaryLabel}
                                    </button>
                                    <Link
                                        to="/#features"
                                        className="px-2 py-2 text-sm font-semibold text-slate-600 hover:text-[#001338] inline-flex items-center gap-1 transition-colors"
                                    >
                                        Explore TrackOwl <ArrowRight className="w-3.5 h-3.5" />
                                    </Link>
                                </div>
                            </section>

                            {/* Editorial Newsletter Capture */}
                            <BlogNewsletterBox
                                source={`article:${post.slug}`}
                                compact
                                className="mt-10"
                            />
                        </article>

                        {/* Right Sticky Editorial Rail (Aligned to Right Edge of Hero & Grid) */}
                        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-28 lg:pl-8 lg:border-l lg:border-slate-200/80 space-y-8">
                            <nav aria-label="Table of contents">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400 mb-3.5">
                                    On This Page
                                </div>
                                <ol className="space-y-2.5 text-[13.5px] leading-snug">
                                    {post.sections.map((section) => {
                                        const isActive = activeSectionId === section.id;
                                        return (
                                            <li key={section.id}>
                                                <a
                                                    href={`#${section.id}`}
                                                    className={twMerge(
                                                        'block transition-colors pl-2.5 -ml-2.5 border-l-2',
                                                        isActive
                                                            ? 'border-[#B8860B] text-[#001338] font-semibold'
                                                            : 'border-transparent text-slate-600 hover:text-[#001338]'
                                                    )}
                                                >
                                                    {section.heading}
                                                </a>
                                            </li>
                                        );
                                    })}
                                    {post.faqs.length > 0 && (
                                        <li>
                                            <a
                                                href="#frequently-asked-questions"
                                                className={twMerge(
                                                    'block transition-colors pl-2.5 -ml-2.5 border-l-2',
                                                    activeSectionId === 'frequently-asked-questions'
                                                        ? 'border-[#B8860B] text-[#001338] font-semibold'
                                                        : 'border-transparent text-slate-600 hover:text-[#001338]'
                                                )}
                                            >
                                                Frequently Asked Questions
                                            </a>
                                        </li>
                                    )}
                                </ol>
                            </nav>

                            <div className="pt-6 border-t border-slate-200 space-y-3">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B]">
                                    TrackOwl
                                </div>
                                <p className="text-[13.5px] leading-relaxed text-slate-600">
                                    Transparent time tracking, automated timesheets, and Owl Lens analytics starting at $2.99/user.
                                </p>
                                <div className="flex flex-col items-start gap-2 pt-1 text-[13.5px] font-semibold">
                                    <button
                                        type="button"
                                        onClick={() => navigate('/signup')}
                                        className="text-[#001338] hover:text-[#B8860B] inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    >
                                        Start free trial <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={openDemoModal}
                                        className="text-slate-500 hover:text-[#001338] inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    >
                                        Request a demo <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                    <Link
                                        to="/tools"
                                        className="text-slate-500 hover:text-[#001338] inline-flex items-center gap-1.5 transition-colors pt-1"
                                    >
                                        <Calculator className="w-3.5 h-3.5" />
                                        Free ROI &amp; timesheet tools
                                    </Link>
                                </div>
                            </div>
                        </aside>
                    </div>
                </div>

                {/* RELATED READING (EXACT SAME 1120px ALIGNMENT AXIS) */}
                <section className="bg-[#F8FAFC] border-t border-slate-200 py-14 sm:py-16">
                    <div className="mx-auto max-w-[1120px] px-6 lg:px-10">
                        <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 mb-8 border-b border-slate-200">
                            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#001338]">
                                Related Reading
                            </h2>
                            <Link
                                to="/blog"
                                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#001338] hover:text-[#B8860B] transition-colors"
                            >
                                All {BLOG_POSTS.length} articles
                                <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                            {relatedPosts.map((related) => (
                                <article key={related.slug} className="group flex flex-col">
                                    <Link
                                        to={`/blog/${related.slug}`}
                                        aria-label={related.title}
                                        className="block mb-4"
                                    >
                                        <EditorialThumbnail
                                            src={related.coverImage.src}
                                            alt={related.coverImage.alt}
                                            aspect="16/10"
                                        />
                                    </Link>

                                    <div className="flex items-center gap-2 text-xs mb-2">
                                        <span className="font-semibold uppercase tracking-[0.12em] text-[#B8860B]">
                                            {related.category}
                                        </span>
                                        <span className="text-slate-300">·</span>
                                        <span className="text-slate-500 tabular-nums">
                                            {related.readingTimeMinutes} min read
                                        </span>
                                    </div>

                                    <h3
                                        className={twMerge(
                                            SERIF,
                                            'text-[20px] leading-[1.28] text-[#001338] group-hover:text-blue-900 transition-colors mb-2'
                                        )}
                                    >
                                        <Link to={`/blog/${related.slug}`}>
                                            {related.title}
                                        </Link>
                                    </h3>

                                    <p className="text-sm leading-relaxed text-slate-600 line-clamp-2">
                                        {related.excerpt}
                                    </p>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>
            </main>

            <Footer onContactClick={openGeneralContactModal} />

            <ContactModal
                isOpen={isContactOpen}
                onClose={() => setIsContactOpen(false)}
                initialRequestType={contactType}
            />

            {lightbox && lightbox.frames[lightbox.index] && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={lightbox.frames[lightbox.index].alt}
                    onClick={() => setLightbox(null)}
                    className="fixed inset-0 z-[200] bg-[#001338]/92 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 cursor-zoom-out"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="relative max-w-[1360px] w-full max-h-[92vh] flex flex-col cursor-default"
                    >
                        <div className="mb-3 flex items-center justify-between gap-4">
                            {lightbox.frames.length > 1 ? (
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-white/90">
                                        {lightbox.frames[lightbox.index].label}
                                    </span>
                                    <span className="text-xs text-slate-400 tabular-nums">
                                        ({lightbox.index + 1} / {lightbox.frames.length})
                                    </span>
                                </div>
                            ) : (
                                <span />
                            )}

                            <div className="flex items-center gap-2">
                                {lightbox.frames.length > 1 && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setLightbox((prev) =>
                                                    prev
                                                        ? {
                                                              ...prev,
                                                              index:
                                                                  (prev.index - 1 + prev.frames.length) %
                                                                  prev.frames.length,
                                                          }
                                                        : null
                                                )
                                            }
                                            aria-label="Previous full-size screenshot"
                                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                                        >
                                            <ChevronLeft className="w-4 h-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setLightbox((prev) =>
                                                    prev
                                                        ? {
                                                              ...prev,
                                                              index: (prev.index + 1) % prev.frames.length,
                                                          }
                                                        : null
                                                )
                                            }
                                            aria-label="Next full-size screenshot"
                                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                                        >
                                            <ChevronRight className="w-4 h-4" />
                                        </button>
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setLightbox(null)}
                                    aria-label="Close full-size screenshot"
                                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                    Close
                                </button>
                            </div>
                        </div>

                        <div className="overflow-auto rounded-lg border border-white/15 bg-white shadow-2xl">
                            <img
                                src={lightbox.frames[lightbox.index].src}
                                alt={lightbox.frames[lightbox.index].alt}
                                className="w-full h-auto block"
                            />
                        </div>
                        <p className="mt-3 text-xs sm:text-sm text-slate-300 text-center">
                            {lightbox.frames[lightbox.index].caption}
                        </p>
                    </div>
                </div>
            )}
        </div>
    );
}
