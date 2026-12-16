/**
 * LinkedIn → content/resume.json sync.
 *
 * `content/resume.json` is the source of truth. Each run imports LinkedIn data,
 * lists how it differs from the current file, and lets you accept or skip each
 * difference. Nothing is overwritten without your say.
 *
 * Usage:
 *   npm run linkedin:sync -- --from-pdf ~/Downloads/Profile.pdf      # profile "Save to PDF" (recommended)
 *   npm run linkedin:sync -- --from-export ~/Downloads/linkedin-export # "Download your data" archive
 *   npm run linkedin:sync                                            # DMA API (blocked for now)
 *
 * Options:
 *   --report       Only list the differences; change nothing.
 *   --accept-all   Accept every difference without asking.
 *   --out <file>   Resume file (default: content/resume.json).
 *   --save-raw     Also write the raw import to .linkedin-cache/ (git-ignored;
 *                  contains personal data — keep it local).
 *
 * Without a terminal to ask in (e.g. in CI) it behaves like --report.
 * Whenever it writes the file, Experience (`work`) is sorted: current roles first,
 * then by end date, newest first (lib/resume-order.ts). A run with no differences
 * still fixes the order if a hand edit broke it.
 * After accepting, review `git diff`, then commit; Vercel redeploys.
 */
import { promises as fileSystem } from 'fs';
import path from 'path';
import { createInterface } from 'readline/promises';
import { parseArgs } from 'util';
import { sortWorkByRecency } from '../../lib/resume-order';
import type { ResumeData, ResumeMeta } from '../../lib/resume-types';
import { authorizeWithLinkedIn, fetchLinkedInSnapshot } from './linkedin-api-client';
import { LinkedInRecordsByDomain, RESUME_DOMAINS } from './linkedin-domains';
import { readLinkedInExport } from './linkedin-export-reader';
import { ImportedResume, readLinkedInPdf } from './linkedin-pdf-reader';
import { COMPLETE_SECTIONS_BY_SOURCE, findResumeChanges, ResumeChange } from './resume-changes';
import { toJsonResume } from './to-json-resume';

const DEFAULT_OUTPUT_PATH = path.join('content', 'resume.json');
const RAW_CACHE_DIRECTORY = '.linkedin-cache';
const DEFAULT_SCOPE = 'r_dma_portability_self_serve';
const DEFAULT_CALLBACK_PORT = 8787;

type ImportSource = keyof typeof COMPLETE_SECTIONS_BY_SOURCE;

/** Reads a required environment variable or fails with a helpful message. */
const requireEnvironmentVariable = (variableName: string): string => {
  const value = process.env[variableName];
  if (!value) throw new Error(`${variableName} is not set. Add it to .env.local (see SETUP.md).`);
  return value;
};

/** Fetches resume records through the DMA API (browser consent required). */
const fetchRecordsFromApi = async (): Promise<LinkedInRecordsByDomain> => {
  const accessToken = await authorizeWithLinkedIn({
    clientId: requireEnvironmentVariable('LINKEDIN_CLIENT_ID'),
    clientSecret: requireEnvironmentVariable('LINKEDIN_CLIENT_SECRET'),
    scope: process.env.LINKEDIN_SCOPE || DEFAULT_SCOPE,
    callbackPort: Number(process.env.LINKEDIN_CALLBACK_PORT) || DEFAULT_CALLBACK_PORT,
  });
  console.log('Fetching resume sections from LinkedIn:');
  return fetchLinkedInSnapshot(accessToken, RESUME_DOMAINS);
};

/** Imports LinkedIn data from the chosen source, as resume sections. */
const importResume = async (source: ImportSource, sourcePath: string | undefined): Promise<ImportedResume> => {
  if (source === 'linkedin-pdf') {
    console.log(`Reading LinkedIn profile PDF ${sourcePath}`);
    const { resume, warnings } = await readLinkedInPdf(sourcePath as string);
    warnings.forEach((warning) => console.warn(`  ! ${warning}`));
    return resume;
  }

  const records =
    source === 'linkedin-export' ? await readLinkedInExport(sourcePath as string) : await fetchRecordsFromApi();
  const { meta: _meta, ...resumeSections } = toJsonResume(records, { source, lastModified: '' });
  return resumeSections;
};

/** Reads the current resume file, or null if it doesn't exist yet. */
const readCurrentResume = async (resumePath: string): Promise<ResumeData | null> => {
  try {
    return JSON.parse(await fileSystem.readFile(resumePath, 'utf8')) as ResumeData;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error(`Can't read ${resumePath}: ${(error as Error).message}`);
  }
};

/** Returns the resume with its work entries in resume order (current first, then newest end date). */
const withSortedWork = (resume: ResumeData): ResumeData =>
  resume.work ? { ...resume, work: sortWorkByRecency(resume.work) } : resume;

