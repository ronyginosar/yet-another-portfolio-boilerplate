const isDevelopment = process.env.NODE_ENV !== 'production';

// Vercel preview deployments load Vercel's comment/feedback toolbar from
// vercel.live; allow it there only, never on production.
const isVercelPreview = process.env.VERCEL_ENV === 'preview';
const vercelToolbarSource = isVercelPreview ? ' https://vercel.live' : '';

/**
 * Content Security Policy: which sources the browser may load for this site.
 *
 * 'unsafe-inline' scripts are needed because Next.js inlines small scripts into
 * statically generated pages; the stricter nonce-based CSP would force every
 * page to render per request and lose ISR. React's dev tooling also needs
 * 'unsafe-eval', so it's allowed in local dev only.
 * Vercel's preview toolbar is allowed on preview deployments only.
 * Add a host here when the design loads something external (fonts, analytics).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''}${vercelToolbarSource}`,
  `style-src 'self' 'unsafe-inline'${vercelToolbarSource}`,
  // Behance covers and other project images are hosted elsewhere, over HTTPS.
  "img-src 'self' data: https:",
  `font-src 'self'${vercelToolbarSource}`,
  `connect-src 'self'${isVercelPreview ? ' https://vercel.live wss://ws-us3.pusher.com' : ''}`,
  `frame-src ${isVercelPreview ? 'https://vercel.live' : "'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDevelopment ? [] : ['upgrade-insecure-requests']),
].join('; ');

/** Security headers sent with every response. */
const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  // HTTPS only, for two years. includeSubDomains/preload are left out on purpose:
  // they would also force HTTPS on every subdomain of a custom domain.
  // (Vercel may send its own, stricter HSTS header on its domains.)
  { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Older browsers' version of frame-ancestors: the site can't be embedded in frames.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Don't advertise the framework in an X-Powered-By header.
  poweredByHeader: false,
  // lib/resume.ts reads content/resume.json with fs at runtime, which Next's
  // file tracing can't see. Without this, the daily ISR refresh on Vercel runs
  // in a serverless function that lacks the file, and the resume goes empty.
  outputFileTracingIncludes: {
    '/': ['./content/resume.json'],
    '/dev/data-preview': ['./content/resume.json'],
    // lib/research.ts reads content/research.json the same way; every page.
    '/**': ['./content/research.json'],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

module.exports = nextConfig;
