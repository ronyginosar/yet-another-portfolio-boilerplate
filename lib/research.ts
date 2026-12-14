import { promises as fileSystem } from 'fs';
import path from 'path';
import { getBehanceProjectId } from './behance-covers';
import { normalizeDoi, toShortOpenAlexId } from './openalex';
import type { OpenAlexWork, ResearchFile, ResearchFileEntry, ResearchItem } from './research-types';

/**
 * Location of the research file, relative to the project root. Hand-edited;
 * `npm run research:check` reports what it's missing.
 */
export const RESEARCH_FILE_PATH = path.join(process.cwd(), 'content', 'research.json');

/**
 * Loads `content/research.json`.
 *
 * Server-side only. Returns no entries when the file doesn't exist; throws when
 * it exists but can't be parsed, so a typo fails the build instead of silently
 * emptying the research section.
 */
export const readResearchFile = async (): Promise<ResearchFile> => {
  let fileContents: string;
  try {
    fileContents = await fileSystem.readFile(RESEARCH_FILE_PATH, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { entries: [] };
    throw error;
  }
  const researchFile = JSON.parse(fileContents) as Partial<ResearchFile>;
  if (!Array.isArray(researchFile.entries)) {
    throw new Error('content/research.json needs an "entries" list');
  }
  return { entries: researchFile.entries };
};

/** Finds the OpenAlex work a file entry refers to, by OpenAlex ID first, then DOI. */
export const findMatchingWork = (entry: ResearchFileEntry, works: OpenAlexWork[]): OpenAlexWork | undefined => {
  if (entry.openalexId) {
    const openalexId = toShortOpenAlexId(entry.openalexId);
    const workById = works.find((work) => work.openalexId === openalexId);
    if (workById) return workById;
  }
  if (entry.doi) {
    const doi = normalizeDoi(entry.doi);
    return works.find((work) => work.doi === doi);
  }
  return undefined;
};

/** True when the entry is tied to OpenAlex (as opposed to a manual paper). */
export const isLinkedToOpenAlex = (entry: ResearchFileEntry): boolean => Boolean(entry.openalexId || entry.doi);

/** Covers from the Behance feed, keyed by project ID (see lib/behance-covers.ts). */
export type BehanceCoverIndex = ReadonlyMap<string, string>;

/**
 * The image an entry shows: its local `image`, else its Behance project's
 * original cover (when that project is in the feed), else none.
 */
export const resolveResearchImage = (
  entry: ResearchFileEntry,
  behanceCovers: BehanceCoverIndex
): Pick<ResearchItem, 'image' | 'imageSource'> | undefined => {
  if (entry.image) return { image: entry.image, imageSource: 'local' };
  const projectId = entry.behanceProjectUrl ? getBehanceProjectId(entry.behanceProjectUrl) : undefined;
  const behanceCoverUrl = projectId ? behanceCovers.get(projectId) : undefined;
  return behanceCoverUrl ? { image: behanceCoverUrl, imageSource: 'behance' } : undefined;
};

/**
 * Builds one item from a file entry and its OpenAlex work (if any).
 * Returns undefined when the entry shouldn't be shown.
 */
const toResearchItem = (
  entry: ResearchFileEntry,
  work: OpenAlexWork | undefined,
  behanceCovers: BehanceCoverIndex
): ResearchItem | undefined => {
  const resolvedImage = resolveResearchImage(entry, behanceCovers);
  if (entry.hidden || !resolvedImage) return undefined;
  // A linked entry whose paper OpenAlex no longer lists (or that is switched
  // off) is shown only if the file carries the essentials itself.
  const title = entry.title ?? work?.title;
  if (!title) return undefined;

  const doi = entry.doi ? normalizeDoi(entry.doi) : work?.doi;
  return {
    id: entry.id,
    title,
    authors: entry.authors ?? work?.authors ?? [],
    year: entry.year ?? work?.year,
    venue: entry.venue ?? work?.venue,
    abstract: entry.abstract ?? work?.abstract,
    citation: entry.citation,
    status: entry.status ?? 'published',
    ...resolvedImage,
    pdf: entry.pdf,
    doiUrl: doi ? `https://doi.org/${doi}` : undefined,
    links: entry.links ?? [],
    openalexId: work?.openalexId ?? (entry.openalexId ? toShortOpenAlexId(entry.openalexId) : undefined),
  };
};

/** Sort: entries with `order` first (ascending), then newest year first. */
const compareResearchItems = (
  [firstItem, firstOrder]: [ResearchItem, number | undefined],
  [secondItem, secondOrder]: [ResearchItem, number | undefined]
): number => {
  const firstRank = firstOrder ?? Number.POSITIVE_INFINITY;
  const secondRank = secondOrder ?? Number.POSITIVE_INFINITY;
  if (firstRank !== secondRank) return firstRank - secondRank;
  return (secondItem.year ?? 0) - (firstItem.year ?? 0);
};

/**
 * Merges OpenAlex works with `content/research.json` into the items to show.
 *
 * Only file entries become items: an OpenAlex work with no entry (or one without
 * an image) stays off the site until you add it, so a paper OpenAlex wrongly
 * attributes to you never appears unreviewed. `npm run research:check` lists them.
 * Every status ("published", "under-review", "wip") is included; the page
 * decides how to group them.
 */
export const mergeResearch = (
  works: OpenAlexWork[],
  researchFile: ResearchFile,
  behanceCovers: BehanceCoverIndex = new Map()
): ResearchItem[] =>
  researchFile.entries
    .map((entry): [ResearchItem | undefined, number | undefined] => [
      toResearchItem(entry, findMatchingWork(entry, works), behanceCovers),
      entry.order,
    ])
    .filter((pair): pair is [ResearchItem, number | undefined] => pair[0] !== undefined)
    .sort(compareResearchItems)
    .map(([researchItem]) => researchItem);

/** OpenAlex works that no file entry refers to yet. */
export const findUnlistedWorks = (works: OpenAlexWork[], researchFile: ResearchFile): OpenAlexWork[] =>
  works.filter((work) => !researchFile.entries.some((entry) => findMatchingWork(entry, [work]) !== undefined));
