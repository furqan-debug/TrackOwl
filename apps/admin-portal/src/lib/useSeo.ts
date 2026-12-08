import { useEffect } from 'react';

export const SITE_ORIGIN = 'https://trackowl.ai';
const DEFAULT_TITLE = 'TrackOwl | Employee Time Tracking & Screenshot Monitoring';
const DEFAULT_DESCRIPTION =
    'TrackOwl provides automated employee time tracking, screenshot monitoring, activity proof, and workforce productivity analytics for remote and hybrid teams.';
const DEFAULT_KEYWORDS =
    'employee time tracker, screenshot monitoring, productivity tracking, remote work analytics, timesheets, workforce management';
const DEFAULT_OG_DESCRIPTION =
    'Automated employee time tracking, screenshot monitoring, activity proof, and workforce productivity analytics for remote teams.';
const DEFAULT_TWITTER_DESCRIPTION =
    'Automated employee time tracking, screenshot monitoring, activity proof, and workforce productivity analytics.';
const DEFAULT_IMAGE = `${SITE_ORIGIN}/logo.png`;

export interface SeoConfig {
    title: string;
    description: string;
    canonicalPath: string;
    keywords?: string[];
    ogType?: 'website' | 'article';
    ogImage?: string;
    publishedTime?: string;
    modifiedTime?: string;
    section?: string;
    noindex?: boolean;
    jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
    let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attr, key);
        document.head.appendChild(tag);
    }
    tag.setAttribute('content', content);
}

function removeMeta(attr: 'name' | 'property', key: string): void {
    const tag = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (tag) {
        tag.remove();
    }
}

function upsertCanonical(url: string): void {
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
    }
    link.setAttribute('href', url);
}

export function useSeo(config: SeoConfig): void {
    const {
        title,
        description,
        canonicalPath,
        keywords,
        ogType = 'website',
        ogImage,
        publishedTime,
        modifiedTime,
        section,
        noindex = false,
        jsonLd,
    } = config;

    const resolvedImage = ogImage
        ? ogImage.startsWith('http')
            ? ogImage
            : `${SITE_ORIGIN}${ogImage.startsWith('/') ? ogImage : `/${ogImage}`}`
        : DEFAULT_IMAGE;
    const keywordsString = keywords && keywords.length > 0 ? keywords.join(', ') : DEFAULT_KEYWORDS;
    const jsonLdSerialized = jsonLd ? JSON.stringify(jsonLd) : '';

    useEffect(() => {
        const cleanPath = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`;
        const canonicalUrl = `${SITE_ORIGIN}${cleanPath}`;

        document.title = title;
        upsertMeta('name', 'description', description);
        upsertMeta('name', 'keywords', keywordsString);
        upsertMeta('name', 'robots', noindex ? 'noindex, follow' : 'index, follow');
        upsertCanonical(canonicalUrl);

        upsertMeta('property', 'og:type', ogType);
        upsertMeta('property', 'og:title', title);
        upsertMeta('property', 'og:description', description);
        upsertMeta('property', 'og:url', canonicalUrl);
        upsertMeta('property', 'og:image', resolvedImage);

        if (ogType === 'article' && publishedTime) {
            upsertMeta('property', 'article:published_time', publishedTime);
        } else {
            removeMeta('property', 'article:published_time');
        }

        if (ogType === 'article' && modifiedTime) {
            upsertMeta('property', 'article:modified_time', modifiedTime);
        } else {
            removeMeta('property', 'article:modified_time');
        }

        if (ogType === 'article' && section) {
            upsertMeta('property', 'article:section', section);
        } else {
            removeMeta('property', 'article:section');
        }

        upsertMeta('name', 'twitter:title', title);
        upsertMeta('name', 'twitter:description', description);
        upsertMeta('name', 'twitter:image', resolvedImage);

        const scriptId = 'trackowl-blog-jsonld';
        let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
        if (jsonLdSerialized) {
            if (!scriptEl) {
                scriptEl = document.createElement('script');
                scriptEl.id = scriptId;
                scriptEl.type = 'application/ld+json';
                document.head.appendChild(scriptEl);
            }
            scriptEl.textContent = jsonLdSerialized;
        } else if (scriptEl) {
            scriptEl.remove();
        }

        return () => {
            document.title = DEFAULT_TITLE;
            upsertMeta('name', 'description', DEFAULT_DESCRIPTION);
            upsertMeta('name', 'keywords', DEFAULT_KEYWORDS);
            removeMeta('name', 'robots');
            upsertCanonical(`${SITE_ORIGIN}/`);

            upsertMeta('property', 'og:type', 'website');
            upsertMeta('property', 'og:title', DEFAULT_TITLE);
            upsertMeta('property', 'og:description', DEFAULT_OG_DESCRIPTION);
            upsertMeta('property', 'og:url', `${SITE_ORIGIN}/`);
            upsertMeta('property', 'og:image', DEFAULT_IMAGE);
            removeMeta('property', 'article:published_time');
            removeMeta('property', 'article:modified_time');
            removeMeta('property', 'article:section');

            upsertMeta('name', 'twitter:title', DEFAULT_TITLE);
            upsertMeta('name', 'twitter:description', DEFAULT_TWITTER_DESCRIPTION);
            upsertMeta('name', 'twitter:image', DEFAULT_IMAGE);

            const existingScript = document.getElementById(scriptId);
            if (existingScript) {
                existingScript.remove();
            }
        };
    }, [
        title,
        description,
        canonicalPath,
        keywordsString,
        ogType,
        resolvedImage,
        publishedTime,
        modifiedTime,
        section,
        noindex,
        jsonLdSerialized,
    ]);
}
