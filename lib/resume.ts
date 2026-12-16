import { promises as fileSystem } from 'fs';
import path from 'path';
import { createLogger } from './logger';
import { sortWorkByRecency } from './resume-order';
import type { ResumeData } from './resume-types';

const logger = createLogger('resume');

/**
 * Location of the resume file, relative to the project root.
 * Written by `npm run linkedin:sync`; may also be edited by hand.
 */
export const RESUME_FILE_PATH = path.join(process.cwd(), 'content', 'resume.json');

/**
 * Loads the resume shown on the site.
 *
 * Server-side only (uses the file system). Returns `null` when the file
 * doesn't exist yet or can't be parsed, so the site still renders without it.
 * Work entries come back in resume order (lib/resume-order.ts), whatever
 * their order in the file, so a hand edit can't break the order on the page.
 */
export const getResume = async (): Promise<ResumeData | null> => {
  try {
    const fileContents = await fileSystem.readFile(RESUME_FILE_PATH, 'utf8');
    const resume = JSON.parse(fileContents) as ResumeData;
    return resume.work ? { ...resume, work: sortWorkByRecency(resume.work) } : resume;
  } catch (error) {
    const isMissingFile = (error as NodeJS.ErrnoException).code === 'ENOENT';
    if (!isMissingFile) {
      logger.error(error, 'Failed to read content/resume.json');
    }
    return null;
  }
};
