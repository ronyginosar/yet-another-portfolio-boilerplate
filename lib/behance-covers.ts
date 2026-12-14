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

/** Maps each project ID in the feed to its original cover address. */
export const buildBehanceCoverIndex = (works: FeedEntry<FeedType.Behance>[]): Map<string, string> => {
  const originalCoverByProjectId = new Map<string, string>();
  for (const work of works) {
    const projectId = getBehanceProjectId(work.link ?? '');
    const coverUrl = findFirstImageUrl(work.content ?? '');
    if (projectId && coverUrl) originalCoverByProjectId.set(projectId, toOriginalCoverUrl(coverUrl));
  }
  return originalCoverByProjectId;
};
