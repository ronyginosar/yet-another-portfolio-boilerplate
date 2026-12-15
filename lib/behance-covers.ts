import type { ResearchFile } from './research-types';
import { getBehanceProjectEmbedHtml, type FeedEntry, type FeedType } from './rss-service';

/**
 * Behance cover helpers: find a project's cover in the Behance RSS feed and
 * turn it into the address of the original, uncropped upload.
 *
 * Behance cover addresses look like `/projects/404/<id>.<crop>.<ext>`, where
 * `<crop>` encodes the part of the upload chosen as the cover. The same file
 * name under `/projects/source/` is the whole upload at full size.
 * Feed projects need no extra requests. Projects older than the feed's 12
 * that an entry links explicitly are read from their embed page, one request each.
 */

const COVER_SIZE_SEGMENT = /\/projects\/[^/]+\//;
const ORIGINAL_SIZE_SEGMENT = '/projects/source/';

/** One Behance project's cover, as found in the feed. */
export interface BehanceCover {
  projectId: string;
  title: string;
  /** The project's page on behance.net. */
  projectUrl: string;
  /** The original, uncropped upload behind the cover. */
  originalImageUrl: string;
}

/** Covers from the feed, looked up by project ID or by normalized title. */
export interface BehanceCoverIndex {
  byProjectId: ReadonlyMap<string, BehanceCover>;
  /** Only titles that belong to exactly one project (ambiguous ones are left out). */
  byNormalizedTitle: ReadonlyMap<string, BehanceCover>;
  /**
   * By normalized main title (see `getMainTitle`), again only those that belong
   * to exactly one project: "Inbetween: Visual Selection…" is found as "inbetween".
   */
  byNormalizedMainTitle: ReadonlyMap<string, BehanceCover>;
}

/** An index with no covers, for when Behance is off. */
export const EMPTY_BEHANCE_COVER_INDEX: BehanceCoverIndex = {
  byProjectId: new Map(),
  byNormalizedTitle: new Map(),
  byNormalizedMainTitle: new Map(),
};

/** Anything but a letter or digit, in any script (built with RegExp: the app's TS target predates the `u` flag). */
const NON_LETTER_OR_DIGIT = new RegExp('[^\\p{L}\\p{N}]+', 'gu');

/**
 * Lowercase letters and digits only, so titles match regardless of case,
 * punctuation and whitespace ("Inbetween: Visual…" = "inbetween visual…").
 */
export const normalizeTitle = (title: string): string => title.toLowerCase().replace(NON_LETTER_OR_DIGIT, '');

/**
 * Separators between a main title and its subtitle: a colon, or a dash
 * (-, – or —) or vertical bar with spaces around it. Hyphenated words
 * ("Self-Portrait") are not split.
 */
const SUBTITLE_SEPARATOR = /:|\s[-–—|]\s/;

/**
 * The part of a title before its subtitle, e.g.
 * "Inbetween: Visual Selection in Parametric Design" → "Inbetween",
 * "Here Stood - Visual Interventions" → "Here Stood". A title without a
 * subtitle is returned whole.
 */
export const getMainTitle = (title: string): string => title.split(SUBTITLE_SEPARATOR)[0].trim();

/** Keeps only the keys that belong to exactly one cover, so a match is never a guess between projects. */
const keepUniqueKeys = (coversByKey: Map<string, BehanceCover[]>): Map<string, BehanceCover> =>
  new Map(
    Array.from(coversByKey.entries())
      .filter(([, covers]) => covers.length === 1)
      .map(([key, [cover]]) => [key, cover])
  );

/** Adds a cover under a key, skipping empty keys. */
const addToGroup = (coversByKey: Map<string, BehanceCover[]>, key: string, cover: BehanceCover): void => {
  if (key) coversByKey.set(key, [...(coversByKey.get(key) ?? []), cover]);
};

/** The first <img src="..."> in a feed item's HTML, or '' when there is none. */
export const findFirstImageUrl = (itemHtml: string): string => {
  const imageSourceMatch = itemHtml.match(/<img[^>]+src=['"]([^'"]+)['"]/i);
  return imageSourceMatch?.[1] ?? '';
};

/** A cover address (any size) → its original, uncropped upload. */
export const toOriginalCoverUrl = (coverUrl: string): string =>
  coverUrl.replace(COVER_SIZE_SEGMENT, ORIGINAL_SIZE_SEGMENT);

