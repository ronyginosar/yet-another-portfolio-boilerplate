#!/usr/bin/env node
/**
 * Checks that a deployed portfolio is up and its content still refreshes.
 *
 * Reads the `content-status` <meta> tag that app/page.tsx embeds (see
 * lib/content-status.ts) and fails (exit code 1) when:
 * - the site doesn't respond with HTTP 200,
 * - the page hasn't been re-rendered for longer than --max-age-days
 *   (the background refresh keeps failing, so visitors see old content),
 * - an enabled source, or the resume, has no entries.
 *
 * Usage: node scripts/check-site-health.mjs <site-url> [--max-age-days 2] [--wake-wait-seconds 60]
 *
 * Plain JavaScript with no dependencies, so CI can run it without `npm ci`.
 */
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

const CONTENT_STATUS_META_NAME = 'content-status';
const USER_AGENT = 'portfolio-health-check (+https://github.com/shakedlokits/yet-another-portfolio-boilerplate)';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'max-age-days': { type: 'string', default: '2' },
    'wake-wait-seconds': { type: 'string', default: '60' },
  },
});

/** Fetches the page HTML; throws on a non-200 response. */
const fetchPage = async (siteUrl) => {
  const response = await fetch(siteUrl, { headers: { 'User-Agent': USER_AGENT }, cache: 'no-store' });
  if (response.status !== 200) throw new Error(`Site responded with HTTP ${response.status}`);
  return response.text();
};

/** Extracts and parses the content-status meta tag from the page HTML. */
const readContentStatus = (pageHtml) => {
  const metaTagPattern = new RegExp(`<meta name="${CONTENT_STATUS_META_NAME}" content="([^"]*)"`);
  const match = pageHtml.match(metaTagPattern);
  if (!match) throw new Error(`No <meta name="${CONTENT_STATUS_META_NAME}"> tag found on the page`);
  const decodedJson = match[1]
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
  return JSON.parse(decodedJson);
};

/** Returns a list of human-readable problems; empty when everything is fine. */
const findProblems = (contentStatus, maxAgeDays) => {
  const problems = [];
  const ageDays = (Date.now() - Date.parse(contentStatus.generatedAt)) / (24 * 60 * 60 * 1000);
  if (!(ageDays <= maxAgeDays)) {
    problems.push(
      `Content is ${ageDays.toFixed(1)} days old (limit ${maxAgeDays}): the background refresh keeps failing. ` +
        'Check the Vercel runtime logs for "Keeping the previous page".'
    );
  }
  for (const [sourceName, sourceStatus] of Object.entries(contentStatus.sources)) {
    if (sourceStatus.enabled && sourceStatus.count === 0) {
      problems.push(`${sourceName} has no entries.`);
    }
  }
  return problems;
};

/** Adds a short report to the GitHub Actions run page, when running there. */
const writeJobSummary = (reportLines) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, reportLines.join('\n') + '\n');
};

const main = async () => {
  const siteUrl = positionals[0];
  if (!siteUrl) throw new Error('Usage: node scripts/check-site-health.mjs <site-url>');
  const maxAgeDays = Number(options['max-age-days']);
  const wakeWaitSeconds = Number(options['wake-wait-seconds']);

  // A page only refreshes when someone visits it after it's gone stale. The
  // first request wakes the refresh up (and may still get the old page); the
  // second one, after a pause, sees the result.
  await fetchPage(siteUrl);
  await sleep(wakeWaitSeconds * 1000);
  const contentStatus = readContentStatus(await fetchPage(siteUrl));

  const problems = findProblems(contentStatus, maxAgeDays);
  const sourceCounts = Object.entries(contentStatus.sources)
    .filter(([, sourceStatus]) => sourceStatus.enabled)
    .map(([sourceName, sourceStatus]) => `${sourceName}: ${sourceStatus.count}`)
    .join(', ');
  const reportLines = [
    `## Site health: ${problems.length === 0 ? 'OK' : 'needs attention'}`,
    `- Site: ${siteUrl}`,
    `- Content generated: ${contentStatus.generatedAt}`,
    `- Entries: ${sourceCounts}`,
    ...problems.map((problem) => `- ❌ ${problem}`),
  ];
  console.log(reportLines.join('\n'));
  writeJobSummary(reportLines);
  if (problems.length > 0) process.exitCode = 1;
};

main().catch((error) => {
  const message = `Site health check failed: ${error.message}`;
  console.error(message);
  writeJobSummary([`## Site health: needs attention`, `- ❌ ${message}`]);
  process.exitCode = 1;
});
