import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import {
    BLOG_POSTS,
    formatBlogDate,
    getBlogPostBySlug,
    getRelatedBlogPosts,
    type BlogBlock,
} from '../data/blogPosts';
import { SITE_ORIGIN, useSeo } from '../lib/useSeo';
import {
    BlogHeader,
    EditorialThumbnail,
    InlineMarkdown,
} from '../components/blog/BlogChrome';
import { BlogDiagram } from '../components/blog/BlogDiagrams';
import { Footer } from '../components/Footer';
import { ContactModal } from './Landing';

const SERIF = "font-['Newsreader',Georgia,serif]";

function BlogContentBlock({ block }: { block: BlogBlock }) {
    if (block.type === 'paragraph') {
        return (
            <p className="text-[17px] sm:text-[17.5px] leading-[1.82] text-[#1e293b]">
                <InlineMarkdown text={block.text} />
            </p>
        );
    }

    if (block.type === 'subheading') {
        return (
            <h3 className="text-[19px] sm:text-[20px] font-semibold tracking-[-0.01em] text-[#001338] pt-4">
                {block.text}
            </h3>
        );
    }

    if (block.type === 'quote') {
        return (
            <blockquote className="my-10 border-l-2 border-[#B8860B] pl-6 sm:pl-8 py-1">
                <p
                    className={twMerge(
                        SERIF,
                        'italic text-[22px] sm:text-[25px] leading-[1.42] text-[#001338]'
                    )}
                >
                    &ldquo;{block.text}&rdquo;
                </p>
                {block.attribution && (
                    <footer className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                        — {block.attribution}
                    </footer>
                )}
            </blockquote>
        );
    }

    if (block.type === 'figure') {
        return (
            <figure className="my-10">
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 sm:p-4">
                    <img
                        src={block.src}
                        alt={block.alt}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-auto rounded-[4px] border border-slate-200/70 bg-white block"
                    />
                </div>
                <figcaption className="mt-3 text-[13.5px] leading-relaxed text-slate-500">
                    {block.caption}
                </figcaption>
            </figure>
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
                <ol className="my-6 divide-y divide-slate-200/80 border-y border-slate-200/80">
                    {block.items.map((item, idx) => (
                        <li
                            key={idx}
                            className="py-4 sm:py-5 flex items-baseline gap-4 sm:gap-5"
                        >
                            <span className="font-mono text-xs font-semibold text-[#B8860B] tabular-nums shrink-0">
                                {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="text-[16px] sm:text-[16.5px] leading-[1.75] text-[#1e293b]">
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
            <ul className="my-5 space-y-3.5 pl-1">
                {block.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-3.5">
                        <span
                            aria-hidden="true"
                            className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#B8860B]"
                        />
                        <div className="text-[16.5px] sm:text-[17px] leading-[1.76] text-[#1e293b]">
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
            <aside className="my-9 border-l-2 border-[#001338] bg-[#F8FAFC] px-6 py-5 sm:px-7 sm:py-6">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8860B] mb-2">
                    {block.label}
                </span>
                <h4 className="text-[17px] sm:text-[18px] font-semibold text-[#001338] mb-2 leading-snug">
                    {block.title}
                </h4>
                <p className="text-[15.5px] leading-[1.72] text-slate-600">
                    <InlineMarkdown text={block.text} />
                </p>
            </aside>
        );
    }

    if (block.type === 'comparison') {
        return (
            <div className="my-9 overflow-x-auto border-y border-slate-200">
                <table className="w-full min-w-[540px] text-left border-collapse">
                    <thead>
                        <tr className="border-b border-slate-200 bg-[#F8FAFC]">
                            {block.headers.map((header, idx) => (
                                <th
                                    key={idx}
                                    scope="col"
                                    className={twMerge(
                                        'px-4 py-3.5 text-xs font-semibold uppercase tracking-[0.08em]',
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

    const post = useMemo(() => getBlogPostBySlug(slug), [slug]);
    const relatedPosts = useMemo(
        () => (post ? getRelatedBlogPosts(post, 3) : BLOG_POSTS.slice(0, 3)),
        [post]
    );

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
                    headline: post.title,
                    description: post.metaDescription,
                    image: `${SITE_ORIGIN}${post.coverImage.src}`,
                    datePublished: post.publishedAt,
                    dateModified: post.updatedAt,
                    articleSection: post.category,
                    keywords: post.keywords.join(', '),
                    author: {
                        '@type': 'Organization',
                        name: post.author.name,
                        url: SITE_ORIGIN,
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
            <div className="light min-h-screen bg-white font-sans text-slate-900 flex flex-col justify-between">
                <BlogHeader />

                <main className="flex-1 pt-28 sm:pt-32 lg:pt-36">
                    <div className="mx-auto max-w-[1160px] px-6 lg:px-10 py-14 sm:py-20">
                        <div className="max-w-xl border-b border-slate-200 pb-12 mb-12">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-3">
                                404 · Article Not Found
                            </p>
                            <h1
                                className={twMerge(
                                    SERIF,
                                    'text-3xl sm:text-4xl font-medium text-[#001338] mb-4'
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
                                            'text-xl font-medium leading-snug text-[#001338] group-hover:text-blue-900 transition-colors'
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
        <div className="light min-h-screen bg-white font-sans text-slate-900 flex flex-col justify-between">
            <BlogHeader />

            <main className="flex-1 pt-28 sm:pt-32 lg:pt-36">
                {/* EDITORIAL ARTICLE HEADER */}
                <header className="mx-auto max-w-[780px] px-6 lg:px-8 pt-8 sm:pt-12 pb-10">
                    <nav aria-label="Breadcrumb" className="mb-6">
                        <ol className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                            <li>
                                <Link to="/blog" className="hover:text-[#001338] transition-colors">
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
                            'text-[34px] sm:text-[44px] lg:text-[50px] font-medium tracking-[-0.025em] leading-[1.1] text-[#001338]'
                        )}
                    >
                        {post.title}
                    </h1>

                    <p className="mt-5 text-lg sm:text-[20px] leading-[1.58] text-slate-600 font-normal">
                        {post.excerpt}
                    </p>

                    <div className="mt-8 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-[13.5px] text-slate-500">
                        <div>
                            <span className="font-semibold text-[#001338]">
                                {post.author.name}
                            </span>
                            <span className="mx-2 text-slate-300">·</span>
                            <span>{post.author.role}</span>
                        </div>
                        <div className="flex items-center gap-2.5 tabular-nums">
                            <time dateTime={post.publishedAt}>
                                {formatBlogDate(post.publishedAt)}
                            </time>
                            <span className="text-slate-300">·</span>
                            <span>{post.readingTimeMinutes} min read</span>
                        </div>
                    </div>
                </header>

                {/* HERO PRODUCT FIGURE */}
                <div className="mx-auto max-w-[1040px] px-6 lg:px-10 mb-14 sm:mb-16">
                    <figure>
                        <div className="overflow-hidden rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 sm:p-4">
                            <img
                                src={post.coverImage.src}
                                alt={post.coverImage.alt}
                                className="w-full h-auto max-h-[560px] rounded-[4px] border border-slate-200/70 bg-white object-cover object-top block"
                            />
                        </div>
                        <figcaption className="mt-3 text-[13.5px] leading-relaxed text-slate-500 max-w-[74ch]">
                            {post.coverImage.caption}
                        </figcaption>
                    </figure>
                </div>

                {/* READING GRID: QUIET STICKY TOC + COMFORTABLE 680px PROSE COLUMN */}
                <div className="mx-auto max-w-[1160px] px-6 lg:px-10 pb-20 sm:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-12 xl:gap-16 items-start">
                    {/* Left Sticky Editorial Rail */}
                    <aside className="hidden lg:block lg:col-span-3 lg:sticky lg:top-32 space-y-10">
                        <nav aria-label="Table of contents">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400 mb-4">
                                Contents
                            </div>
                            <ol className="space-y-3 border-l border-slate-200 pl-4 text-[13.5px] leading-snug">
                                {post.sections.map((section) => (
                                    <li key={section.id}>
                                        <a
                                            href={`#${section.id}`}
                                            className="text-slate-500 hover:text-[#001338] transition-colors block"
                                        >
                                            {section.heading}
                                        </a>
                                    </li>
                                ))}
                                {post.faqs.length > 0 && (
                                    <li>
                                        <a
                                            href="#frequently-asked-questions"
                                            className="text-slate-500 hover:text-[#001338] transition-colors block"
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
                            </div>
                        </div>
                    </aside>

                    {/* Main Article Prose Column */}
                    <article className="lg:col-span-9 min-w-0">
                        <div className="max-w-[680px]">
                            {/* Mobile Table of Contents */}
                            <details className="lg:hidden mb-9 border-y border-slate-200 py-4 group">
                                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.14em] text-[#001338]">
                                    <span>Contents</span>
                                    <ChevronDown className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180" />
                                </summary>
                                <ol className="mt-4 space-y-2.5 text-sm">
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
                                className="border-y border-slate-200 py-6 mb-12"
                            >
                                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-3.5">
                                    In Brief
                                </div>
                                <ul className="space-y-2.5">
                                    {post.keyTakeaways.map((item, idx) => (
                                        <li
                                            key={idx}
                                            className="flex items-start gap-3 text-[15.5px] leading-[1.65] text-slate-700"
                                        >
                                            <span
                                                aria-hidden="true"
                                                className="text-slate-400 select-none"
                                            >
                                                —
                                            </span>
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>

                            {/* Article Sections */}
                            <div className="space-y-14">
                                {post.sections.map((section) => (
                                    <section
                                        key={section.id}
                                        id={section.id}
                                        className="scroll-mt-32 space-y-5"
                                    >
                                        <h2
                                            className={twMerge(
                                                SERIF,
                                                'text-[28px] sm:text-[32px] font-medium tracking-[-0.015em] leading-[1.2] text-[#001338]'
                                            )}
                                        >
                                            {section.heading}
                                        </h2>
                                        <div className="space-y-5">
                                            {section.blocks.map((block, idx) => (
                                                <BlogContentBlock key={idx} block={block} />
                                            ))}
                                        </div>
                                    </section>
                                ))}
                            </div>

                            {/* Frequently Asked Questions */}
                            {post.faqs.length > 0 && (
                                <section
                                    id="frequently-asked-questions"
                                    className="scroll-mt-32 mt-16 pt-12 border-t border-slate-200"
                                >
                                    <h2
                                        className={twMerge(
                                            SERIF,
                                            'text-[28px] sm:text-[32px] font-medium tracking-[-0.015em] text-[#001338] mb-6'
                                        )}
                                    >
                                        Frequently Asked Questions
                                    </h2>
                                    <div className="divide-y divide-slate-200 border-y border-slate-200">
                                        {post.faqs.map((faq, idx) => (
                                            <details
                                                key={`${post.slug}-faq-${idx}`}
                                                open={idx === 0}
                                                className="group py-4 sm:py-5"
                                            >
                                                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none text-[16.5px] sm:text-[17px] font-semibold text-[#001338]">
                                                    <span>{faq.question}</span>
                                                    <ChevronDown className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                                                </summary>
                                                <div className="pt-3 text-[15.5px] leading-[1.75] text-slate-600 pr-6">
                                                    {faq.answer}
                                                </div>
                                            </details>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* End-of-Article Editorial CTA */}
                            <section className="mt-16 pt-10 border-t-2 border-[#001338]">
                                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-2.5">
                                    {post.cta.eyebrow}
                                </span>
                                <h2
                                    className={twMerge(
                                        SERIF,
                                        'text-2xl sm:text-[32px] font-medium tracking-[-0.015em] leading-[1.2] text-[#001338] mb-3'
                                    )}
                                >
                                    {post.cta.heading}
                                </h2>
                                <p className="text-base leading-[1.7] text-slate-600 mb-7 max-w-[56ch]">
                                    {post.cta.description}
                                </p>
                                <div className="flex flex-wrap items-center gap-3.5">
                                    <button
                                        type="button"
                                        onClick={() => navigate('/signup')}
                                        className="px-6 py-3 rounded-lg bg-[#001338] text-white text-sm font-semibold hover:bg-[#18315e] transition-colors cursor-pointer"
                                    >
                                        {post.cta.primaryLabel}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={openDemoModal}
                                        className="px-6 py-3 rounded-lg border border-slate-300 bg-white text-[#001338] text-sm font-semibold hover:border-[#001338] transition-colors cursor-pointer"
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
                        </div>
                    </article>
                </div>

                {/* RELATED READING */}
                <section className="bg-[#F8FAFC] border-t border-slate-200 py-16 sm:py-20">
                    <div className="mx-auto max-w-[1160px] px-6 lg:px-10">
                        <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 mb-10 border-b border-slate-200">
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

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
                            {relatedPosts.map((related) => (
                                <article key={related.slug} className="group flex flex-col">
                                    <Link
                                        to={`/blog/${related.slug}`}
                                        aria-label={related.title}
                                        className="block mb-5"
                                    >
                                        <EditorialThumbnail
                                            src={related.coverImage.src}
                                            alt={related.coverImage.alt}
                                            aspect="16/10"
                                        />
                                    </Link>

                                    <div className="flex items-center gap-2 text-xs mb-2.5">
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
                                            'text-[21px] font-medium leading-[1.28] text-[#001338] group-hover:text-blue-900 transition-colors mb-2.5'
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
        </div>
    );
}
