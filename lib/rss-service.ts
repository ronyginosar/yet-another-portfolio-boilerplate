import Parser from 'rss-parser';

export enum FeedType {
  Behance = 'behance',
  Github = 'github',
  Medium = 'medium',
}

export interface FeedEntry<T extends FeedType> {
  link: string;
  date: string;
  title: string;
  content: string;
  snippet: string;
  type: T;
}

const parser = new Parser();

// Fetchers return [] when their username env var is unset (source disabled),
// and throw on any network/HTTP/parse failure. loadPortfolioData() in
// lib/data-fetcher.ts decides what a failure means (see there).

/**
 * Honest, descriptive User-Agent for server-side feed requests.
 *
 * Behance refuses requests with no User-Agent (HTTP 403) or a generic
 * tool one such as curl's (HTTP 400), so we identify ourselves explicitly
 * instead of relying on whatever the runtime's fetch sends by default.
 */
const FEED_READER_USER_AGENT =
  'yet-another-portfolio-boilerplate/0.1 (+https://github.com/shakedlokits/yet-another-portfolio-boilerplate)';

export const getMediumArticles = async (): Promise<FeedEntry<FeedType.Medium>[]> => {
  if (!process.env.MEDIUM_USERNAME) return [];

  const response = await fetch(`https://medium.com/feed/@${process.env.MEDIUM_USERNAME}`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/103.0.0.0 Safari/537.36',
    },
  });
  if (!response.ok) {
    throw new Error(`Medium feed responded with HTTP ${response.status}`);
  }
  const xml = await response.text();
  const feed = await parser.parseString(xml);

  return feed.items.map(
    (item) =>
      ({
        title: item['title'],
        content: item['content:encoded'],
        snippet: item['content:encodedSnippet'],
        date: item['isoDate'],
        link: item['link'],
        type: FeedType.Medium,
      }) as FeedEntry<FeedType.Medium>
  );
};

export const getBahanceWorks = async (): Promise<FeedEntry<FeedType.Behance>[]> => {
  if (!process.env.BEHANCE_USERNAME) return [];

  const behanceFeedUrl = `https://www.behance.net/feeds/user?username=${encodeURIComponent(process.env.BEHANCE_USERNAME)}`;
  const response = await fetch(behanceFeedUrl, { headers: { 'User-Agent': FEED_READER_USER_AGENT } });
  if (!response.ok) {
    throw new Error(`Behance feed responded with HTTP ${response.status}`);
  }
  const xml = await response.text();
  const feed = await parser.parseString(xml);

  return feed.items.map(
    (item) =>
      ({
        title: item['title'],
        content: item['content'],
        snippet: item['contentSnippet'],
        date: item['isoDate'],
        link: item['link'],
        type: FeedType.Behance,
      }) as FeedEntry<FeedType.Behance>
  );
};

/**
 * The HTML of a Behance project's embed page (behance.net/embed/project/<id>),
 * which names the project and its cover. Unlike project pages, which answer
 * scripts with HTTP 403, embed pages are meant to be loaded by other sites.
 * Used for linked projects older than the 12 the RSS feed lists. A project
 * that isn't public still answers 200, with no cover in it. Throws on HTTP errors.
 */
export const getBehanceProjectEmbedHtml = async (projectId: string): Promise<string> => {
  const embedUrl = `https://www.behance.net/embed/project/${encodeURIComponent(projectId)}`;
  const response = await fetch(embedUrl, { headers: { 'User-Agent': FEED_READER_USER_AGENT } });
  if (!response.ok) {
    throw new Error(`Behance embed page for project ${projectId} responded with HTTP ${response.status}`);
  }
  return response.text();
};

/**
 * Headers for GitHub API requests. When the optional, server-only
 * `GITHUB_TOKEN` is set it's sent too, raising the limit from 60 to 5000
 * requests/hour. With one request per refresh the token is rarely needed.
 */
const getGithubRequestHeaders = (): Record<string, string> => {
  const requestHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': FEED_READER_USER_AGENT,
  };
  if (process.env.GITHUB_TOKEN) {
    requestHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return requestHeaders;
};

/** The fields this site reads from GitHub's "list repositories" response. */
interface GithubRepository {
  name: string;
  description: string | null;
  html_url: string;
  created_at: string;
  archived: boolean;
  fork: boolean;
  visibility: string;
}

/**
 * Lists the user's public, non-fork, non-archived repositories.
 *
 * Uses a single API request: the repository list already includes the name,
 * short description, link and date. READMEs are deliberately not fetched
 * (that cost one extra request per repository); `content` holds the short
 * description instead. Re-add README fetching only if the design needs it.
 */
export const getGithubProjects = async (): Promise<FeedEntry<FeedType.Github>[]> => {
  if (!process.env.GITHUB_USERNAME) return [];

  // per_page=100 (the maximum) so accounts with more than 30 repos aren't cut off.
  const repositoriesUrl = `https://api.github.com/users/${process.env.GITHUB_USERNAME}/repos?per_page=100&sort=created`;
  const response = await fetch(repositoriesUrl, { headers: getGithubRequestHeaders() });
  if (!response.ok) {
    // 403/429 here usually means the hourly rate limit is used up; set GITHUB_TOKEN.
    throw new Error(`GitHub API responded with HTTP ${response.status}`);
  }
  const allRepositories = (await response.json()) as GithubRepository[];
  const repositories = allRepositories.filter(
    (repo) => repo.archived === false && repo.fork === false && repo.visibility === 'public'
  );

  return repositories.map((repository): FeedEntry<FeedType.Github> => ({
    title: repository.name,
    content: repository.description ?? '',
    snippet: repository.description ?? '',
    date: repository.created_at,
    link: repository.html_url,
    type: FeedType.Github,
  }));
};
