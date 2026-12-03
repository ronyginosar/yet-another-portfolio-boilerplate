/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // lib/resume.ts reads content/resume.json with fs at runtime, which Next's
  // file tracing can't see. Without this, the daily ISR refresh on Vercel runs
  // in a serverless function that lacks the file, and the resume goes empty.
  outputFileTracingIncludes: {
    '/': ['./content/resume.json'],
    '/dev/data-preview': ['./content/resume.json'],
  },
};

module.exports = nextConfig;
