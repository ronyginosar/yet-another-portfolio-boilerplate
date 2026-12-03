import type { MetadataRoute } from 'next';

/**
 * Crawlers that collect content to train AI models. They're asked not to
 * crawl the site; search engines and link previews stay allowed.
 *
 * robots.txt is a request, not a lock: well-behaved bots respect it, others
 * don't. For enforcement, use the host's bot protection (e.g. Vercel Firewall).
 * Edit this list to taste; remove an entry to allow that crawler.
 */
const AI_TRAINING_CRAWLERS = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'CCBot',
  'Google-Extended',
  'Applebot-Extended',
  'Bytespider',
  'Meta-ExternalAgent',
  'cohere-training-data-crawler',
  'Diffbot',
  'Omgilibot',
];

/** Served as /robots.txt. */
const robots = (): MetadataRoute.Robots => ({
  rules: [
    { userAgent: AI_TRAINING_CRAWLERS, disallow: '/' },
    { userAgent: '*', allow: '/', disallow: '/dev/' },
  ],
});

export default robots;
