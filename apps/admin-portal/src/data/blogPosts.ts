import rawPosts from './blogPosts.json';
import type { BlogDiagramId } from '../components/blog/BlogDiagrams';
import type { BlogPostMeta } from './blogMeta';
export { BLOG_CATEGORIES, formatBlogDate } from './blogMeta';
export type { BlogCategory, BlogCoverImage, BlogPostMeta } from './blogMeta';

export interface BlogListItem {
    title?: string;
    text: string;
}

export interface BlogScreenshotFrame {
    label: string;
    src: string;
    alt: string;
    caption: string;
}

export type BlogBlock =
    | {
          type: 'paragraph';
          text: string;
      }
    | {
          type: 'subheading';
          text: string;
      }
    | {
          type: 'list';
          style?: 'bullet' | 'numbered';
          items: BlogListItem[];
      }
    | {
          type: 'callout';
          tone: 'navy' | 'gold' | 'slate';
          label: string;
          title: string;
          text: string;
      }
    | {
          type: 'quote';
          text: string;
          attribution?: string;
      }
    | {
          type: 'figure';
          src: string;
          alt: string;
          caption: string;
      }
    | {
          type: 'gallery';
          frames: BlogScreenshotFrame[];
      }
    | {
          type: 'diagram';
          id: BlogDiagramId;
          title: string;
          caption: string;
      }
    | {
          type: 'comparison';
          headers: [string, string, string];
          rows: [string, string, string][];
      };

export interface BlogSection {
    id: string;
    heading: string;
    blocks: BlogBlock[];
}

export interface BlogFaq {
    question: string;
    answer: string;
}

export interface BlogCta {
    eyebrow: string;
    heading: string;
    description: string;
    primaryLabel: string;
    secondaryLabel: string;
}

export interface BlogPost extends BlogPostMeta {
    coverGallery?: BlogScreenshotFrame[];
    keyTakeaways: string[];
    sections: BlogSection[];
    faqs: BlogFaq[];
    relatedSlugs: string[];
    cta: BlogCta;
}

export const BLOG_POSTS: BlogPost[] = rawPosts as BlogPost[];

export function getBlogPostBySlug(slug: string | undefined): BlogPost | undefined {
    if (!slug) return undefined;
    return BLOG_POSTS.find((post) => post.slug === slug);
}

export function getRelatedBlogPosts(currentPost: BlogPost, limit = 3): BlogPost[] {
    const picked: BlogPost[] = [];
    for (const slug of currentPost.relatedSlugs) {
        const match = BLOG_POSTS.find((p) => p.slug === slug && p.slug !== currentPost.slug);
        if (match) picked.push(match);
    }
    if (picked.length < limit) {
        for (const candidate of BLOG_POSTS) {
            if (candidate.slug !== currentPost.slug && !picked.some((p) => p.slug === candidate.slug)) {
                picked.push(candidate);
                if (picked.length === limit) break;
            }
        }
    }
    return picked.slice(0, limit);
}

export function getBlogPostWordCount(post: BlogPost): number {
    const parts: string[] = [post.title, post.excerpt, ...post.keyTakeaways];
    for (const section of post.sections) {
        parts.push(section.heading);
        for (const block of section.blocks) {
            if (block.type === 'paragraph' || block.type === 'subheading' || block.type === 'quote') {
                parts.push(block.text);
            } else if (block.type === 'callout') {
                parts.push(block.title, block.text);
            } else if (block.type === 'list') {
                for (const item of block.items) {
                    if (item.title) parts.push(item.title);
                    parts.push(item.text);
                }
            } else if (block.type === 'comparison') {
                parts.push(...block.headers, ...block.rows.flat());
            }
        }
    }
    return parts.join(' ').trim().split(/\s+/).filter(Boolean).length;
}
