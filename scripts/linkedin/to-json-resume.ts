import type { ResumeData, ResumeMeta } from '../../lib/resume-types';
import type { LinkedInRecord, LinkedInRecordsByDomain } from './linkedin-domains';

/**
 * Converts LinkedIn records into our JSON Resume subset.
 *
 * Field names follow LinkedIn's export columns ("Company Name", "Started On"…),
 * which the API's snapshot data uses too. Each lookup accepts a few name
 * variants so small differences between the two sources don't drop data.
 *
 * Privacy: only whitelisted public fields are copied. Email, phone numbers,
 * addresses and birth dates are never read.
 */

/**
 * Returns the first non-empty value among the candidate field names,
 * trimmed and with line endings normalised to "\n".
 */
const readField = (record: LinkedInRecord, ...candidateFieldNames: string[]): string | undefined => {
  for (const fieldName of candidateFieldNames) {
    const value = record[fieldName]?.replace(/\r\n?/g, '\n').trim();
    if (value) return value;
  }
  return undefined;
};

const MONTH_NUMBERS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/**
 * Normalises LinkedIn dates ("Jan 2020", "2020", "Jan 5, 2020", "2020-01-05")
 * to partial ISO dates ("2020-01" or "2020"). Unknown formats are dropped.
 */
export const normalizeLinkedInDate = (rawDate: string | undefined): string | undefined => {
  if (!rawDate) return undefined;

  const isoMatch = rawDate.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;

  const yearMatch = rawDate.match(/\b(\d{4})\b/);
  if (!yearMatch) return undefined;

  const monthNumber = MONTH_NUMBERS[rawDate.slice(0, 3).toLowerCase()];
  return monthNumber ? `${yearMatch[1]}-${monthNumber}` : yearMatch[1];
};

/** Extracts URLs from LinkedIn's websites field, e.g. "[PERSONAL:https://a.com,OTHER:https://b.com]". */
const extractUrls = (websitesField: string | undefined): string[] =>
  websitesField?.match(/https?:\/\/[^\s,\]]+/g) ?? [];

/** Removes keys whose value is undefined, keeping the JSON file tidy. */
const withoutEmptyFields = <EntryType extends object>(entry: EntryType): EntryType =>
  Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined)) as EntryType;

/**
 * Builds the resume from LinkedIn records.
 *
 * @param recordsByDomain - Records from the API or the export archive.
 * @param meta - Source and timestamp to store alongside the data.
 */
export const toJsonResume = (recordsByDomain: LinkedInRecordsByDomain, meta: ResumeMeta): ResumeData => {
  const profileRecord = recordsByDomain.PROFILE?.[0] ?? {};
  const firstName = readField(profileRecord, 'First Name');
  const lastName = readField(profileRecord, 'Last Name');
  const [city, ...regionParts] = (readField(profileRecord, 'Geo Location', 'Location') ?? '').split(',');

  return {
    basics: withoutEmptyFields({
      name: [firstName, lastName].filter(Boolean).join(' ') || undefined,
      label: readField(profileRecord, 'Headline'),
      summary: readField(profileRecord, 'Summary'),
      location: city.trim()
        ? withoutEmptyFields({ city: city.trim(), region: regionParts.join(',').trim() || undefined })
        : undefined,
      websites: extractUrls(readField(profileRecord, 'Websites')),
    }),

    work: (recordsByDomain.POSITIONS ?? []).map((record) =>
      withoutEmptyFields({
        name: readField(record, 'Company Name', 'Company'),
        position: readField(record, 'Title'),
        location: readField(record, 'Location'),
        startDate: normalizeLinkedInDate(readField(record, 'Started On', 'Start Date')),
        endDate: normalizeLinkedInDate(readField(record, 'Finished On', 'End Date')),
        summary: readField(record, 'Description'),
      })
    ),

    education: (recordsByDomain.EDUCATION ?? []).map((record) =>
      withoutEmptyFields({
        institution: readField(record, 'School Name', 'School'),
        studyType: readField(record, 'Degree Name', 'Degree'),
        startDate: normalizeLinkedInDate(readField(record, 'Start Date', 'Started On')),
        endDate: normalizeLinkedInDate(readField(record, 'End Date', 'Finished On')),
        summary: readField(record, 'Notes', 'Activities'),
      })
    ),

    skills: (recordsByDomain.SKILLS ?? [])
      .map((record) => readField(record, 'Name', 'Skill'))
      .filter((skillName): skillName is string => Boolean(skillName))
      .map((skillName) => ({ name: skillName })),

    languages: (recordsByDomain.LANGUAGES ?? [])
      .map((record) => ({ language: readField(record, 'Name', 'Language'), fluency: readField(record, 'Proficiency') }))
      .filter((entry): entry is { language: string; fluency: string | undefined } => Boolean(entry.language))
      .map(withoutEmptyFields),

    projects: (recordsByDomain.PROJECTS ?? []).map((record) =>
      withoutEmptyFields({
        name: readField(record, 'Title', 'Name'),
        description: readField(record, 'Description'),
        url: readField(record, 'Url', 'URL'),
        startDate: normalizeLinkedInDate(readField(record, 'Started On', 'Start Date')),
        endDate: normalizeLinkedInDate(readField(record, 'Finished On', 'End Date')),
      })
    ),

    certificates: (recordsByDomain.CERTIFICATIONS ?? []).map((record) =>
      withoutEmptyFields({
        name: readField(record, 'Name'),
        issuer: readField(record, 'Authority'),
        date: normalizeLinkedInDate(readField(record, 'Started On', 'Start Date')),
        url: readField(record, 'Url', 'URL'),
      })
    ),

    awards: (recordsByDomain.HONORS ?? []).map((record) =>
      withoutEmptyFields({
        title: readField(record, 'Title'),
        awarder: readField(record, 'Issuer', 'Issued By'),
        date: normalizeLinkedInDate(readField(record, 'Issued On', 'Date')),
        summary: readField(record, 'Description'),
      })
    ),

    volunteer: (recordsByDomain.VOLUNTEERING_EXPERIENCES ?? []).map((record) =>
      withoutEmptyFields({
        organization: readField(record, 'Company Name', 'Organization'),
        position: readField(record, 'Role'),
        startDate: normalizeLinkedInDate(readField(record, 'Started On', 'Start Date')),
        endDate: normalizeLinkedInDate(readField(record, 'Finished On', 'End Date')),
        summary: readField(record, 'Description'),
      })
    ),

    meta,
  };
};
