import { GetServerSidePropsContext } from 'next';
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
 * To change the cadence, edit this one value, e.g. weekly: `7 * 24 * 60 * 60`.
 */
export const CONTENT_REFRESH_INTERVAL_SECONDS = 24 * 60 * 60;

/**
 * Fetches every data source in parallel. Each source handles its own errors
 * and resolves to an empty value, so one failing platform never breaks the page.
 */
const loadAllData = async (): Promise<DataProps> => {
  const [projects, works, articles, resume] = await Promise.all([
    getGithubProjects(),
    getBahanceWorks(),
    getMediumArticles(),
    getResume(),
  ]);

  return { projects, works, articles, resume };
};

/**
 * Default for pages: static page, regenerated at most once per
 * CONTENT_REFRESH_INTERVAL_SECONDS (see above).
 */
export const getStaticProps = async (): Promise<{ props: DataProps; revalidate: number }> => {
  return { props: await loadAllData(), revalidate: CONTENT_REFRESH_INTERVAL_SECONDS };
};

/**
 * Alternative for pages that must render per request. The CDN still caches
 * the response for the same interval, so external APIs aren't hit per visit.
 */
export const getServerSideProps = async ({ res }: GetServerSidePropsContext): Promise<{ props: DataProps }> => {
  res.setHeader(
    'Cache-Control',
    `public, s-maxage=${CONTENT_REFRESH_INTERVAL_SECONDS}, stale-while-revalidate=${CONTENT_REFRESH_INTERVAL_SECONDS}`
  );

  return { props: await loadAllData() };
};

export interface DataProps {
  projects: FeedEntry<FeedType.Github>[];
  works: FeedEntry<FeedType.Behance>[];
  articles: FeedEntry<FeedType.Medium>[];
  /** Resume from `content/resume.json`, or null if it hasn't been synced yet. */
  resume: ResumeData | null;
}
