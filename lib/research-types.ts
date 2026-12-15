/**
 * Types for the research / publications section.
 *
 * Papers come from two places:
 * - OpenAlex (https://openalex.org), fetched by `getOpenAlexWorks()` in
 *   lib/openalex.ts when `OPENALEX_AUTHOR_ID` is set.
 * - `content/research.json`, a hand-edited file that adds what OpenAlex can't
 *   know (image, PDF, extra links, order) and may override any field.
 *
 * lib/research.ts merges the two into `ResearchItem`s for the page.
 */

/**
 * Where a piece of research stands. "published" (the default) is a finished
 * paper; "under-review" and "wip" are usually manual entries (no OpenAlex ID).
 */
export type ResearchStatus = 'published' | 'under-review' | 'wip';

/** Every valid `status`, for validation. */
export const RESEARCH_STATUSES: readonly ResearchStatus[] = ['published', 'under-review', 'wip'];

/** A labelled link, e.g. `{ "label": "project page", "href": "https://…" }`. */
export interface ResearchLink {
  label: string;
  href: string;
}

/** One paper as OpenAlex describes it, reduced to the fields the site uses. */
export interface OpenAlexWork {
  /** Short OpenAlex work ID, e.g. "W2807936273". */
  openalexId: string;
  /** Bare DOI without the https://doi.org/ prefix, e.g. "10.1145/3196709.3196813". */
  doi?: string;
  title: string;
  authors: string[];
  year?: number;
  /** Conference, journal or repository name. */
  venue?: string;
  /** Plain-text abstract, rebuilt from OpenAlex's inverted index. */
  abstract?: string;
  /** OpenAlex work type, e.g. "article", "preprint". */
  type?: string;
}

/**
 * One entry of `content/research.json`.
 *
 * An entry linked to OpenAlex (`openalexId` or `doi`) only needs the fields
 * OpenAlex lacks; any other field set here overrides OpenAlex's value. An entry
 * with neither key is a manual paper, so it needs its own `title` (and `year`
 * when published). Work in progress and papers under review are manual entries
 * with a `status`.
 */
export interface ResearchFileEntry {
  /** Stable slug, e.g. "parametric-habitat". Also the name for its image and PDF. */
  id: string;
  /** OpenAlex work ID to match, e.g. "W2807936273". */
  openalexId?: string;
  /** DOI to match when there's no `openalexId`, with or without the https://doi.org/ prefix. */
  doi?: string;
  /** "published" (default), "under-review" or "wip". */
  status?: ResearchStatus;
  /**
   * Image path under public/, e.g. "/images/research/parametric-habitat.jpg".
   * Optional: an entry without any image (this, `behanceProjectUrl` or a
   * Behance title match) is still shown, and the page decides how to draw it.
   * Only `hidden: true` keeps an entry off the site.
   */
  image?: string;
  /**
   * A Behance project whose cover becomes the image, e.g.
   * "https://www.behance.net/gallery/123456/Title" (or just "123456"). Uses the
   * original, uncropped upload. Any public project works: those in the feed
   * (its 12 newest) cost nothing, older ones one request to their embed page
   * per refresh. A local `image` takes precedence.
   */
  behanceProjectUrl?: string;
  /**
   * Without `image` or `behanceProjectUrl`, the cover of the Behance project
   * with the same title (case, punctuation and whitespace ignored) is used,
   * or failing that the one with the same main title, the part before ":" or
   * " - " ("Inbetween" matches "Inbetween: Visual Selection in Parametric Design").
   * Set to false to switch that off for this entry.
   */
  behanceTitleMatch?: boolean;
  /** Downloadable PDF path under public/, e.g. "/research/parametric-habitat.pdf". */
  pdf?: string;
  /** Extra links (project page, video…), shown after the DOI link. */
  links?: ResearchLink[];
  /** Position in the list (lower first). Entries without one follow, newest year first. */
  order?: number;
  /** True keeps the entry in the file but off the site. */
  hidden?: boolean;
  /** Overrides (or, for manual entries, provides) OpenAlex's fields. */
  title?: string;
  authors?: string[];
  year?: number;
  venue?: string;
  abstract?: string;
  /** Free-text citation, if the design shows one instead of building it from the fields. */
  citation?: string;
}

/** Shape of `content/research.json`. */
export interface ResearchFile {
  entries: ResearchFileEntry[];
}

/** One paper ready to show: OpenAlex data with the file's fields on top. */
export interface ResearchItem {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  abstract?: string;
  citation?: string;
  status: ResearchStatus;
  /**
   * Image to show: a path under public/, or a Behance cover address (https://…).
   * Undefined when the entry has no image; the page decides how to draw it.
   */
  image?: string;
  /**
   * Where `image` comes from: "local" (`image`), "behance" (`behanceProjectUrl`)
   * or "behance-title" (a Behance project with the same title or main title).
   * Undefined when there's no image.
   */
  imageSource?: 'local' | 'behance' | 'behance-title';
  /** The Behance project the image came from, when it came from Behance. */
  behanceProjectUrl?: string;
  /** Downloadable PDF path under public/, if any. */
  pdf?: string;
  /** https://doi.org/… link, when the paper has a DOI. */
  doiUrl?: string;
  links: ResearchLink[];
  openalexId?: string;
}

/** What the page receives: the items to show, plus a count for the health check. */
export interface ResearchData {
  items: ResearchItem[];
  /** How many works OpenAlex returned (0 when it's switched off). */
  openAlexWorkCount: number;
}
