/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // SWC minification is off on purpose: Next 12's native SWC binary needs
  // libssl 1.1, which Vercel's current build image no longer has. Next then
  // falls back to its WASM build, which panics while minifying. Terser works.
  // Re-enable (or remove: it's the default) after upgrading Next.js.
  swcMinify: false,
}

module.exports = nextConfig
