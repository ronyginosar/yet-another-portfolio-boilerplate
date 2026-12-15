/**
 * Pure comparison logic for `npm run research:check`: what changed on OpenAlex
 * since the last snapshot, and what `content/research.json` is missing.
 * No I/O here, so it can be unit-tested (tests/research.test.ts).
 */
import {
  EMPTY_BEHANCE_COVER_INDEX,
  getBehanceProjectId,
  getMainTitle,
  normalizeTitle,
  type BehanceCoverIndex,
} from '../../lib/behance-covers';
import { findMatchingWork, findUnlistedWorks, isLinkedToOpenAlex, resolveResearchImage } from '../../lib/research';
import {
  RESEARCH_STATUSES,
  type OpenAlexWork,
  type ResearchFile,
  type ResearchFileEntry,
} from '../../lib/research-types';

/** The last acknowledged OpenAlex state, committed as content/research-openalex.json. */
export interface OpenAlexSnapshot {
  $comment?: string;
  authorId: string;
  works: OpenAlexWork[];
}

/** One field that differs between the snapshot and OpenAlex now. */
export interface WorkFieldChange {
  field: keyof OpenAlexWork;
  before: string;
  after: string;
}

/** Differences between the snapshot and the current OpenAlex works. */
export interface OpenAlexChanges {
  addedWorks: OpenAlexWork[];
  removedWorks: OpenAlexWork[];
  changedWorks: { work: OpenAlexWork; fieldChanges: WorkFieldChange[] }[];
}

/** Fields compared between snapshot and now. `openalexId` is the match key. */
const COMPARED_FIELDS: (keyof OpenAlexWork)[] = ['title', 'authors', 'year', 'venue', 'doi', 'type', 'abstract'];

/** Longest text shown for a changed field in the report. */
const MAX_REPORTED_VALUE_LENGTH = 120;

/** A field's value as short, comparable text. */
const describeFieldValue = (value: OpenAlexWork[keyof OpenAlexWork]): string => {
  if (value === undefined || value === '') return '(none)';
  const text = Array.isArray(value) ? value.join(', ') : String(value);
  return text.length > MAX_REPORTED_VALUE_LENGTH ? `${text.slice(0, MAX_REPORTED_VALUE_LENGTH)}…` : text;
};

/** Sorts works by OpenAlex ID so the snapshot file diffs cleanly. */
export const sortWorksForSnapshot = (works: OpenAlexWork[]): OpenAlexWork[] =>
  [...works].sort((firstWork, secondWork) => firstWork.openalexId.localeCompare(secondWork.openalexId));

/** Compares the snapshot with the current works (by OpenAlex ID). */
export const findOpenAlexChanges = (snapshotWorks: OpenAlexWork[], currentWorks: OpenAlexWork[]): OpenAlexChanges => {
  const snapshotWorksById = new Map(snapshotWorks.map((work) => [work.openalexId, work]));
  const currentIds = new Set(currentWorks.map((work) => work.openalexId));

  const changedWorks: OpenAlexChanges['changedWorks'] = [];
  for (const currentWork of currentWorks) {
    const snapshotWork = snapshotWorksById.get(currentWork.openalexId);
    if (!snapshotWork) continue;
    const fieldChanges = COMPARED_FIELDS.flatMap((field): WorkFieldChange[] => {
      const before = JSON.stringify(snapshotWork[field] ?? null);
      const after = JSON.stringify(currentWork[field] ?? null);
      if (before === after) return [];
      return [
        { field, before: describeFieldValue(snapshotWork[field]), after: describeFieldValue(currentWork[field]) },
      ];
    });
    if (fieldChanges.length > 0) changedWorks.push({ work: currentWork, fieldChanges });
  }

  return {
    addedWorks: currentWorks.filter((work) => !snapshotWorksById.has(work.openalexId)),
    removedWorks: snapshotWorks.filter((work) => !currentIds.has(work.openalexId)),
    changedWorks,
  };
};

/** True when OpenAlex differs from the snapshot in any way. */
export const hasOpenAlexChanges = (changes: OpenAlexChanges): boolean =>
  changes.addedWorks.length + changes.removedWorks.length + changes.changedWorks.length > 0;

/** What the file check needs to know besides the file itself. */
export interface ResearchFileCheckContext {
  /** Works OpenAlex lists now. */
  currentWorks: OpenAlexWork[];
  /** False when OPENALEX_AUTHOR_ID is unset (linked entries can't be verified). */
  openAlexEnabled: boolean;
  /** Covers from the Behance feed; undefined when Behance is off or couldn't be read. */
  behanceCovers?: BehanceCoverIndex;
  /** Whether a path under public/ exists (injected for tests). */
  publicFileExists: (publicPath: string) => boolean;
}