/** Whether the resume's work entries are already in resume order. */
const isWorkSorted = (resume: ResumeData): boolean =>
  JSON.stringify(resume.work) === JSON.stringify(withSortedWork(resume).work);

/** Writes the resume file, with work entries sorted (so LinkedIn's insert position never matters). */
const writeResume = async (resumePath: string, resume: ResumeData): Promise<void> => {
  await fileSystem.mkdir(path.dirname(resumePath), { recursive: true });
  await fileSystem.writeFile(resumePath, `${JSON.stringify(withSortedWork(resume), null, 2)}\n`);
};

/**
 * Asks about each change in the terminal.
 * Answers: y = accept, n = skip, a = accept this and all remaining, q = stop asking.
 */
const askWhichChangesToAccept = async (changes: ResumeChange[]): Promise<ResumeChange[]> => {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const acceptedChanges: ResumeChange[] = [];
  try {
    for (const [changeIndex, change] of changes.entries()) {
      const answer = (
        await terminal.question(`\n(${changeIndex + 1}/${changes.length}) ${change.description}\n  Accept? [y]es / [n]o / [a]ll remaining / [q]uit: `)
      ).trim().toLowerCase();

      if (answer === 'a') return [...acceptedChanges, ...changes.slice(changeIndex)];
      if (answer === 'q') break;
      if (answer === 'y') acceptedChanges.push(change);
    }
    return acceptedChanges;
  } finally {
    terminal.close();
  }
};

const main = async (): Promise<void> => {
  const { values: options } = parseArgs({
    options: {
      'from-pdf': { type: 'string' },
      'from-export': { type: 'string' },
      out: { type: 'string', default: DEFAULT_OUTPUT_PATH },
      report: { type: 'boolean', default: false },
      'accept-all': { type: 'boolean', default: false },
      'save-raw': { type: 'boolean', default: false },
    },
  });
  const resumePath = options.out ?? DEFAULT_OUTPUT_PATH;
  const source: ImportSource = options['from-pdf'] ? 'linkedin-pdf' : options['from-export'] ? 'linkedin-export' : 'linkedin-api';

  const importedResume = await importResume(source, options['from-pdf'] ?? options['from-export']);

  if (options['save-raw']) {
    await fileSystem.mkdir(RAW_CACHE_DIRECTORY, { recursive: true });
    const rawFilePath = path.join(RAW_CACHE_DIRECTORY, 'raw-import.json');
    await fileSystem.writeFile(rawFilePath, JSON.stringify(importedResume, null, 2));
    console.log(`Raw import saved to ${rawFilePath} (personal data, git-ignored)`);
  }

  const newMeta = (): ResumeMeta => ({ source, lastModified: new Date().toISOString() });
  const currentResume = await readCurrentResume(resumePath);

  if (!currentResume) {
    if (options.report) {
      console.log(`${resumePath} doesn't exist yet; run without --report to create it.`);
      return;
    }
    await writeResume(resumePath, { ...importedResume, meta: newMeta() });
    console.log(`Created ${resumePath}. Review it, then commit to publish.`);
    return;
  }

  const changes = findResumeChanges(currentResume, importedResume, COMPLETE_SECTIONS_BY_SOURCE[source]);
  if (changes.length === 0) {
    console.log(`No differences: ${resumePath} already matches LinkedIn.`);
    if (!options.report && !isWorkSorted(currentResume)) {
      // Only the order changes, so the import stamp (meta) stays as it was.
      await writeResume(resumePath, currentResume);
      console.log('Re-sorted Experience: current roles first, then by end date, newest first.');
    }
    return;
  }

  console.log(`\n${changes.length} difference(s) between LinkedIn and ${resumePath}:`);
  changes.forEach((change, changeIndex) => console.log(`  ${changeIndex + 1}. ${change.description}`));

  const canAsk = process.stdin.isTTY && process.stdout.isTTY;
  if (options.report || (!canAsk && !options['accept-all'])) {
    console.log('\nReport only — nothing changed.');
    return;
  }

  const acceptedChanges = options['accept-all'] ? changes : await askWhichChangesToAccept(changes);
  if (acceptedChanges.length === 0) {
    console.log('\nNo changes accepted — nothing written.');
    return;
  }

  const updatedResume: ResumeData = structuredClone(currentResume);
  acceptedChanges.forEach((change) => change.apply(updatedResume));
  updatedResume.meta = newMeta();
  await writeResume(resumePath, updatedResume);
  console.log(`\nApplied ${acceptedChanges.length} of ${changes.length} change(s) to ${resumePath}.`);
  console.log('Review with `git diff`, then commit to publish.');
};

main().catch((error: Error) => {
  // Ctrl+C / Ctrl+D at a prompt: cancel cleanly. Nothing has been written yet.
  if (error.name === 'AbortError') {
    console.log('\nCancelled — nothing written.');
    return;
  }
  console.error(`LinkedIn sync failed: ${error.message}`);
  process.exitCode = 1;
});
