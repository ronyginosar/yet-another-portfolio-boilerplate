import type { DataProps } from './data-fetcher';

/**
 * Name of the <meta> tag that carries the content status. Read by
 * scripts/check-site-health.mjs; keep the two in sync if you rename it.
 */
export const CONTENT_STATUS_META_NAME = 'content-status';

/** How much content one source returned, and whether it's configured at all. */
export interface SourceStatus {
  /** False when the source's username env var is unset (source switched off). */
  enabled: boolean;
  count: number;
}

/**
 * A small, public summary of the data a page was rendered with. Embedded in
 * the page so an outside check can tell whether the daily refresh still works
 * without access to the hosting logs. Contains no content, only counts.
 */
export interface ContentStatus {
  /** When this page was rendered (ISO 8601). Advances with every successful refresh. */
  generatedAt: string;
  sources: {
    behance: SourceStatus;
    github: SourceStatus;
    medium: SourceStatus;
    resume: SourceStatus;
    /** Counts the works OpenAlex returned, not the (curated) papers shown. */
    openalex: SourceStatus;
  };
}

/** Builds the status for a page from the data it was rendered with. */
export const buildContentStatus = ({ projects, works, articles, resume, research }: DataProps): ContentStatus => ({
  generatedAt: new Date().toISOString(),
  sources: {
    behance: { enabled: Boolean(process.env.BEHANCE_USERNAME), count: works.length },
    github: { enabled: Boolean(process.env.GITHUB_USERNAME), count: projects.length },
    medium: { enabled: Boolean(process.env.MEDIUM_USERNAME), count: articles.length },
    resume: { enabled: true, count: resume?.work?.length ?? 0 },
    openalex: { enabled: Boolean(process.env.OPENALEX_AUTHOR_ID), count: research.openAlexWorkCount },
  },
});
