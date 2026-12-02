import Parser from 'rss-parser';
import { createLogger } from './logger';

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
const logger = createLogger('rss-service');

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

  try {
    const response = await fetch(`https://medium.com/feed/@${process.env.MEDIUM_USERNAME}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/103.0.0.0 Safari/537.36',
      },
    });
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
        } as FeedEntry<FeedType.Medium>)
    );
  } catch (error) {
    logger.error(error, 'Failed to fetch articles from medium');
    return [];
  }
};

export const getBahanceWorks = async (): Promise<FeedEntry<FeedType.Behance>[]> => {
  if (!process.env.BEHANCE_USERNAME) return [];

  try {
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
        } as FeedEntry<FeedType.Behance>)
    );
  } catch (error) {
    logger.error(error, 'Failed to fetch works from behance');
    return [];
  }
};

/**
 * Headers for GitHub API requests. When the server-only `GITHUB_TOKEN` is set,
 * it's sent so the limit rises from 60 to 5000 requests/hour — each page
 * render costs one request plus one per repository README.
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

/**
 * Returns a repository's README as text, or an empty string if it has none
 * or the request fails — a single repository must never break the whole page.
 */
const getReadmeContent = async (repositoryName: string): Promise<string> => {
  try {
    const readmeUrl = `https://api.github.com/repos/${process.env.GITHUB_USERNAME}/${repositoryName}/readme`;
    const response = await fetch(readmeUrl, { headers: getGithubRequestHeaders() });
    if (!response.ok) return '';

    const readmePayload = await response.json();
    return readmePayload.content ? Buffer.from(readmePayload.content, 'base64').toString() : '';
  } catch (error) {
    logger.warn(error, `Failed to fetch README for ${repositoryName}`);
    return '';
  }
};

export const getGithubProjects = async (): Promise<FeedEntry<FeedType.Github>[]> => {
  if (!process.env.GITHUB_USERNAME) return [];

  try {
    const repositoriesUrl = `https://api.github.com/users/${process.env.GITHUB_USERNAME}/repos`;
    const response = await fetch(repositoriesUrl, { headers: getGithubRequestHeaders() });
    if (!response.ok) {
      // 403/429 here usually means the hourly rate limit is used up; set GITHUB_TOKEN.
      throw new Error(`GitHub API responded with HTTP ${response.status}`);
    }
    const json = await response.json();
    const repositories = json.filter(
      (repo: any) => repo.archived === false && repo.fork === false && repo.visibility === 'public'
    );

    // `await` keeps any rejection inside this try/catch instead of crashing the page.
    return await Promise.all(
      repositories.map(
        async (item: any) =>
          ({
            title: item['name'],
            content: await getReadmeContent(item['name']),
            snippet: item['description'],
            date: item['created_at'],
            link: item['html_url'],
            type: FeedType.Github,
          } as FeedEntry<FeedType.Github>)
      )
    );
  } catch (error) {
    logger.error(error, 'Failed to fetch projects from github');
    return [];
  }
};