/** Things to fix in `content/research.json`, as human-readable lines. */
export const findResearchFileProblems = (
  researchFile: ResearchFile,
  { currentWorks, openAlexEnabled, behanceCovers, publicFileExists }: ResearchFileCheckContext
): string[] => {
  const problems: string[] = [];
  const seenIds = new Set<string>();

  for (const unlistedWork of findUnlistedWorks(currentWorks, researchFile)) {
    problems.push(
      `Not on the site yet: “${unlistedWork.title}” (${unlistedWork.year ?? 'no year'}, ${unlistedWork.openalexId}). ` +
        'Add an entry with this openalexId (an image is optional), or one with "hidden": true to skip it.'
    );
  }

  for (const entry of researchFile.entries) {
    const entryName = `Entry "${entry.id}"`;
    if (seenIds.has(entry.id)) problems.push(`${entryName}: the id is used twice.`);
    seenIds.add(entry.id);
    if (entry.hidden) continue;

    const status = entry.status ?? 'published';
    if (!RESEARCH_STATUSES.includes(status)) {
      problems.push(`${entryName}: unknown "status" "${status}" (use ${RESEARCH_STATUSES.join(', ')}).`);
    }
    if (isLinkedToOpenAlex(entry) && openAlexEnabled && !findMatchingWork(entry, currentWorks)) {
      problems.push(`${entryName}: OpenAlex doesn't list ${entry.openalexId ?? entry.doi} (any more). Check the ID.`);
    }
    if (!isLinkedToOpenAlex(entry)) {
      if (!entry.title) problems.push(`${entryName}: a manual entry (no openalexId/doi) needs its own "title".`);
      if (!entry.year && status === 'published') {
        problems.push(`${entryName}: a published manual entry needs a "year".`);
      }
    }

    if (entry.behanceProjectUrl) {
      const projectId = getBehanceProjectId(entry.behanceProjectUrl);
      if (!projectId) {
        problems.push(`${entryName}: "behanceProjectUrl" isn't a behance.net/gallery/<id>/… address or an ID.`);
      } else if (!entry.image && behanceCovers && !behanceCovers.byProjectId.has(projectId)) {
        problems.push(
          `${entryName}: Behance project ${projectId} has no public cover (unpublished or deleted?), so it has no image.`
        );
      }
    }
    for (const [fieldName, publicPath] of [
      ['image', entry.image],
      ['pdf', entry.pdf],
    ] as const) {
      if (!publicPath) continue;
      if (!publicPath.startsWith('/')) {
        problems.push(`${entryName}: "${fieldName}" should start with "/" (a path under public/).`);
      } else if (!publicFileExists(publicPath)) {
        problems.push(`${entryName}: ${fieldName} file public${publicPath} doesn't exist.`);
      }
    }
  }
  return problems;
};

export { normalizeTitle };

/**
 * Shown entries that have no image, as report lines (a reminder, not a
 * problem: they're on the site, and the page draws them without one).
 * `behanceCovers` is undefined when Behance is off or couldn't be read; then
 * entries relying on Behance aren't listed, since their cover can't be checked.
 */
export const describeEntriesWithoutImage = (
  researchFile: ResearchFile,
  currentWorks: OpenAlexWork[],
  behanceCovers: BehanceCoverIndex | undefined
): string[] =>
  researchFile.entries.flatMap((entry) => {
    if (entry.hidden || entry.image) return [];
    if (!behanceCovers && entry.behanceProjectUrl) return [];
    const title = entry.title ?? findMatchingWork(entry, currentWorks)?.title;
    if (behanceCovers && resolveResearchImage(entry, title, behanceCovers)) return [];
    return [`Entry "${entry.id}": shown without an image. Add "image" or "behanceProjectUrl" if it should have one.`];
  });

/**
 * Entries whose image comes from a Behance project matched by title, as report
 * lines, so a wrong match is easy to spot (and switch off with "behanceTitleMatch": false).
 */
export const describeBehanceTitleMatches = (
  researchFile: ResearchFile,
  currentWorks: OpenAlexWork[],
  behanceCovers: BehanceCoverIndex
): string[] =>
  researchFile.entries.flatMap((entry) => {
    if (entry.hidden) return [];
    const title = entry.title ?? findMatchingWork(entry, currentWorks)?.title;
    const resolvedImage = resolveResearchImage(entry, title, behanceCovers);
    if (resolvedImage?.imageSource !== 'behance-title') return [];
    return [
      `Entry "${entry.id}": image from the Behance project with a matching title (${resolvedImage.behanceProjectUrl}). ` +
        'If that\'s the wrong project, set "behanceTitleMatch": false or a "behanceProjectUrl".',
    ];
  });

/** Scholar titles that neither OpenAlex nor content/research.json know about. */
export const findTitlesMissingElsewhere = (
  scholarTitles: string[],
  currentWorks: OpenAlexWork[],
  researchFile: ResearchFile
): string[] => {
  const knownTitles = new Set(
    [...currentWorks.map((work) => work.title), ...researchFile.entries.map((entry) => entry.title ?? '')]
      .map(normalizeTitle)
      .filter(Boolean)
  );
  return scholarTitles.filter((scholarTitle) => !knownTitles.has(normalizeTitle(scholarTitle)));
};

