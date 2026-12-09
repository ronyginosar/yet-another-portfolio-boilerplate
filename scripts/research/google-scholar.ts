/**
 * Reads the paper titles from a public Google Scholar profile page.
 *
 * Google Scholar has no API, and its terms don't allow automated access, so this
 * is only used by the twice-yearly cross-check (one request per run), never by
 * the site. Scholar often blocks requests from servers (e.g. GitHub Actions)
 * with a CAPTCHA; that is reported as "unreachable", not as an error.
 */

const SCHOLAR_PROFILE_URL = 'https://scholar.google.com/citations';

/** Scholar serves a reduced page to non-browser user agents. */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Each title on the profile is a link with this class. */
const TITLE_LINK_PATTERN = /class="gsc_a_at"[^>]*>([^<]+)</g;

/** Titles found, or why Scholar couldn't be read. */
export type ScholarResult = { reachable: true; titles: string[] } | { reachable: false; reason: string };

/** Decodes the few HTML entities that appear in titles. */
const decodeHtmlEntities = (text: string): string =>
  text
    .replace(/&#(\d+);/g, (_match, codePoint: string) => String.fromCodePoint(Number(codePoint)))
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** Extracts the paper titles from a profile page's HTML. */
export const parseScholarTitles = (profileHtml: string): string[] =>
  [...profileHtml.matchAll(TITLE_LINK_PATTERN)].map((match) => decodeHtmlEntities(match[1]).trim());

/** Fetches the profile (up to 100 papers) and returns its titles. */
export const fetchScholarTitles = async (scholarUserId: string): Promise<ScholarResult> => {
  const profileUrl = new URL(SCHOLAR_PROFILE_URL);
  profileUrl.searchParams.set('user', scholarUserId);
  profileUrl.searchParams.set('hl', 'en');
  profileUrl.searchParams.set('pagesize', '100');

  let response: Response;
  try {
    response = await fetch(profileUrl, { headers: { 'User-Agent': BROWSER_USER_AGENT } });
  } catch (error) {
    return { reachable: false, reason: `network error (${(error as Error).message})` };
  }
  if (!response.ok) return { reachable: false, reason: `HTTP ${response.status}` };

  const profileHtml = await response.text();
  const titles = parseScholarTitles(profileHtml);
  if (titles.length === 0) {
    const looksBlocked = /captcha|unusual traffic/i.test(profileHtml);
    return { reachable: false, reason: looksBlocked ? 'blocked with a CAPTCHA' : 'no papers found on the page' };
  }
  return { reachable: true, titles };
};
