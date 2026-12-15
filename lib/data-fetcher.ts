import {
  addCoversByProjectId,
  buildBehanceCoverIndex,
  findLinkedProjectsOutsideFeed,
  getBehanceCoversOutsideFeed,
} from './behance-covers';
import { createLogger } from './logger';
import { getOpenAlexWorks } from './openalex';
import { mergeResearch, readResearchFile } from './research';
import type { ResearchData } from './research-types';
import { getResume } from './resume';
import type { ResumeData } from './resume-types';
import { FeedEntry, FeedType, getBahanceWorks, getGithubProjects, getMediumArticles } from './rss-service';

/**
 * How often the site re-fetches content from Behance, GitHub, OpenAlex, etc.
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

const logger = createLogger('data-fetcher');

/**
 * True while a deployed site re-renders a page in the background (ISR).
 * False in local dev and during `next build` (NEXT_PHASE is set while building).
 */
const isBackgroundRefresh = (): boolean =>
  process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build';

/**
 * Fetches every data source in parallel. Call it from Server Components.
 *
 * When a source fails:
 * - During a background refresh on the live site, this throws. Next.js then
 *   keeps serving the last good page and retries at the next refresh, so a
 *   short Behance/GitHub outage never empties a section of the live site.
 * - During a build or in local dev, the failed source is logged and shown as
 *   empty, so an outage can't block a deploy or break the dev server.
 */
export const loadPortfolioData = async (): Promise<DataProps> => {
  const [projectsResult, worksResult, articlesResult, openAlexResult, resume, researchFile] = await Promise.all([
    settle(getGithubProjects()),
    settle(getBahanceWorks()),
    settle(getMediumArticles()),
    settle(getOpenAlexWorks()),
    getResume(),
    // A broken content/research.json throws: better a failed build than an empty section.
    readResearchFile(),
  ]);

  // Research entries can link Behance projects older than the feed's 12; read
  // those covers from their embed pages (one request each, only when needed).
  const feedCoverIndex = buildBehanceCoverIndex(worksResult.entries);
  const olderCoversResult = await settle(
    getBehanceCoversOutsideFeed(findLinkedProjectsOutsideFeed(researchFile, feedCoverIndex))
  );

  const failedSources = Object.entries({
    github: projectsResult,
    behance: worksResult,
    medium: articlesResult,
    openalex: openAlexResult,
    'behance (linked research covers)': olderCoversResult,
  })
    .filter(([, sourceResult]) => sourceResult.error !== undefined)
    .map(([sourceName, sourceResult]) => {
      logger.error(sourceResult.error, `Failed to fetch from ${sourceName}`);
      return sourceName;
    });

  if (failedSources.length > 0 && isBackgroundRefresh()) {
    throw new Error(`Keeping the previous page: failed to fetch from ${failedSources.join(', ')}`);
  }

  return {
    projects: projectsResult.entries,
    works: worksResult.entries,
    articles: articlesResult.entries,
    resume,
    research: {
      items: mergeResearch(
        openAlexResult.entries,
        researchFile,
        addCoversByProjectId(feedCoverIndex, olderCoversResult.entries)
      ),
      openAlexWorkCount: openAlexResult.entries.length,
    },
  };
};

/** Outcome of one source: its entries, or an empty list plus the error. */
interface SourceResult<Entry> {
  entries: Entry[];
  error?: unknown;
}

/** Waits for a fetcher without throwing, so every source gets a chance to finish. */
const settle = async <Entry>(pendingEntries: Promise<Entry[]>): Promise<SourceResult<Entry>> => {
  try {
    return { entries: await pendingEntries };
  } catch (error) {
    return { entries: [], error };
  }
};

export interface DataProps {
  projects: FeedEntry<FeedType.Github>[];
  works: FeedEntry<FeedType.Behance>[];
  articles: FeedEntry<FeedType.Medium>[];
  /** Resume from `content/resume.json`, or null if it hasn't been synced yet. */
  resume: ResumeData | null;
  /**
   * Papers from OpenAlex merged with `content/research.json`. Only entries in
   * that file are included, with or without an image (see lib/research.ts).
   */
  research: ResearchData;
}
