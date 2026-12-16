/**
 * Resume ordering — the one place that decides the order of Experience (`work`) entries.
 *
 * Used both when `content/resume.json` is written (`npm run linkedin:sync`) and when it
 * is read for the site (`getResume`), so a hand edit can't break the order on the page.
 *
 * Rule: current roles first (no `endDate`), then by `endDate`, newest first.
 * Ties are broken by `startDate`, newest first; entries still equal keep their file order.
 * Dates are partial ISO strings ("2020" or "2020-01") and are compared as strings,
 * so a missing `startDate` sorts after any date.
 */
import type { ResumeWorkEntry } from './resume-types';

/** Compares two optional dates, newest first; a missing date sorts last. */
const compareDatesNewestFirst = (firstDate: string | undefined, secondDate: string | undefined): number => {
  const firstValue = firstDate ?? '';
  const secondValue = secondDate ?? '';
  if (firstValue === secondValue) return 0;
  return firstValue > secondValue ? -1 : 1;
};

/** Comparator for {@link sortWorkByRecency}; 0 when the two entries are equal for ordering. */
export const compareWorkByRecency = (firstEntry: ResumeWorkEntry, secondEntry: ResumeWorkEntry): number => {
  const firstIsCurrent = !firstEntry.endDate;
  const secondIsCurrent = !secondEntry.endDate;
  if (firstIsCurrent !== secondIsCurrent) return firstIsCurrent ? -1 : 1;

  return (
    compareDatesNewestFirst(firstEntry.endDate, secondEntry.endDate) ||
    compareDatesNewestFirst(firstEntry.startDate, secondEntry.startDate)
  );
};

/**
 * Returns the work entries in resume order (see the file header); the input is not changed.
 * Array sort is stable, so entries that compare equal keep their original order.
 */
export const sortWorkByRecency = <Entry extends ResumeWorkEntry>(workEntries: readonly Entry[]): Entry[] =>
  [...workEntries].sort(compareWorkByRecency);
