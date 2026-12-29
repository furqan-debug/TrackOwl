import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SITE_ORIGIN = 'https://trackowl.ai';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineToStaticHtml(text) {
  const tokenPattern = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  return String(text)
    .split(tokenPattern)
    .map((part) => {
      if (!part) return '';
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (linkMatch) {
        return `<a href="${escapeHtml(linkMatch[2])}">${escapeHtml(linkMatch[1])}</a>`;
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return `<strong>${escapeHtml(part.slice(2, -2))}</strong>`;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return `<em>${escapeHtml(part.slice(1, -1))}</em>`;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      return escapeHtml(part);
    })
    .join('');
}

function computePostWordCount(post) {
  const parts = [post.title, post.excerpt, ...(post.keyTakeaways || [])];
  for (const sec of post.sections || []) {
    parts.push(sec.heading);
    for (const block of sec.blocks || []) {
      if (block.type === 'paragraph' || block.type === 'subheading' || block.type === 'quote') {
        parts.push(block.text);
      } else if (block.type === 'callout') {
        parts.push(block.title, block.text);
      } else if (block.type === 'list') {
        for (const item of block.items || []) {
          if (item.title) parts.push(item.title);
          parts.push(item.text);
        }
      } else if (block.type === 'comparison') {
        parts.push(...(block.headers || []), ...((block.rows || []).flat()));
      }
    }
  }
  return parts.join(' ').trim().split(/\s+/).filter(Boolean).length;
}

function injectSeoIntoTemplate(templateHtml, options) {
  const {
    title,
    description,
    keywords,
    author = 'TrackOwl',
    canonicalUrl,
    ogType = 'website',
    ogImage = `${SITE_ORIGIN}/logo.png`,
    ogImageAlt,
    extraHeadMeta = '',
    jsonLd,
    noscriptHtml = '',
  } = options;

  let html = templateHtml;

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );
  html = html.replace(
    /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/,
    `<meta name="keywords" content="${escapeHtml(keywords)}" />`
  );
  html = html.replace(
    /<meta\s+name="author"\s+content="[^"]*"\s*\/?>/,
    `<meta name="author" content="${escapeHtml(author)}" />`
  );
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  );

  html = html.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:type" content="${escapeHtml(ogType)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:title" content="${escapeHtml(title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:description" content="${escapeHtml(description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`
  );

  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`
  );

  const safeJsonLd = JSON.stringify(jsonLd).replace(/<\//g, '<\\/');
  const headAdditions = [
    `    <meta name="robots" content="index, follow" />`,
    ogImageAlt ? `    <meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}" />` : '',
    ogImageAlt ? `    <meta name="twitter:image:alt" content="${escapeHtml(ogImageAlt)}" />` : '',
    extraHeadMeta,
    `    <script id="trackowl-blog-jsonld" type="application/ld+json">${safeJsonLd}</script>`,
  ]
    .filter(Boolean)
    .join('\n');

  html = html.replace('</head>', `${headAdditions}\n  </head>`);

  if (noscriptHtml) {
    html = html.replace(
      '<div id="root"></div>',
      `<div id="root"></div>\n    <noscript>${noscriptHtml}</noscript>`
    );
  }

  return html;
}

function buildPostNoscriptHtml(post, allPosts) {
  const sectionsHtml = post.sections
    .map((sec) => {
      const blocksHtml = sec.blocks
        .map((block) => {
          if (block.type === 'paragraph') {
            return `<p>${renderInlineToStaticHtml(block.text)}</p>`;
          }
          if (block.type === 'subheading') {
            return `<h3>${escapeHtml(block.text)}</h3>`;
          }
          if (block.type === 'list') {
            const tag = block.style === 'numbered' ? 'ol' : 'ul';
            const items = block.items
              .map(
                (it) =>
                  `<li>${it.title ? `<strong>${escapeHtml(it.title)}:</strong> ` : ''}${renderInlineToStaticHtml(it.text)}</li>`
              )
              .join('');
            return `<${tag}>${items}</${tag}>`;
          }
          if (block.type === 'callout') {
            return `<aside><h4>${escapeHtml(block.title)}</h4><p>${renderInlineToStaticHtml(block.text)}</p></aside>`;
          }
          if (block.type === 'quote') {
            return `<blockquote><p>${escapeHtml(block.text)}</p></blockquote>`;
          }
          if (block.type === 'figure') {
            return `<figure><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}" /><figcaption>${escapeHtml(block.caption)}</figcaption></figure>`;
          }
          if (block.type === 'gallery' && Array.isArray(block.frames)) {
            return block.frames
              .map(
                (f) =>
                  `<figure><img src="${escapeHtml(f.src)}" alt="${escapeHtml(f.alt)}" /><figcaption>${escapeHtml(f.label)}: ${escapeHtml(f.caption)}</figcaption></figure>`
              )
              .join('');
          }
          if (block.type === 'diagram') {
            return `<figure><figcaption><strong>${escapeHtml(block.title)}</strong>: ${escapeHtml(block.caption)}</figcaption></figure>`;
          }
          if (block.type === 'comparison' && Array.isArray(block.headers) && Array.isArray(block.rows)) {
            const thead = `<thead><tr>${block.headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
            const tbody = `<tbody>${block.rows
              .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
              .join('')}</tbody>`;
            return `<table>${thead}${tbody}</table>`;
          }
          return '';
        })
        .join('');
      return `<section id="${escapeHtml(sec.id)}"><h2>${escapeHtml(sec.heading)}</h2>${blocksHtml}</section>`;
    })
    .join('');

  const faqsHtml =
    post.faqs && post.faqs.length > 0
      ? `<section id="frequently-asked-questions"><h2>Frequently Asked Questions</h2>${post.faqs
          .map(
            (faq) =>
              `<h3>${escapeHtml(faq.question)}</h3><p>${escapeHtml(faq.answer)}</p>`
          )
          .join('')}</section>`
      : '';

  const blogLinksHtml = allPosts
    .map((p) => `<li><a href="/blog/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a></li>`)
    .join('');

  return `<article><h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.excerpt)}</p>${sectionsHtml}${faqsHtml}<nav aria-label="TrackOwl Blog Articles"><ul><li><a href="/">TrackOwl Home</a></li><li><a href="/blog">TrackOwl Blog</a></li>${blogLinksHtml}</ul></nav></article>`;
}

function generateBlogSeoArtifacts() {
  const distDir = path.join(__dirname, 'dist');
  const templatePath = path.join(distDir, 'index.html');
  const postsPath = path.join(__dirname, 'src', 'data', 'blogPosts.json');

  if (!fs.existsSync(templatePath) || !fs.existsSync(postsPath)) {
    return;
  }

  const templateHtml = fs.readFileSync(templatePath, 'utf-8');
  const posts = JSON.parse(fs.readFileSync(postsPath, 'utf-8'));

  // 1. Pre-render /blog/index.html
  const featuredPost = posts.find((p) => p.featured) || posts[0];
  const blogIndexUrl = `${SITE_ORIGIN}/blog`;
  const blogIndexJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog',
        '@id': `${blogIndexUrl}#blog`,
        url: blogIndexUrl,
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
        blogPost: posts.map((post) => ({
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.metaDescription,
          url: `${SITE_ORIGIN}/blog/${post.slug}`,
          image: post.coverImage?.src ? `${SITE_ORIGIN}${post.coverImage.src}` : `${SITE_ORIGIN}/logo.png`,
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
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: blogIndexUrl },
        ],
      },
    ],
  };

  const blogIndexNoscript = `<main><h1>TrackOwl Blog: Time Tracking, Workforce Management &amp; Comparisons</h1><ul>${posts
    .map(
      (p) =>
        `<li><a href="/blog/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a>: ${escapeHtml(p.excerpt)}</li>`
    )
    .join('')}</ul></main>`;

  const blogIndexHtml = injectSeoIntoTemplate(templateHtml, {
    title: 'TrackOwl Blog | Time Tracking, Workforce Management & Comparisons',
    description:
      'Explore practical guides on employee time tracking, ethical screenshot monitoring, automated timesheets, Owl Lens analytics, and TrackOwl vs. Hubstaff, Time Doctor, and more.',
    keywords:
      'employee time tracking blog, workforce management guides, employee productivity monitoring, attendance tracking, automated timesheets, ethical screenshot monitoring, TrackOwl vs Hubstaff, TrackOwl vs Time Doctor, time tracking software comparison',
    canonicalUrl: blogIndexUrl,
    ogType: 'website',
    ogImage: featuredPost?.coverImage?.src ? `${SITE_ORIGIN}${featuredPost.coverImage.src}` : `${SITE_ORIGIN}/logo.png`,
    ogImageAlt: featuredPost?.coverImage?.alt,
    jsonLd: blogIndexJsonLd,
    noscriptHtml: blogIndexNoscript,
  });

  const blogDir = path.join(distDir, 'blog');
  fs.mkdirSync(blogDir, { recursive: true });
  fs.writeFileSync(path.join(blogDir, 'index.html'), blogIndexHtml, 'utf-8');

  // 2. Pre-render /blog/<slug>/index.html for every article
  for (const post of posts) {
    const postUrl = `${SITE_ORIGIN}/blog/${post.slug}`;
    const postImage = post.coverImage?.src
      ? `${SITE_ORIGIN}${post.coverImage.src}`
      : `${SITE_ORIGIN}/logo.png`;
    const postJsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BlogPosting',
          '@id': `${postUrl}#article`,
          mainEntityOfPage: { '@type': 'WebPage', '@id': postUrl },
          isPartOf: { '@type': 'Blog', '@id': `${blogIndexUrl}#blog` },
          inLanguage: 'en-US',
          headline: post.title,
          description: post.metaDescription,
          image: {
            '@type': 'ImageObject',
            url: postImage,
            caption: post.coverImage?.caption || post.title,
          },
          datePublished: post.publishedAt,
          dateModified: post.updatedAt,
          articleSection: post.category,
          keywords: post.keywords.join(', '),
          wordCount: computePostWordCount(post),
          timeRequired: `PT${post.readingTimeMinutes}M`,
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
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Blog', item: blogIndexUrl },
            { '@type': 'ListItem', position: 3, name: post.shortTitle, item: postUrl },
          ],
        },
        ...(post.faqs && post.faqs.length > 0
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

    const extraHeadMeta = [
      `    <meta property="article:published_time" content="${escapeHtml(post.publishedAt)}" />`,
      `    <meta property="article:modified_time" content="${escapeHtml(post.updatedAt)}" />`,
      `    <meta property="article:section" content="${escapeHtml(post.category)}" />`,
      `    <meta property="article:author" content="${escapeHtml(post.author.name)}" />`,
      ...post.keywords.map(
        (kw) => `    <meta property="article:tag" content="${escapeHtml(kw)}" />`
      ),
    ].join('\n');

    const postHtml = injectSeoIntoTemplate(templateHtml, {
      title: post.metaTitle,
      description: post.metaDescription,
      keywords: post.keywords.join(', '),
      author: post.author.name,
      canonicalUrl: postUrl,
      ogType: 'article',
      ogImage: postImage,
      ogImageAlt: post.coverImage?.alt,
      extraHeadMeta,
      jsonLd: postJsonLd,
      noscriptHtml: buildPostNoscriptHtml(post, posts),
    });

    const postDir = path.join(blogDir, post.slug);
    fs.mkdirSync(postDir, { recursive: true });
    fs.writeFileSync(path.join(postDir, 'index.html'), postHtml, 'utf-8');
  }

  // 3. Pre-render static SEO pages for Free Workforce Tools & Calculators
  const toolsPages = [
    {
      pathSegment: '',
      title: 'Free Workforce Calculators & Timesheet Templates | TrackOwl',
      description:
        'Free interactive ROI, weekly timesheet & overtime pay, and agency billable utilization calculators built for remote and hybrid teams.',
      keywords:
        'free timesheet calculator, time tracking roi calculator, overtime calculator, billable utilization calculator, free timesheet templates',
      schemaType: 'CollectionPage',
    },
    {
      pathSegment: 'roi-calculator',
      title: 'Free Time-Tracking ROI & Unbilled Hours Calculator | TrackOwl',
      description:
        'Calculate annual revenue recovered from unbilled minutes and manual timesheet administration. Compare time-tracking ROI for remote teams and agencies.',
      keywords:
        'time tracking roi calculator, unbilled hours calculator, timesheet admin savings, agency time tracking roi',
      schemaType: 'WebApplication',
    },
    {
      pathSegment: 'timesheet-calculator',
      title: 'Free Timesheet & Overtime Pay Calculator (CSV & Print) | TrackOwl',
      description:
        'Calculate weekly work hours, unpaid breaks, and 1.5x overtime pay instantly. Export to CSV, print clean timesheets, or download free weekly and bi-weekly templates.',
      keywords:
        'free timesheet calculator, overtime pay calculator, weekly hours calculator, free timesheet template csv, bi-weekly timesheet template',
      schemaType: 'WebApplication',
    },
    {
      pathSegment: 'utilization-calculator',
      title: 'Free Billable Utilization & FTE Calculator for Agencies | TrackOwl',
      description:
        'Compute agency billable utilization rate, full-time equivalent (FTE) capacity, and revenue gap from non-billable hours in seconds.',
      keywords:
        'billable utilization calculator, fte calculator, agency capacity planning calculator, billable hours utilization rate',
      schemaType: 'WebApplication',
    },
  ];

  const toolsDir = path.join(distDir, 'tools');
  fs.mkdirSync(toolsDir, { recursive: true });

  for (const tool of toolsPages) {
    const toolUrl = tool.pathSegment
      ? `${SITE_ORIGIN}/tools/${tool.pathSegment}`
      : `${SITE_ORIGIN}/tools`;
    const toolJsonLd = {
      '@context': 'https://schema.org',
      '@type': tool.schemaType,
      name: tool.title,
      url: toolUrl,
      description: tool.description,
      ...(tool.schemaType === 'WebApplication'
        ? {
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          }
        : {}),
    };

    const toolHtml = injectSeoIntoTemplate(templateHtml, {
      title: tool.title,
      description: tool.description,
      keywords: tool.keywords,
      canonicalUrl: toolUrl,
      ogType: 'website',
      ogImage: `${SITE_ORIGIN}/logo.png`,
      jsonLd: toolJsonLd,
      noscriptHtml: `<main><h1>${escapeHtml(tool.title)}</h1><p>${escapeHtml(tool.description)}</p></main>`,
    });

    const outDir = tool.pathSegment ? path.join(toolsDir, tool.pathSegment) : toolsDir;
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), toolHtml, 'utf-8');
  }

  // 4. Ensure dist/sitemap.xml includes /blog, all articles, and /tools
  const latestPostDate = posts.reduce(
    (latest, p) => (p.updatedAt > latest ? p.updatedAt : latest),
    '2026-12-12'
  );
  const sitemapEntries = [
    { loc: `${SITE_ORIGIN}/`, lastmod: latestPostDate, changefreq: 'weekly', priority: '1.0' },
    { loc: `${SITE_ORIGIN}/blog`, lastmod: latestPostDate, changefreq: 'weekly', priority: '0.9' },
    { loc: `${SITE_ORIGIN}/tools`, lastmod: latestPostDate, changefreq: 'monthly', priority: '0.85' },
    ...toolsPages
      .filter((t) => t.pathSegment)
      .map((t) => ({
        loc: `${SITE_ORIGIN}/tools/${t.pathSegment}`,
        lastmod: latestPostDate,
        changefreq: 'monthly',
        priority: '0.85',
      })),
    ...posts.map((p) => ({
      loc: `${SITE_ORIGIN}/blog/${p.slug}`,
      lastmod: p.updatedAt || p.publishedAt,
      changefreq: 'monthly',
      priority: '0.8',
    })),
    { loc: `${SITE_ORIGIN}/about`, lastmod: '2026-10-08', changefreq: 'monthly', priority: '0.8' },
    { loc: `${SITE_ORIGIN}/support`, lastmod: '2026-10-08', changefreq: 'weekly', priority: '0.8' },
    { loc: `${SITE_ORIGIN}/security`, lastmod: '2026-10-08', changefreq: 'monthly', priority: '0.6' },
    { loc: `${SITE_ORIGIN}/privacy`, lastmod: '2026-10-08', changefreq: 'monthly', priority: '0.5' },
    { loc: `${SITE_ORIGIN}/terms`, lastmod: '2026-10-08', changefreq: 'monthly', priority: '0.5' },
  ];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeHtml(entry.loc)}</loc>\n    <lastmod>${escapeHtml(entry.lastmod)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join('\n')}\n</urlset>\n`;

  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf-8');

  // 5. Generate dist/rss.xml for TrackOwl Journal
  const sortedByDate = [...posts].sort((a, b) =>
    (b.publishedAt || '').localeCompare(a.publishedAt || '')
  );
  const rssItems = sortedByDate
    .map((post) => {
      const link = `${SITE_ORIGIN}/blog/${post.slug}`;
      const pubDate = new Date(`${post.publishedAt}T09:00:00Z`).toUTCString();
      return [
        '    <item>',
        `      <title>${escapeHtml(post.title)}</title>`,
        `      <link>${escapeHtml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeHtml(link)}</guid>`,
        `      <pubDate>${escapeHtml(pubDate)}</pubDate>`,
        `      <category>${escapeHtml(post.category)}</category>`,
        `      <description>${escapeHtml(post.metaDescription || post.excerpt)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>TrackOwl Journal</title>
    <link>${SITE_ORIGIN}/blog</link>
    <description>Practical essays, product guides, and workforce analytics research from TrackOwl.</description>
    <language>en-us</language>
    <atom:link href="${SITE_ORIGIN}/rss.xml" rel="self" type="application/rss+xml" />
${rssItems}
  </channel>
</rss>
`;

  fs.writeFileSync(path.join(distDir, 'rss.xml'), rssXml, 'utf-8');
  console.log(
    `>>> Pre-rendered /blog, ${posts.length} SEO blog articles, ${toolsPages.length} /tools pages + sitemap.xml + rss.xml`
  );
}

function syncBlogIndexes() {
  const dataDir = path.join(__dirname, 'src', 'data');
  const postsPath = path.join(dataDir, 'blogPosts.json');
  if (!fs.existsSync(postsPath)) return;
  const posts = JSON.parse(fs.readFileSync(postsPath, 'utf-8'));
  const meta = posts.map((p) => ({
    slug: p.slug,
    title: p.title,
    shortTitle: p.shortTitle,
    metaTitle: p.metaTitle,
    metaDescription: p.metaDescription,
    excerpt: p.excerpt,
    category: p.category,
    keywords: p.keywords,
    publishedAt: p.publishedAt,
    updatedAt: p.updatedAt,
    readingTimeMinutes: p.readingTimeMinutes,
    author: p.author,
    featured: p.featured,
    coverImage: p.coverImage,
  }));
  const footerLinks = posts.slice(0, 4).map((p) => ({
    slug: p.slug,
    shortTitle: p.shortTitle,
  }));
  fs.writeFileSync(path.join(dataDir, 'blogMeta.json'), JSON.stringify(meta));
  fs.writeFileSync(path.join(dataDir, 'blogFooterLinks.json'), JSON.stringify(footerLinks));
}

try {
  // 0. Sync lightweight blog metadata indexes before bundling
  syncBlogIndexes();

  // 1. Build the Admin Portal
  console.log('>>> Building Admin Portal...');
  execSync('tsc -b && vite build', { stdio: 'inherit' });

  // 2. Pre-render static SEO metadata & sitemap for TrackOwl Blog routes
  generateBlogSeoArtifacts();

  console.log('\n>>> Build Complete!');
} catch (error) {
  console.error('\n>>> Build Failed:', error.message);
  process.exit(1);
}
