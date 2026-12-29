import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Calculator, Clock, Percent, Search, X } from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import {
    BLOG_CATEGORIES,
    BLOG_META as BLOG_POSTS,
    formatBlogDate,
    type BlogCategory,
    type BlogPostMeta as BlogPost,
} from '../data/blogMeta';
import { SITE_ORIGIN, useSeo } from '../lib/useSeo';
import { BlogHeader, EditorialThumbnail } from '../components/blog/BlogChrome';
import { BlogNewsletterBox } from '../components/blog/BlogNewsletterBox';
import { Footer } from '../components/Footer';
import { ContactModal } from '../components/ContactModal';

const SERIF = 'font-editorial-serif';

function EditorialIndexRow({ post }: { post: BlogPost }) {
    return (
        <article className="group py-8 sm:py-9 grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
            <div className="md:col-span-3 flex flex-row md:flex-col items-center md:items-start gap-3 md:gap-1.5 pt-0.5 text-xs">
                <span className="font-semibold uppercase tracking-[0.12em] text-[#B8860B]">
                    {post.category}
                </span>
                <span className="text-slate-300 md:hidden">·</span>
                <time dateTime={post.publishedAt} className="text-slate-500 tabular-nums">
                    {formatBlogDate(post.publishedAt)}
                </time>
                <span className="hidden md:inline text-slate-400 tabular-nums">
                    {post.readingTimeMinutes} min read
                </span>
            </div>

            <div className="md:col-span-6">
                <h3
                    className={twMerge(
                        SERIF,
                        'text-2xl sm:text-[26px] font-medium tracking-[-0.015em] leading-[1.22] text-[#001338] group-hover:text-blue-900 transition-colors mb-2.5'
                    )}
                >
                    <Link to={`/blog/${post.slug}`}>{post.title}</Link>
                </h3>
                <p className="text-[15.5px] leading-[1.68] text-slate-600 mb-3.5 max-w-[58ch]">
                    {post.excerpt}
                </p>
                <Link
                    to={`/blog/${post.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#001338] group-hover:text-[#B8860B] transition-colors"
                >
                    Read article
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
            </div>

            <div className="md:col-span-3">
                <Link to={`/blog/${post.slug}`} aria-label={post.title} className="block">
                    <EditorialThumbnail
                        src={post.coverImage.src}
                        alt={post.coverImage.alt}
                        aspect="16/10"
                    />
                </Link>
            </div>
        </article>
    );
}

export function Blog() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const rawCategory = searchParams.get('category');
    const selectedCategory: 'All' | BlogCategory =
        rawCategory && BLOG_CATEGORIES.includes(rawCategory as BlogCategory)
            ? (rawCategory as BlogCategory)
            : 'All';
    const searchQuery = searchParams.get('q') ?? '';
    const [isContactOpen, setIsContactOpen] = useState(false);
    const [contactType, setContactType] = useState<'sales' | 'demo' | 'general'>('demo');

    const setSelectedCategory = (category: 'All' | BlogCategory) => {
        const next = new URLSearchParams(searchParams);
        if (category === 'All') {
            next.delete('category');
        } else {
            next.set('category', category);
        }
        setSearchParams(next, { replace: true });
    };

    const setSearchQuery = (query: string) => {
        const next = new URLSearchParams(searchParams);
        if (!query) {
            next.delete('q');
        } else {
            next.set('q', query);
        }
        setSearchParams(next, { replace: true });
    };

    const featuredPost = useMemo(
        () => BLOG_POSTS.find((p) => p.featured) ?? BLOG_POSTS[0],
        []
    );

    const blogJsonLd = useMemo(
        () => ({
            '@context': 'https://schema.org',
            '@graph': [
                {
                    '@type': 'Blog',
                    '@id': `${SITE_ORIGIN}/blog#blog`,
                    url: `${SITE_ORIGIN}/blog`,
                    name: 'TrackOwl Journal',
                    inLanguage: 'en-US',
                    description:
                        'In-depth guides on employee time tracking, ethical screenshot monitoring, automated timesheets, attendance tracking, workforce software comparisons, and productivity analytics.',
                    publisher: {
                        '@type': 'Organization',
                        name: 'TrackOwl',
                        url: SITE_ORIGIN,
                        logo: {
                            '@type': 'ImageObject',
                            url: `${SITE_ORIGIN}/logo.png`,
                        },
                    },
                    blogPost: BLOG_POSTS.map((post) => ({
                        '@type': 'BlogPosting',
                        headline: post.title,
                        description: post.metaDescription,
                        url: `${SITE_ORIGIN}/blog/${post.slug}`,
                        image: `${SITE_ORIGIN}${post.coverImage.src}`,
                        datePublished: post.publishedAt,
                        dateModified: post.updatedAt,
                        articleSection: post.category,
                        author: {
                            '@type': 'Organization',
                            name: post.author.name,
                        },
                    })),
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
                    ],
                },
            ],
        }),
        []
    );

    useSeo({
        title: 'TrackOwl Blog | Time Tracking, Workforce Management & Comparisons',
        description:
            'Explore practical guides on employee time tracking, ethical screenshot monitoring, automated timesheets, Owl Lens analytics, and TrackOwl vs. Hubstaff, Time Doctor, and more.',
        canonicalPath: '/blog',
        ogImage: featuredPost.coverImage.src,
        ogImageAlt: featuredPost.coverImage.alt,
        keywords: [
            'employee time tracking blog',
            'workforce management guides',
            'employee productivity monitoring',
            'attendance tracking',
            'automated timesheets',
            'ethical screenshot monitoring',
            'TrackOwl vs Hubstaff',
            'TrackOwl vs Time Doctor',
            'time tracking software comparison',
        ],
        ogType: 'website',
        jsonLd: blogJsonLd,
    });

    const normalizedQuery = searchQuery.trim().toLowerCase();

    const filteredPosts = useMemo(() => {
        return BLOG_POSTS.filter((post) => {
            if (selectedCategory !== 'All' && post.category !== selectedCategory) {
                return false;
            }
            if (!normalizedQuery) return true;

            const haystack = [post.title, post.excerpt, post.category, ...post.keywords]
                .join(' ')
                .toLowerCase();
            return haystack.includes(normalizedQuery);
        });
    }, [selectedCategory, normalizedQuery]);

    const isEditorialFrontPage = selectedCategory === 'All' && !normalizedQuery;
    const secondaryPosts = useMemo(() => {
        const rest = BLOG_POSTS.filter((p) => p.slug !== featuredPost.slug);
        return rest.slice(0, 2);
    }, [featuredPost]);
    const archivePosts = useMemo(() => {
        if (!isEditorialFrontPage) return filteredPosts;
        const shown = new Set([featuredPost.slug, ...secondaryPosts.map((p) => p.slug)]);
        return BLOG_POSTS.filter((p) => !shown.has(p.slug));
    }, [isEditorialFrontPage, filteredPosts, featuredPost, secondaryPosts]);

    const openDemoModal = () => {
        setContactType('demo');
        setIsContactOpen(true);
    };

    const openGeneralContactModal = () => {
        setContactType('general');
        setIsContactOpen(true);
    };

    return (
        <div className="light blog-editorial min-h-screen bg-white font-sans text-slate-900 flex flex-col justify-between">
            <BlogHeader />

            <main className="flex-1 pt-24 sm:pt-28">
                {/* EDITORIAL MASTHEAD */}
                <section className="mx-auto max-w-[1240px] px-6 lg:px-10 pt-8 sm:pt-12 pb-10 border-b border-slate-200">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-end">
                        <div className="lg:col-span-7">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#B8860B] mb-3.5">
                                TrackOwl Journal
                            </p>
                            <h1
                                className={twMerge(
                                    SERIF,
                                    'text-4xl sm:text-5xl lg:text-[56px] font-medium tracking-[-0.025em] leading-[1.06] text-[#001338]'
                                )}
                            >
                                Workforce Operations &amp; Clarity
                            </h1>
                        </div>
                        <div className="lg:col-span-5 lg:pb-1">
                            <p className="text-base sm:text-[17px] leading-[1.65] text-slate-600 max-w-[44ch]">
                                Practical essays and product guides on accurate time tracking, transparent proof of work, automated timesheets, and exception-based analytics for distributed teams.
                            </p>
                        </div>
                    </div>
                </section>

                {/* TOPIC NAVIGATION & INLINE SEARCH */}
                <section className="mx-auto max-w-[1240px] px-6 lg:px-10 border-b border-slate-200">
                    <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-0 xl:gap-5">
                        <nav
                            aria-label="Article topics"
                            className="flex items-center gap-x-4 xl:gap-x-3 xl:flex-wrap overflow-x-auto xl:overflow-visible no-scrollbar border-b border-slate-200 xl:border-b-0 -mb-px min-w-0"
                        >
                            <button
                                type="button"
                                onClick={() => setSelectedCategory('All')}
                                className={twMerge(
                                    'shrink-0 py-3.5 text-[12.5px] font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                                    selectedCategory === 'All'
                                        ? 'border-[#001338] text-[#001338] font-semibold'
                                        : 'border-transparent text-slate-500 hover:text-[#001338]'
                                )}
                            >
                                All
                            </button>
                            {BLOG_CATEGORIES.map((category) => {
                                const isActive = selectedCategory === category;
                                return (
                                    <button
                                        key={category}
                                        type="button"
                                        onClick={() => setSelectedCategory(category)}
                                        className={twMerge(
                                            'shrink-0 py-3.5 text-[12.5px] font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                                            isActive
                                                ? 'border-[#001338] text-[#001338] font-semibold'
                                                : 'border-transparent text-slate-500 hover:text-[#001338]'
                                        )}
                                    >
                                        {category}
                                    </button>
                                );
                            })}
                        </nav>

                        <div className="relative w-full sm:w-64 xl:w-48 shrink-0 py-2.5 xl:py-0">
                            <Search className="w-4 h-4 text-slate-400 absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search articles..."
                                aria-label="Search blog articles"
                                className="w-full bg-transparent border-b border-slate-200 focus:border-[#001338] pl-6 pr-6 py-2 text-sm text-[#001338] placeholder:text-slate-400 focus:outline-none transition-colors"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear search"
                                    className="absolute right-0 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#001338] cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                    </div>
                </section>

                {/* EDITORIAL FRONT PAGE OR FILTERED INDEX */}
                <div className="mx-auto max-w-[1240px] px-6 lg:px-10">
                    {isEditorialFrontPage ? (
                        <>
                            {/* 1. FEATURED LEAD STORY */}
                            <article className="group py-12 sm:py-16 border-b border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
                                <div className="lg:col-span-7">
                                    <Link
                                        to={`/blog/${featuredPost.slug}`}
                                        aria-label={featuredPost.title}
                                        className="block"
                                    >
                                        <EditorialThumbnail
                                            src={featuredPost.coverImage.src}
                                            alt={featuredPost.coverImage.alt}
                                            aspect="16/10"
                                            priority
                                        />
                                    </Link>
                                </div>

                                <div className="lg:col-span-5 flex flex-col">
                                    <div className="flex items-center gap-2.5 text-xs mb-4">
                                        <span className="font-semibold uppercase tracking-[0.14em] text-[#B8860B]">
                                            Featured · {featuredPost.category}
                                        </span>
                                        <span className="text-slate-300">·</span>
                                        <span className="text-slate-500 tabular-nums">
                                            {featuredPost.readingTimeMinutes} min read
                                        </span>
                                    </div>

                                    <h2
                                        className={twMerge(
                                            SERIF,
                                            'text-3xl sm:text-[36px] font-medium tracking-[-0.02em] leading-[1.16] text-[#001338] group-hover:text-blue-900 transition-colors mb-4'
                                        )}
                                    >
                                        <Link to={`/blog/${featuredPost.slug}`}>
                                            {featuredPost.title}
                                        </Link>
                                    </h2>

                                    <p className="text-base sm:text-[16.5px] leading-[1.7] text-slate-600 mb-6">
                                        {featuredPost.excerpt}
                                    </p>

                                    <div className="flex items-center justify-between gap-4 pt-5 border-t border-slate-200 text-xs text-slate-500">
                                        <span className="tabular-nums">
                                            {featuredPost.author.name} ·{' '}
                                            <time dateTime={featuredPost.publishedAt}>
                                                {formatBlogDate(featuredPost.publishedAt)}
                                            </time>
                                        </span>
                                        <Link
                                            to={`/blog/${featuredPost.slug}`}
                                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#001338] group-hover:text-[#B8860B] transition-colors"
                                        >
                                            Read essay
                                            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                                        </Link>
                                    </div>
                                </div>
                            </article>

                            {/* 2. TWO-COLUMN EDITORIAL SPREAD */}
                            <section
                                aria-label="Editor highlights"
                                className="py-12 sm:py-16 border-b border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-0 lg:divide-x lg:divide-slate-200"
                            >
                                {secondaryPosts.map((post, idx) => (
                                    <article
                                        key={post.slug}
                                        className={twMerge(
                                            'group flex flex-col',
                                            idx === 0 ? 'lg:pr-12' : 'lg:pl-12'
                                        )}
                                    >
                                        <Link
                                            to={`/blog/${post.slug}`}
                                            aria-label={post.title}
                                            className="block mb-6"
                                        >
                                            <EditorialThumbnail
                                                src={post.coverImage.src}
                                                alt={post.coverImage.alt}
                                                aspect="16/10"
                                            />
                                        </Link>

                                        <div className="flex items-center gap-2.5 text-xs mb-3">
                                            <span className="font-semibold uppercase tracking-[0.12em] text-[#B8860B]">
                                                {post.category}
                                            </span>
                                            <span className="text-slate-300">·</span>
                                            <time
                                                dateTime={post.publishedAt}
                                                className="text-slate-500 tabular-nums"
                                            >
                                                {formatBlogDate(post.publishedAt)}
                                            </time>
                                            <span className="text-slate-300">·</span>
                                            <span className="text-slate-500 tabular-nums">
                                                {post.readingTimeMinutes} min read
                                            </span>
                                        </div>

                                        <h2
                                            className={twMerge(
                                                SERIF,
                                                'text-2xl sm:text-[28px] font-medium tracking-[-0.015em] leading-[1.2] text-[#001338] group-hover:text-blue-900 transition-colors mb-3'
                                            )}
                                        >
                                            <Link to={`/blog/${post.slug}`}>{post.title}</Link>
                                        </h2>

                                        <p className="text-[15.5px] leading-[1.68] text-slate-600 mb-5 flex-1">
                                            {post.excerpt}
                                        </p>

                                        <Link
                                            to={`/blog/${post.slug}`}
                                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#001338] group-hover:text-[#B8860B] transition-colors"
                                        >
                                            Read article
                                            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                                        </Link>
                                    </article>
                                ))}
                            </section>

                            {/* 3. HORIZONTAL ARCHIVE INDEX */}
                            <section aria-label="More guides" className="py-12 sm:py-16">
                                <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#001338]">
                                    <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#001338]">
                                        More Guides &amp; Playbooks
                                    </h2>
                                    <span className="text-xs text-slate-500 tabular-nums">
                                        {BLOG_POSTS.length} published articles
                                    </span>
                                </div>
                                <div className="divide-y divide-slate-200">
                                    {archivePosts.map((post) => (
                                        <EditorialIndexRow key={post.slug} post={post} />
                                    ))}
                                </div>
                            </section>
                        </>
                    ) : (
                        <section className="py-10 sm:py-14">
                            <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-[#001338]">
                                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#001338]">
                                    {selectedCategory === 'All'
                                        ? `Search results for "${searchQuery.trim()}"`
                                        : selectedCategory}
                                </h2>
                                <span className="text-xs text-slate-500 tabular-nums">
                                    {filteredPosts.length}{' '}
                                    {filteredPosts.length === 1 ? 'article' : 'articles'}
                                </span>
                            </div>

                            {filteredPosts.length === 0 ? (
                                <div className="py-16 text-center max-w-md mx-auto">
                                    <p
                                        className={twMerge(
                                            SERIF,
                                            'text-2xl text-[#001338] mb-2'
                                        )}
                                    >
                                        No articles match that filter.
                                    </p>
                                    <p className="text-sm text-slate-500 mb-6">
                                        Try another topic or reset to browse all TrackOwl workforce guides.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearchQuery('');
                                            setSelectedCategory('All');
                                        }}
                                        className="text-sm font-semibold text-[#001338] underline underline-offset-4 hover:text-[#B8860B] cursor-pointer"
                                    >
                                        View all {BLOG_POSTS.length} articles
                                    </button>
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-200">
                                    {filteredPosts.map((post) => (
                                        <EditorialIndexRow key={post.slug} post={post} />
                                    ))}
                                </div>
                            )}
                        </section>
                    )}
                </div>

                {/* FREE WORKFORCE CALCULATORS & TEMPLATES STRIP */}
                <section
                    aria-label="Free workforce calculators and templates"
                    className="mx-auto max-w-[1240px] px-6 lg:px-10 py-14 border-t border-slate-200"
                >
                    <div className="flex flex-wrap items-baseline justify-between gap-4 mb-8">
                        <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-1.5">
                                Interactive Tools &amp; Templates
                            </p>
                            <h2
                                className={twMerge(
                                    SERIF,
                                    'text-2xl sm:text-[30px] font-medium tracking-[-0.02em] text-[#001338]'
                                )}
                            >
                                Free workforce calculators for operations leaders
                            </h2>
                        </div>
                        <Link
                            to="/tools"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#001338] hover:text-[#B8860B] transition-colors"
                        >
                            Explore all tools
                            <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <Link
                            to="/tools/roi-calculator"
                            className="group rounded-lg border border-slate-200 bg-white p-6 hover:border-[#001338] transition-colors flex flex-col justify-between"
                        >
                            <div>
                                <div className="w-9 h-9 rounded-md bg-[#F8FAFC] border border-slate-200 flex items-center justify-center text-[#001338] mb-4">
                                    <Calculator className="w-4 h-4" />
                                </div>
                                <h3 className="text-base font-semibold text-[#001338] group-hover:text-blue-900 mb-1.5">
                                    Time-Tracking ROI Calculator
                                </h3>
                                <p className="text-sm text-slate-600 leading-relaxed">
                                    Estimate recovered billable hours and annual admin savings for your team size.
                                </p>
                            </div>
                            <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#001338] group-hover:text-[#B8860B]">
                                Calculate ROI <ArrowRight className="w-3 h-3" />
                            </span>
                        </Link>

                        <Link
                            to="/tools/timesheet-calculator"
                            className="group rounded-lg border border-slate-200 bg-white p-6 hover:border-[#001338] transition-colors flex flex-col justify-between"
                        >
                            <div>
                                <div className="w-9 h-9 rounded-md bg-[#F8FAFC] border border-slate-200 flex items-center justify-center text-[#001338] mb-4">
                                    <Clock className="w-4 h-4" />
                                </div>
                                <h3 className="text-base font-semibold text-[#001338] group-hover:text-blue-900 mb-1.5">
                                    Timesheet &amp; Overtime Calculator
                                </h3>
                                <p className="text-sm text-slate-600 leading-relaxed">
                                    Compute weekly regular hours, overtime pay, and export clean CSV or printable timesheets.
                                </p>
                            </div>
                            <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#001338] group-hover:text-[#B8860B]">
                                Open calculator <ArrowRight className="w-3 h-3" />
                            </span>
                        </Link>

                        <Link
                            to="/tools/utilization-calculator"
                            className="group rounded-lg border border-slate-200 bg-white p-6 hover:border-[#001338] transition-colors flex flex-col justify-between"
                        >
                            <div>
                                <div className="w-9 h-9 rounded-md bg-[#F8FAFC] border border-slate-200 flex items-center justify-center text-[#001338] mb-4">
                                    <Percent className="w-4 h-4" />
                                </div>
                                <h3 className="text-base font-semibold text-[#001338] group-hover:text-blue-900 mb-1.5">
                                    Agency Utilization &amp; FTE Calculator
                                </h3>
                                <p className="text-sm text-slate-600 leading-relaxed">
                                    Measure billable utilization, full-time equivalent capacity, and unrealized margin.
                                </p>
                            </div>
                            <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#001338] group-hover:text-[#B8860B]">
                                Measure utilization <ArrowRight className="w-3 h-3" />
                            </span>
                        </Link>
                    </div>
                </section>

                {/* EDITORIAL NEWSLETTER CAPTURE */}
                <div className="mx-auto max-w-[1240px] px-6 lg:px-10 pb-14">
                    <BlogNewsletterBox source="blog-index" compact />
                </div>

                {/* QUIET EDITORIAL CTA BAND */}
                <section className="bg-[#F8FAFC] border-t border-slate-200 py-16 sm:py-20">
                    <div className="mx-auto max-w-[1240px] px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                        <div className="lg:col-span-7">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-2.5">
                                TrackOwl Platform
                            </p>
                            <h2
                                className={twMerge(
                                    SERIF,
                                    'text-3xl sm:text-[36px] font-medium tracking-[-0.02em] leading-[1.18] text-[#001338] mb-3'
                                )}
                            >
                                See how TrackOwl runs across your own team
                            </h2>
                            <p className="text-base text-slate-600 leading-relaxed max-w-[56ch]">
                                Start a free trial with desktop time tracking, automated timesheets, ethical screenshots, and Owl Lens analytics, or walk through your workflow with our team.
                            </p>
                        </div>
                        <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3.5">
                            <button
                                type="button"
                                onClick={() => navigate('/signup')}
                                className="px-6 py-3 rounded-lg bg-[#001338] text-white text-sm font-semibold hover:bg-[#18315e] transition-colors cursor-pointer"
                            >
                                Start free trial
                            </button>
                            <button
                                type="button"
                                onClick={openDemoModal}
                                className="px-6 py-3 rounded-lg border border-slate-300 bg-white text-[#001338] text-sm font-semibold hover:border-[#001338] transition-colors cursor-pointer"
                            >
                                Request a demo
                            </button>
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
