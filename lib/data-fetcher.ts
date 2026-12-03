import { getResume } from './resume';
import type { ResumeData } from './resume-types';
import { FeedEntry, FeedType, getBahanceWorks, getGithubProjects, getMediumArticles } from './rss-service';

/**
 * How often the site re-fetches content from Behance, GitHub, etc.
 *
 * Currently **daily**. The page is served from Vercel's cache; once it's older
 * than this, the next visitor still gets the cached page while a fresh copy
 * is built in the background (Incremental Static Regeneration). Every deploy
 * also refreshes it immediately.
 *
 * To change the cadence, edit this value, e.g. weekly: `7 * 24 * 60 * 60`, and
 * the `revalidate` export in each page under app/ (Next needs a literal there).
 */
export const CONTENT_REFRESH_INTERVAL_SECONDS = 24 * 60 * 60;

/**
 * Fetches every data source in parallel. Call it from Server Components.
 * Each source handles its own errors and resolves to an empty value, so one failing platform never breaks the page.
 */
export const loadPortfolioData = async (): Promise<DataProps> => {
  const [projects, works, articles, resume] = await Promise.all([
    getGithubProjects(),
    getBahanceWorks(),
    getMediumArticles(),
    getResume(),
  ]);

  return { projects, works, articles, resume };
};

export interface DataProps {
  projects: FeedEntry<FeedType.Github>[];
  works: FeedEntry<FeedType.Behance>[];
  articles: FeedEntry<FeedType.Medium>[];
  /** Resume from `content/resume.json`, or null if it hasn't been synced yet. */
  resume: ResumeData | null;
}
