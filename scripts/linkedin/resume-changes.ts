/**
 * Compares freshly imported LinkedIn data with the current `content/resume.json`
 * and describes each difference as a change you can accept or skip.
 *
 * `content/resume.json` is the source of truth: nothing is changed without a
 * change being accepted, hand-added fields (e.g. a project URL) are never
 * cleared, and sections a source only partly covers never lose entries.
 */
import type { ResumeData } from '../../lib/resume-types';
import type { ImportedResume } from './linkedin-pdf-reader';

/** Resume sections that hold a list of entries. */
export type ResumeListSection = Exclude<keyof ImportedResume, 'basics'>;

export interface ResumeChange {
  /** Human-readable summary, shown when asking to accept or skip. */
  description: string;
  /** Applies the change to the given resume (mutates it). */
  apply: (resume: ResumeData) => void;
}

/**
 * Sections where the import is complete, so an entry missing from it can be
 * proposed for removal. In all other sections entries are only ever added.
 */
export const COMPLETE_SECTIONS_BY_SOURCE: Record<'linkedin-pdf' | 'linkedin-export' | 'linkedin-api', ResumeListSection[]> = {
  // The PDF lists only "Top Skills" and names-only sidebar lists.
  'linkedin-pdf': ['work', 'education', 'languages'],
  'linkedin-export': ['work', 'education', 'languages', 'skills', 'projects', 'certificates', 'awards', 'volunteer'],
  'linkedin-api': ['work', 'education', 'languages', 'skills', 'projects', 'certificates', 'awards', 'volunteer'],
};

type AnyEntry = Record<string, unknown>;

interface SectionRules {
  /** Label used in change descriptions. */
  label: string;
  /** Fields that identify an entry, e.g. company + position. */
  keyFields: string[];
  /** Fields compared once two entries are matched. */
  comparedFields: string[];
}

const SECTION_RULES: Record<ResumeListSection, SectionRules> = {
  work: { label: 'Work', keyFields: ['name', 'position'], comparedFields: ['location', 'startDate', 'endDate', 'summary'] },
  education: { label: 'Education', keyFields: ['institution', 'studyType'], comparedFields: ['area', 'startDate', 'endDate', 'summary'] },
  skills: { label: 'Skill', keyFields: ['name'], comparedFields: [] },
  languages: { label: 'Language', keyFields: ['language'], comparedFields: ['fluency'] },
  projects: { label: 'Project', keyFields: ['name'], comparedFields: ['description', 'url', 'startDate', 'endDate'] },
  certificates: { label: 'Certificate', keyFields: ['name'], comparedFields: ['issuer', 'date', 'url'] },
  awards: { label: 'Award', keyFields: ['title'], comparedFields: ['awarder', 'date', 'summary'] },
  volunteer: { label: 'Volunteering', keyFields: ['organization', 'position'], comparedFields: ['startDate', 'endDate', 'summary'] },
  publications: { label: 'Publication', keyFields: ['name'], comparedFields: ['publisher', 'releaseDate', 'summary'] },
};

const BASICS_COMPARED_FIELDS = ['name', 'label', 'summary'] as const;

/** Case- and whitespace-insensitive key, so "ACME  Ltd" matches "Acme Ltd". */
const entryKey = (entry: AnyEntry, keyFields: string[]): string =>
  keyFields.map((fieldName) => String(entry[fieldName] ?? '').toLowerCase().replace(/\s+/g, ' ').trim()).join('|');

const entryTitle = (entry: AnyEntry, keyFields: string[]): string =>
  keyFields.map((fieldName) => entry[fieldName]).filter(Boolean).join(' — ');

/** Shortens long values (summaries) for display. */
const preview = (value: unknown): string => {
  if (value === undefined) return '(empty)';
  const text = JSON.stringify(value);
  return text.length > 90 ? `${text.slice(0, 87)}…"` : text;
};

const isSameValue = (first: unknown, second: unknown) => JSON.stringify(first) === JSON.stringify(second);

