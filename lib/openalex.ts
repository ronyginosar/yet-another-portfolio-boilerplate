import type { OpenAlexWork } from './research-types';

/** OpenAlex REST API base. Free and keyless at this volume (one request per refresh). */
const OPENALEX_API_BASE_URL = 'https://api.openalex.org';

/** More than any single author needs; OpenAlex's maximum page size. */
const OPENALEX_PAGE_SIZE = 200;

/** Only the fields this site reads, which keeps the response small. */
const OPENALEX_SELECTED_FIELDS = [
  'id',
  'doi',
  'title',
  'publication_year',
  'authorships',
  'primary_location',
  'abstract_inverted_index',
  'type',
].join(',');

const OPENALEX_USER_AGENT =
  'yet-another-portfolio-boilerplate/0.1 (+https://github.com/shakedlokits/yet-another-portfolio-boilerplate)';

/** The parts of an OpenAlex work object this module reads. */
interface OpenAlexApiWork {
  id: string;
  doi: string | null;
  title: string | null;
  publication_year: number | null;
  type: string | null;
  authorships: { author: { display_name: string } }[];
  primary_location: { source: { display_name: string } | null } | null;
  abstract_inverted_index: Record<string, number[]> | null;
}

interface OpenAlexApiWorkList {
  meta: { count: number };
  results: OpenAlexApiWork[];
}

/**
 * Turns OpenAlex's inverted-index abstract ({ word: [positions] }) back into text.
 * OpenAlex stores abstracts this way for licensing reasons.
 */
export const rebuildAbstract = (invertedIndex: Record<string, number[]> | null): string | undefined => {
  if (!invertedIndex) return undefined;
  const wordsByPosition: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const position of positions) wordsByPosition[position] = word;
  }
  const abstractText = wordsByPosition.filter(Boolean).join(' ').trim();
  return abstractText || undefined;
};

/** "https://openalex.org/W123" → "W123"; also accepts the bare ID. */
export const toShortOpenAlexId = (openAlexIdOrUrl: string): string =>
  openAlexIdOrUrl
    .trim()
    .replace(/^https?:\/\/openalex\.org\//i, '')
    .toUpperCase();

/** "https://doi.org/10.1/ABC" → "10.1/abc"; DOIs are case-insensitive. */
export const normalizeDoi = (doiOrUrl: string): string =>
  doiOrUrl
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .toLowerCase();

/** Maps one API work to the site's reduced shape. */
export const toOpenAlexWork = (apiWork: OpenAlexApiWork): OpenAlexWork => ({
  openalexId: toShortOpenAlexId(apiWork.id),
  doi: apiWork.doi ? normalizeDoi(apiWork.doi) : undefined,
  title: apiWork.title ?? '',
  authors: apiWork.authorships.map((authorship) => authorship.author.display_name),
  year: apiWork.publication_year ?? undefined,
  venue: apiWork.primary_location?.source?.display_name ?? undefined,
  abstract: rebuildAbstract(apiWork.abstract_inverted_index),
  type: apiWork.type ?? undefined,
});

/**
 * Lists the works OpenAlex attributes to `OPENALEX_AUTHOR_ID` (e.g. "A5009182621",
 * from the author's page on openalex.org), oldest first.
 *
 * Like the other fetchers: returns [] when the env var is unset (source
 * switched off) and throws on any network, HTTP or parse failure.
 */
export const getOpenAlexWorks = async (): Promise<OpenAlexWork[]> => {
  const authorId = process.env.OPENALEX_AUTHOR_ID;
  if (!authorId) return [];

  const worksUrl = new URL(`${OPENALEX_API_BASE_URL}/works`);
  worksUrl.searchParams.set('filter', `author.id:${toShortOpenAlexId(authorId)}`);
  worksUrl.searchParams.set('per-page', String(OPENALEX_PAGE_SIZE));
  worksUrl.searchParams.set('select', OPENALEX_SELECTED_FIELDS);
  worksUrl.searchParams.set('sort', 'publication_year:asc');

  const response = await fetch(worksUrl, { headers: { 'User-Agent': OPENALEX_USER_AGENT } });
  if (!response.ok) {
    throw new Error(`OpenAlex responded with HTTP ${response.status}`);
  }
  const workList = (await response.json()) as OpenAlexApiWorkList;
  if (!Array.isArray(workList.results)) {
    throw new Error('OpenAlex returned an unexpected response (no results list)');
  }
  return workList.results.map(toOpenAlexWork);
};
