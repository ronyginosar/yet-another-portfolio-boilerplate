import { promises as fileSystem } from 'fs';
import path from 'path';
import { parseCsvRecords } from './csv-parser';
import { LinkedInRecordsByDomain, RESUME_DOMAINS, RESUME_DOMAIN_EXPORT_FILES } from './linkedin-domains';

/**
 * Reads resume data from an unzipped LinkedIn "Download your data" archive.
 *
 * Only the resume CSV files are opened; everything else in the archive
 * (messages, connections, …) is never read. Missing files are skipped,
 * since LinkedIn omits files for empty sections.
 *
 * @param exportDirectory - Folder the archive was unzipped into.
 */
export const readLinkedInExport = async (exportDirectory: string): Promise<LinkedInRecordsByDomain> => {
  const recordsByDomain: LinkedInRecordsByDomain = {};

  for (const domain of RESUME_DOMAINS) {
    const csvFilePath = path.join(exportDirectory, RESUME_DOMAIN_EXPORT_FILES[domain]);
    try {
      const csvText = await fileSystem.readFile(csvFilePath, 'utf8');
      recordsByDomain[domain] = parseCsvRecords(csvText);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      console.warn(`  · ${RESUME_DOMAIN_EXPORT_FILES[domain]} not found, skipping ${domain}`);
    }
  }

  return recordsByDomain;
};
