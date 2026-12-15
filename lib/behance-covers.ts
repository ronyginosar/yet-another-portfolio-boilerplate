import type { FeedEntry, FeedType } from './rss-service';

/**
 * Behance cover helpers: find a project's cover in the Behance RSS feed and
 * turn it into the address of the original, uncropped upload.
 *
 * Behance cover addresses look like `/projects/404/<id>.<crop>.<ext>`, where
 * `<crop>` encodes the part of the upload chosen as the cover. The same file
 * name under `/projects/source/` is the whole upload at full size.
 * No extra requests: everything comes from the feed the site already fetches.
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
