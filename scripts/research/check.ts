/**
 * Research check: what changed on OpenAlex, and what content/research.json is missing.
 *
 * Compares the works OpenAlex lists now with the last acknowledged snapshot
 * (content/research-openalex.json, committed), and checks content/research.json
 * (papers not added yet, missing images or PDFs, IDs OpenAlex no longer knows).
 * With --scholar it also compares the Google Scholar profile.
 *
 * Usage:
 *   npm run research:check                      # report only
 *   npm run research:check -- --update-snapshot # also record the current OpenAlex state
 *   npm run research:check -- --scholar         # also cross-check Google Scholar
 *
 * Options:
 *   --update-snapshot     Write the current OpenAlex works to the snapshot file.
 *   --scholar             Compare with Google Scholar (needs GOOGLE_SCHOLAR_USER_ID).
 *   --report-file <file>  Also write the report as Markdown (used by the GitHub Action).
 *
 * Needs OPENALEX_AUTHOR_ID (from .env.local, or the Action's repository variable).
 * With BEHANCE_USERNAME set it also checks that `behanceProjectUrl` entries have a public cover.
 * When run in GitHub Actions it sets the step outputs `openalex_changed` and
 * `needs_attention` (true/false). Exits 1 only when OpenAlex can't be reached.
 */
import { appendFileSync, existsSync, promises as fileSystem } from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import {
  addCoversByProjectId,
  buildBehanceCoverIndex,
  findLinkedProjectsOutsideFeed,
  getBehanceCoversOutsideFeed,
  type BehanceCoverIndex,
} from '../../lib/behance-covers';
import { getOpenAlexWorks } from '../../lib/openalex';
import { getBahanceWorks } from '../../lib/rss-service';
import { readResearchFile } from '../../lib/research';
import type { OpenAlexWork, ResearchFile } from '../../lib/research-types';
import { fetchScholarTitles } from './google-scholar';
import {
  describeBehanceTitleMatches,
  describeEntriesWithoutImage,
  describeNewPaperChecklist,
  findOpenAlexChanges,
  findResearchFileProblems,
  findTitlesMissingElsewhere,
  hasOpenAlexChanges,
  OpenAlexChanges,
  OpenAlexSnapshot,
  sortWorksForSnapshot,
} from './research-changes';

const SNAPSHOT_FILE_PATH = path.join('content', 'research-openalex.json');
const PUBLIC_DIRECTORY = 'public';

const SNAPSHOT_COMMENT =
  'Last acknowledged OpenAlex state, written by `npm run research:check -- --update-snapshot` ' +
  '(the weekly "Research check" workflow). Not read by the site; edit content/research.json instead.';