/** Changes to name, headline, summary, location and the LinkedIn profile link. */
const findBasicsChanges = (currentResume: ResumeData, importedResume: ImportedResume): ResumeChange[] => {
  const changes: ResumeChange[] = [];
  const importedBasics = importedResume.basics;

  for (const fieldName of BASICS_COMPARED_FIELDS) {
    const importedValue = importedBasics[fieldName];
    if (importedValue === undefined || isSameValue(importedValue, currentResume.basics[fieldName])) continue;
    changes.push({
      description: `Basics · ${fieldName}: ${preview(currentResume.basics[fieldName])} → ${preview(importedValue)}`,
      apply: (resume) => {
        resume.basics[fieldName] = importedValue;
      },
    });
  }

  if (importedBasics.location && !isSameValue(importedBasics.location, currentResume.basics.location)) {
    changes.push({
      description: `Basics · location: ${preview(currentResume.basics.location)} → ${preview(importedBasics.location)}`,
      apply: (resume) => {
        resume.basics.location = importedBasics.location;
      },
    });
  }

  for (const importedProfile of importedBasics.profiles ?? []) {
    const existingProfile = currentResume.basics.profiles?.find((profile) => profile.network === importedProfile.network);
    if (existingProfile?.url === importedProfile.url) continue;
    changes.push({
      description: `Basics · ${importedProfile.network} profile: ${preview(existingProfile?.url)} → ${preview(importedProfile.url)}`,
      apply: (resume) => {
        const otherProfiles = (resume.basics.profiles ?? []).filter((profile) => profile.network !== importedProfile.network);
        resume.basics.profiles = [...otherProfiles, importedProfile];
      },
    });
  }

  return changes;
};

/** Added, removed and edited entries in one list section. */
const findSectionChanges = (
  sectionName: ResumeListSection,
  currentEntries: AnyEntry[],
  importedEntries: AnyEntry[],
  isCompleteSection: boolean
): ResumeChange[] => {
  const { label, keyFields, comparedFields } = SECTION_RULES[sectionName];
  const changes: ResumeChange[] = [];
  const sectionOf = (resume: ResumeData) => {
    resume[sectionName] ??= [];
    return resume[sectionName] as AnyEntry[];
  };
  const findIndexByKey = (entries: AnyEntry[], key: string) =>
    entries.findIndex((entry) => entryKey(entry, keyFields) === key);

  importedEntries.forEach((importedEntry, importedIndex) => {
    const key = entryKey(importedEntry, keyFields);
    const currentEntry = currentEntries.find((entry) => entryKey(entry, keyFields) === key);

    if (!currentEntry) {
      changes.push({
        description: `${label} · add "${entryTitle(importedEntry, keyFields)}"`,
        apply: (resume) => {
          // Keep LinkedIn's order: insert at the same position it has there.
          // (Work entries are re-sorted by date when the file is written; see sync.ts.)
          const section = sectionOf(resume);
          section.splice(Math.min(importedIndex, section.length), 0, importedEntry);
        },
      });
      return;
    }

    for (const fieldName of comparedFields) {
      const importedValue = importedEntry[fieldName];
      // Never propose clearing a field: an empty import value usually means "not in this source".
      if (importedValue === undefined || isSameValue(importedValue, currentEntry[fieldName])) continue;
      changes.push({
        description: `${label} · "${entryTitle(currentEntry, keyFields)}" ${fieldName}: ${preview(currentEntry[fieldName])} → ${preview(importedValue)}`,
        apply: (resume) => {
          const section = sectionOf(resume);
          const entryIndex = findIndexByKey(section, key);
          if (entryIndex >= 0) section[entryIndex] = { ...section[entryIndex], [fieldName]: importedValue };
        },
      });
    }
  });

  if (isCompleteSection) {
    const importedKeys = new Set(importedEntries.map((entry) => entryKey(entry, keyFields)));
    for (const currentEntry of currentEntries) {
      const key = entryKey(currentEntry, keyFields);
      if (importedKeys.has(key)) continue;
      changes.push({
        description: `${label} · remove "${entryTitle(currentEntry, keyFields)}" (no longer on LinkedIn)`,
        apply: (resume) => {
          const section = sectionOf(resume);
          const entryIndex = findIndexByKey(section, key);
          if (entryIndex >= 0) section.splice(entryIndex, 1);
        },
      });
    }
  }

  return changes;
};

/**
 * Lists every difference between the current resume and an import.
 *
 * @param currentResume - Contents of `content/resume.json`.
 * @param importedResume - Data parsed from LinkedIn (PDF, export or API).
 * @param completeSections - Sections where missing entries may be removed.
 */
export const findResumeChanges = (
  currentResume: ResumeData,
  importedResume: ImportedResume,
  completeSections: ResumeListSection[]
): ResumeChange[] => [
  ...findBasicsChanges(currentResume, importedResume),
  ...(Object.keys(SECTION_RULES) as ResumeListSection[]).flatMap((sectionName) =>
    findSectionChanges(
      sectionName,
      (currentResume[sectionName] ?? []) as AnyEntry[],
      (importedResume[sectionName] ?? []) as AnyEntry[],
      completeSections.includes(sectionName)
    )
  ),
];
