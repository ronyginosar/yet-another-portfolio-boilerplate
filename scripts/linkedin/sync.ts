/**
 * LinkedIn → content/resume.json sync.
 *
 * Usage:
 *   npm run linkedin:sync                                   # via the API (EEA/CH members)
 *   npm run linkedin:sync -- --from-export ~/Downloads/x    # via the "Download your data" archive
 *
 * Options:
 *   --from-export <dir>  Read the unzipped export archive instead of calling the API.
 *   --out <file>         Output path (default: content/resume.json).
 *   --save-raw           Also write raw LinkedIn records to .linkedin-cache/ (git-ignored)
 *                        to inspect field names. Contains personal data — keep it local.
 *
 * API mode needs LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in .env.local.
 * Runs on your machine only. Review the git diff, then commit; Vercel redeploys.
 */
import { promises as fileSystem } from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import type { ResumeData, ResumeMeta } from '../../lib/resume-types';
import { authorizeWithLinkedIn, fetchLinkedInSnapshot } from './linkedin-api-client';
import { LinkedInRecordsByDomain, RESUME_DOMAINS } from './linkedin-domains';
import { readLinkedInExport } from './linkedin-export-reader';
import { toJsonResume } from './to-json-resume';

const DEFAULT_OUTPUT_PATH = path.join('content', 'resume.json');
const RAW_CACHE_DIRECTORY = '.linkedin-cache';
const DEFAULT_SCOPE = 'r_dma_portability_self_serve';
const DEFAULT_CALLBACK_PORT = 8787;

/** Reads a required environment variable or exits with a helpful message. */
const requireEnvironmentVariable = (variableName: string): string => {
  const value = process.env[variableName];
  if (!value) {
    throw new Error(`${variableName} is not set. Add it to .env.local (see SETUP.md).`);
  }
  return value;
};

/** Loads resume records from the API (with browser consent) or from an export folder. */
const loadLinkedInRecords = async (exportDirectory: string | undefined): Promise<LinkedInRecordsByDomain> => {
  if (exportDirectory) {
    console.log(`Reading LinkedIn export from ${exportDirectory}`);
    return readLinkedInExport(exportDirectory);
  }

  const accessToken = await authorizeWithLinkedIn({
    clientId: requireEnvironmentVariable('LINKEDIN_CLIENT_ID'),
    clientSecret: requireEnvironmentVariable('LINKEDIN_CLIENT_SECRET'),
    scope: process.env.LINKEDIN_SCOPE || DEFAULT_SCOPE,
    callbackPort: Number(process.env.LINKEDIN_CALLBACK_PORT) || DEFAULT_CALLBACK_PORT,
  });
  console.log('Fetching resume sections from LinkedIn:');
  return fetchLinkedInSnapshot(accessToken, RESUME_DOMAINS);
};

/** Reads the existing resume file, if any, so unchanged content keeps its timestamp. */
const readExistingResume = async (outputPath: string): Promise<ResumeData | null> => {
  try {
    return JSON.parse(await fileSystem.readFile(outputPath, 'utf8')) as ResumeData;
  } catch {
    return null;
  }
};

/** True when both resumes have the same content, ignoring the `meta` block. */
const hasSameContent = (firstResume: ResumeData, secondResume: ResumeData | null): boolean => {
  if (!secondResume) return false;
  const { meta: _firstMeta, ...firstContent } = firstResume;
  const { meta: _secondMeta, ...secondContent } = secondResume;
  return JSON.stringify(firstContent) === JSON.stringify(secondContent);
};

const main = async (): Promise<void> => {
  const { values: options } = parseArgs({
    options: {
      'from-export': { type: 'string' },
      out: { type: 'string', default: DEFAULT_OUTPUT_PATH },
      'save-raw': { type: 'boolean', default: false },
    },
  });
  const exportDirectory = options['from-export'];
  const outputPath = options.out ?? DEFAULT_OUTPUT_PATH;

  const recordsByDomain = await loadLinkedInRecords(exportDirectory);

  if (options['save-raw']) {
    await fileSystem.mkdir(RAW_CACHE_DIRECTORY, { recursive: true });
    const rawFilePath = path.join(RAW_CACHE_DIRECTORY, 'raw-records.json');
    await fileSystem.writeFile(rawFilePath, JSON.stringify(recordsByDomain, null, 2));
    console.log(`Raw records saved to ${rawFilePath} (personal data, git-ignored)`);
  }

  const meta: ResumeMeta = {
    source: exportDirectory ? 'linkedin-export' : 'linkedin-api',
    lastModified: new Date().toISOString(),
  };
  const newResume = toJsonResume(recordsByDomain, meta);
  const existingResume = await readExistingResume(outputPath);

  if (hasSameContent(newResume, existingResume)) {
    console.log(`No changes: ${outputPath} is already up to date.`);
    return;
  }

  await fileSystem.mkdir(path.dirname(outputPath), { recursive: true });
  await fileSystem.writeFile(outputPath, `${JSON.stringify(newResume, null, 2)}\n`);
  console.log(`Wrote ${outputPath}. Review with \`git diff\`, then commit to publish.`);
};

main().catch((error: Error) => {
  console.error(`LinkedIn sync failed: ${error.message}`);
  process.exitCode = 1;
});
