/**
 * The LinkedIn data domains we read, and nothing more.
 *
 * LinkedIn's data (via the Member Data Portability API or the "Download your
 * data" archive) covers the whole account: messages, connections, ads data…
 * We deliberately request only the resume-related domains below.
 */

/** A single row of LinkedIn data: column/field name → value. */
export type LinkedInRecord = Record<string, string>;

/** Rows grouped by domain, e.g. `{ POSITIONS: [...], SKILLS: [...] }`. */
export type LinkedInRecordsByDomain = Partial<Record<ResumeDomain, LinkedInRecord[]>>;

/**
 * Resume domains, mapped to the matching CSV file name in the
 * "Download your data" archive.
 */
export const RESUME_DOMAIN_EXPORT_FILES = {
  PROFILE: 'Profile.csv',
  POSITIONS: 'Positions.csv',
  EDUCATION: 'Education.csv',
  SKILLS: 'Skills.csv',
  LANGUAGES: 'Languages.csv',
  PROJECTS: 'Projects.csv',
  CERTIFICATIONS: 'Certifications.csv',
  HONORS: 'Honors.csv',
  VOLUNTEERING_EXPERIENCES: 'Volunteering.csv',
} as const;

export type ResumeDomain = keyof typeof RESUME_DOMAIN_EXPORT_FILES;

export const RESUME_DOMAINS = Object.keys(RESUME_DOMAIN_EXPORT_FILES) as ResumeDomain[];
