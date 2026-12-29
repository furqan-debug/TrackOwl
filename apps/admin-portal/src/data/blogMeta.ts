import rawMeta from './blogMeta.json';

export type BlogCategory =
    | 'Time Tracking'
    | 'Ethical Monitoring'
    | 'Productivity Analytics'
    | 'Timesheets & Payroll'
    | 'Activity Tracking'
    | 'Workforce Management'
    | 'Comparisons'
    | 'Integrations';

export interface BlogCoverImage {
    src: string;
    alt: string;
    caption: string;
}

export interface BlogPostMeta {
    slug: string;
    title: string;
    shortTitle: string;
    metaTitle: string;
    metaDescription: string;
    excerpt: string;
    category: BlogCategory;
    keywords: string[];
    publishedAt: string;
    updatedAt: string;
    readingTimeMinutes: number;
    author: {
        name: string;
        role: string;
    };
    featured: boolean;
    coverImage: BlogCoverImage;
}

export const BLOG_META: BlogPostMeta[] = rawMeta as BlogPostMeta[];

export const BLOG_CATEGORIES: BlogCategory[] = [
    'Time Tracking',
    'Ethical Monitoring',
    'Productivity Analytics',
    'Timesheets & Payroll',
    'Activity Tracking',
    'Workforce Management',
    'Comparisons',
    'Integrations',
];

export function formatBlogDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    if (!year || !month || !day) return isoDate;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });
}