/** Reads the snapshot, or null before the first run. */
const readSnapshot = async (): Promise<OpenAlexSnapshot | null> => {
  try {
    return JSON.parse(await fileSystem.readFile(SNAPSHOT_FILE_PATH, 'utf8')) as OpenAlexSnapshot;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

/** Writes the snapshot with stable ordering, so its git diff shows only real changes. */
const writeSnapshot = async (authorId: string, works: OpenAlexWork[]): Promise<void> => {
  const snapshot: OpenAlexSnapshot = { $comment: SNAPSHOT_COMMENT, authorId, works: sortWorksForSnapshot(works) };
  await fileSystem.writeFile(SNAPSHOT_FILE_PATH, JSON.stringify(snapshot, null, 2) + '\n');
};

/**
 * Markdown lines describing the OpenAlex changes: removed and changed works as
 * a list, then a checklist per new paper (verify, add an image, it's hidden until it has an entry).
 */
const describeChanges = (
  changes: OpenAlexChanges,
  researchFile: ResearchFile,
  behanceCovers: BehanceCoverIndex | undefined
): string[] => [
  ...changes.removedWorks.map(
    (work) => `- ➖ No longer listed: **${work.title}** (${work.openalexId}). If it's on the site, check its entry.`
  ),
  ...changes.changedWorks.flatMap(({ work, fieldChanges }) => [
    `- ✏️ Changed: **${work.title}** (${work.openalexId})`,
    ...fieldChanges.map((fieldChange) => `  - ${fieldChange.field}: ${fieldChange.before} → ${fieldChange.after}`),
  ]),
  ...changes.addedWorks.flatMap((work) => ['', ...describeNewPaperChecklist(work, researchFile, behanceCovers)]),
];

/**
 * Covers from the Behance feed plus those of linked projects older than the
 * feed (as the site loads them), or undefined when BEHANCE_USERNAME is unset or
 * Behance can't be read (then Behance images aren't checked).
 */
const readBehanceCovers = async (researchFile: ResearchFile): Promise<BehanceCoverIndex | undefined> => {
  if (!process.env.BEHANCE_USERNAME) return undefined;
  try {
    const feedCoverIndex = buildBehanceCoverIndex(await getBahanceWorks());
    const olderCovers = await getBehanceCoversOutsideFeed(findLinkedProjectsOutsideFeed(researchFile, feedCoverIndex));
    return addCoversByProjectId(feedCoverIndex, olderCovers);
  } catch (error) {
    console.warn(`Couldn't read the Behance feed, so Behance images aren't checked: ${(error as Error).message}`);
    return undefined;
  }
};

/** Sets a GitHub Actions step output, when running there. */
const setStepOutput = (outputName: string, value: string): void => {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${outputName}=${value}\n`);
};

const main = async (): Promise<void> => {
  const { values: options } = parseArgs({
    options: {
      'update-snapshot': { type: 'boolean', default: false },
      scholar: { type: 'boolean', default: false },
      'report-file': { type: 'string' },
    },
  });

  const authorId = process.env.OPENALEX_AUTHOR_ID ?? '';
  if (!authorId) console.warn('OPENALEX_AUTHOR_ID is not set: only content/research.json is checked.');

  const [currentWorks, snapshot, researchFile] = await Promise.all([
    getOpenAlexWorks(),
    readSnapshot(),
    readResearchFile(),
  ]);
  const behanceCovers = await readBehanceCovers(researchFile);

  const reportLines: string[] = [];
  let needsAttention = false;

  // 1. OpenAlex since the last snapshot.
  const changes = findOpenAlexChanges(snapshot?.works ?? [], currentWorks);
  const openAlexChanged = authorId !== '' && hasOpenAlexChanges(changes);
  reportLines.push('## OpenAlex changes');
  if (!authorId) reportLines.push('OpenAlex is switched off (no OPENALEX_AUTHOR_ID).');
  else if (!snapshot) reportLines.push(`First run: ${currentWorks.length} works recorded.`);
  if (openAlexChanged) {
    reportLines.push(...describeChanges(changes, researchFile, behanceCovers));
    needsAttention = true;
  } else if (authorId) {
    reportLines.push(`No changes (${currentWorks.length} works).`);
  }

  // 2. The research file.
  const publicFileExists = (publicPath: string): boolean => existsSync(path.join(PUBLIC_DIRECTORY, publicPath));
  const fileProblems = findResearchFileProblems(researchFile, {
    currentWorks,
    openAlexEnabled: authorId !== '',
    behanceCovers,
    publicFileExists,
  });
  reportLines.push('', '## content/research.json');
  reportLines.push(...(fileProblems.length > 0 ? fileProblems.map((problem) => `- ${problem}`) : ['All good.']));
  const withoutImageNotes = describeEntriesWithoutImage(researchFile, currentWorks, behanceCovers);
  if (withoutImageNotes.length > 0) {
    reportLines.push('', 'Shown without an image:');
    reportLines.push(...withoutImageNotes.map((note) => `- ${note}`));
  }
  if (behanceCovers) {
    const titleMatchNotes = describeBehanceTitleMatches(researchFile, currentWorks, behanceCovers);
    if (titleMatchNotes.length > 0) {
      reportLines.push('', 'Images matched by title (check they are the right projects):');
      reportLines.push(...titleMatchNotes.map((note) => `- ${note}`));
    }
  }

  // 3. Google Scholar, on request.
  if (options.scholar) {
    reportLines.push('', '## Google Scholar');
    const scholarUserId = process.env.GOOGLE_SCHOLAR_USER_ID;
    if (!scholarUserId) {
      reportLines.push('Skipped: GOOGLE_SCHOLAR_USER_ID is not set.');
    } else {
      const scholarResult = await fetchScholarTitles(scholarUserId);
      if (!scholarResult.reachable) {
        reportLines.push(
          `- Couldn't read Google Scholar (${scholarResult.reason}). Scholar often blocks servers: ` +
            'run `npm run research:check -- --scholar` on your own computer.'
        );
        needsAttention = true;
      } else {
        const missingTitles = findTitlesMissingElsewhere(scholarResult.titles, currentWorks, researchFile);
        if (missingTitles.length > 0) needsAttention = true;
        reportLines.push(
          ...(missingTitles.length > 0
            ? missingTitles.map(
                (title) =>
                  `- On Scholar but not on OpenAlex or in content/research.json: **${title}**. ` +
                  'Add it as a manual entry (title, year, image) if it belongs on the site.'
              )
            : [`All ${scholarResult.titles.length} Scholar papers are known.`])
        );
      }
    }
  }

  if (options['update-snapshot'] && authorId && (openAlexChanged || !snapshot)) {
    await writeSnapshot(authorId, currentWorks);
    reportLines.push('', `Snapshot updated: ${SNAPSHOT_FILE_PATH}.`);
  }

  const report = reportLines.join('\n');
  console.log(report);
  if (options['report-file']) await fileSystem.writeFile(options['report-file'], report + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  setStepOutput('openalex_changed', String(openAlexChanged || (authorId !== '' && !snapshot)));
  setStepOutput('needs_attention', String(needsAttention || fileProblems.length > 0));
};

main().catch((error: Error) => {
  console.error(`Research check failed: ${error.message}`);
  process.exitCode = 1;
});