/**
 * The numeric project ID in a Behance project address, e.g.
 * "https://www.behance.net/gallery/123456/Some-Title" → "123456".
 * Also accepts the bare ID. Returns undefined for anything else.
 */
export const getBehanceProjectId = (projectUrlOrId: string): string | undefined => {
  const trimmedValue = projectUrlOrId.trim();
  if (/^\d+$/.test(trimmedValue)) return trimmedValue;
  return trimmedValue.match(/behance\.net\/gallery\/(\d+)/i)?.[1];
};

/** Indexes the feed's covers by project ID, by normalized title and by normalized main title. */
export const buildBehanceCoverIndex = (works: FeedEntry<FeedType.Behance>[]): BehanceCoverIndex => {
  const byProjectId = new Map<string, BehanceCover>();
  const coversByTitle = new Map<string, BehanceCover[]>();
  const coversByMainTitle = new Map<string, BehanceCover[]>();
  for (const work of works) {
    const projectId = getBehanceProjectId(work.link ?? '');
    const coverUrl = findFirstImageUrl(work.content ?? '');
    if (!projectId || !coverUrl) continue;
    const cover: BehanceCover = {
      projectId,
      title: work.title ?? '',
      projectUrl: work.link,
      originalImageUrl: toOriginalCoverUrl(coverUrl),
    };
    byProjectId.set(projectId, cover);
    addToGroup(coversByTitle, normalizeTitle(cover.title), cover);
    addToGroup(coversByMainTitle, normalizeTitle(getMainTitle(cover.title)), cover);
  }
  return {
    byProjectId,
    byNormalizedTitle: keepUniqueKeys(coversByTitle),
    byNormalizedMainTitle: keepUniqueKeys(coversByMainTitle),
  };
};

/** Escapes a string for use inside a RegExp. */
const escapeForRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Reads a project's cover from its embed page HTML: the first Behance CDN
 * image whose file name contains the project ID, as its original upload.
 * Undefined when the page has no such image (a project that isn't public).
 */
export const parseBehanceEmbedCover = (embedHtml: string, projectId: string): BehanceCover | undefined => {
  const coverPattern = new RegExp(
    `https://[^"'\\s]+/projects/[^/"'\\s]+/[0-9a-f]*${escapeForRegExp(projectId)}\\.[^"'\\s,]+`,
    'i'
  );
  const coverUrl = embedHtml.match(coverPattern)?.[0];
  if (!coverUrl) return undefined;
  const pageTitle = embedHtml.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '';
  return {
    projectId,
    title: pageTitle.replace(/\s*::\s*Behance\s*$/i, '').trim(),
    projectUrl: `https://www.behance.net/gallery/${projectId}`,
    originalImageUrl: toOriginalCoverUrl(coverUrl),
  };
};

/**
 * Project IDs that shown entries link with `behanceProjectUrl` but that
 * aren't in the feed index (older than its 12 newest projects). Entries with
 * a local `image` are skipped: they don't need a cover.
 */
export const findLinkedProjectsOutsideFeed = (researchFile: ResearchFile, coverIndex: BehanceCoverIndex): string[] => {
  const projectIds = researchFile.entries
    .filter((entry) => !entry.hidden && !entry.image && entry.behanceProjectUrl)
    .map((entry) => getBehanceProjectId(entry.behanceProjectUrl ?? ''))
    .filter((projectId): projectId is string => projectId !== undefined && !coverIndex.byProjectId.has(projectId));
  return Array.from(new Set(projectIds));
};

/**
 * Covers of linked projects outside the feed, read from their embed pages in
 * parallel. Projects without a public cover are left out (the research check
 * reports them). Throws when Behance can't be reached.
 */
export const getBehanceCoversOutsideFeed = async (projectIds: string[]): Promise<BehanceCover[]> => {
  const covers = await Promise.all(
    projectIds.map(async (projectId) => parseBehanceEmbedCover(await getBehanceProjectEmbedHtml(projectId), projectId))
  );
  return covers.filter((cover): cover is BehanceCover => cover !== undefined);
};

/**
 * The index plus extra covers, looked up by project ID only: title matching
 * stays limited to the feed, so an explicit link never changes another entry's match.
 */
export const addCoversByProjectId = (
  coverIndex: BehanceCoverIndex,
  extraCovers: BehanceCover[]
): BehanceCoverIndex => ({
  ...coverIndex,
  byProjectId: new Map([
    ...Array.from(coverIndex.byProjectId.entries()),
    ...extraCovers.map((cover): [string, BehanceCover] => [cover.projectId, cover]),
  ]),
});