/** Longest abstract excerpt shown in a new paper's checklist. */
const MAX_ABSTRACT_EXCERPT_LENGTH = 300;

/** Most title words kept in a suggested entry id, so long titles give short ids. */
const MAX_ENTRY_ID_WORDS = 4;

/**
 * A readable entry id for a new paper: the first words of its main title in
 * lowercase, joined by dashes, plus the year, e.g. "inbetween-2022".
 */
export const suggestEntryId = (work: OpenAlexWork): string => {
  const titleSlug = getMainTitle(work.title)
    .toLowerCase()
    .replace(new RegExp('[^\\p{L}\\p{N}]+', 'gu'), '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .slice(0, MAX_ENTRY_ID_WORDS)
    .join('-');
  return [titleSlug || work.openalexId.toLowerCase(), work.year].filter(Boolean).join('-');
};

/** The "verify the data" step: every field the site takes from OpenAlex, with what's missing called out. */
const describeWorkFields = (work: OpenAlexWork): string[] => {
  const abstractText = work.abstract
    ? work.abstract.length > MAX_ABSTRACT_EXCERPT_LENGTH
      ? `${work.abstract.slice(0, MAX_ABSTRACT_EXCERPT_LENGTH)}…`
      : work.abstract
    : '**missing**: add an "abstract" to its entry if the site should show one';
  return [
    `  - Title: ${work.title}`,
    `  - Authors: ${work.authors.length > 0 ? work.authors.join(', ') : '**missing**'}`,
    `  - Year: ${work.year ?? '**missing**'} · Venue: ${work.venue ?? '**missing**'} · Type: ${work.type ?? 'unknown'}`,
    `  - DOI: ${work.doi ? `[${work.doi}](https://doi.org/${work.doi})` : 'none'}`,
    `  - Abstract: ${abstractText}`,
  ];
};

/**
 * A checklist for a paper that's new on OpenAlex, for the weekly PR (and so its
 * email): 1. verify the data, 2. add an image (optional), 3. a reminder that it
 * stays off the site until it has an entry, with an entry ready to paste.
 * `behanceCovers` is undefined when Behance is off or couldn't be read.
 */
export const describeNewPaperChecklist = (
  work: OpenAlexWork,
  researchFile: ResearchFile,
  behanceCovers: BehanceCoverIndex | undefined
): string[] => {
  const existingEntry = researchFile.entries.find((entry) => findMatchingWork(entry, [work]) !== undefined);
  const draftEntry: ResearchFileEntry = existingEntry ?? { id: suggestEntryId(work), openalexId: work.openalexId };
  const resolvedImage = resolveResearchImage(
    draftEntry,
    draftEntry.title ?? work.title,
    behanceCovers ?? EMPTY_BEHANCE_COVER_INDEX
  );

  const imageStep =
    resolvedImage?.imageSource === 'behance-title'
      ? `- [ ] **2. Image**: the Behance project ${resolvedImage.behanceProjectUrl} has a matching title, so its cover ` +
        'will be used. Check it\'s the right one; otherwise set "image" or "behanceProjectUrl" (or "behanceTitleMatch": false).'
      : resolvedImage
        ? `- [x] **2. Image**: set (${resolvedImage.image}).`
        : '- [ ] **2. Add an image** (optional: without one the paper is shown without an image): put a file in ' +
          '`public/images/research/` and set `"image"` to its path, or set `"behanceProjectUrl"` to a Behance project. ' +
          'Optional: a `"pdf"` the same way.';

  const visibilityStep = existingEntry?.hidden
    ? `- [x] **3. Not shown**: entry "${existingEntry.id}" has "hidden": true.`
    : existingEntry
      ? `- [x] **3. On the site**: entry "${existingEntry.id}" links it${resolvedImage ? ' and has an image' : ', without an image so far'}.`
      : '- [ ] **3. Hidden until it has an entry**: it stays off the site until `content/research.json` ' +
        'has an entry for it. Paste this into "entries" (add an image if you have one), then merge this PR ' +
        '(or add `"hidden": true` to keep it off the site):';

  const entryToPaste: ResearchFileEntry = {
    id: draftEntry.id,
    openalexId: work.openalexId,
    status: 'published',
  };

  return [
    `### ➕ New paper: ${work.title}`,
    `[${work.openalexId} on OpenAlex](https://openalex.org/${work.openalexId}). Not yours? Add an entry with ` +
      '`"hidden": true`, and tell OpenAlex (its "Fix this" link) if it\'s wrongly attributed.',
    '',
    '- [ ] **1. Verify the data** the site will show. Fix it on OpenAlex, or override a field ' +
      '("title", "authors", "year", "venue", "abstract") in the entry:',
    ...describeWorkFields(work),
    imageStep,
    visibilityStep,
    ...(existingEntry ? [] : ['', '```json', JSON.stringify(entryToPaste, null, 2) + ',', '```']),
    '',
  ];
};
