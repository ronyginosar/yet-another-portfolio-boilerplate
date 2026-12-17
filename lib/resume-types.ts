/**
 * Resume data types — a subset of the open JSON Resume schema
 * (https://jsonresume.org/schema).
 *
 * Shared by the LinkedIn sync script (which writes `content/resume.json`)
 * and the site's data layer (which reads it). Only fields that are safe to
 * show publicly are modelled: no email, phone or street address.
 *
 * Dates are partial ISO strings: "2020" or "2020-01".
 */

export interface ResumeLocation {
  city?: string;
  region?: string;
}

export interface ResumeProfileLink {
  network: string;
  url: string;
}

export interface ResumeBasics {
  name?: string;
  /** Professional headline, e.g. "Product Designer". */
  label?: string;
  summary?: string;
  location?: ResumeLocation;
  /** Personal websites listed on the profile. */
  websites?: string[];
  profiles?: ResumeProfileLink[];
}

export interface ResumeWorkEntry {
  /** Company name. */
  name?: string;
  position?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  summary?: string;
}

export interface ResumeEducationEntry {
  institution?: string;
  /** Degree, e.g. "Bachelor of Design (B.Des)". */
  studyType?: string;
  /** Field of study, e.g. "Visual Communication Design". */
  area?: string;
  startDate?: string;
  endDate?: string;
  summary?: string;
}

export interface ResumeSkill {
  name: string;
}

export interface ResumeLanguage {
  language: string;
  fluency?: string;
}

export interface ResumeProject {
  name?: string;
  description?: string;
  url?: string;
  startDate?: string;
  endDate?: string;
}

export interface ResumeCertificate {
  name?: string;
  issuer?: string;
  date?: string;
  url?: string;
}

export interface ResumeAward {
  title?: string;
  date?: string;
  /** Who gave the award (LinkedIn's "Issued by"). */
  awarder?: string;
  summary?: string;
}

export interface ResumeVolunteerEntry {
  organization?: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  summary?: string;
}

export interface ResumePublication {
  name?: string;
  publisher?: string;
  releaseDate?: string;
  url?: string;
  /** Free text, e.g. the author list. */
  summary?: string;
}

/** Where the resume data last came from and when it last changed. */
export interface ResumeMeta {
  source: 'linkedin-api' | 'linkedin-export' | 'linkedin-pdf' | 'manual';
  /** ISO timestamp of the last sync that changed the content. */
  lastModified: string;
}

export interface ResumeData {
  basics: ResumeBasics;
  work: ResumeWorkEntry[];
  education: ResumeEducationEntry[];
  skills: ResumeSkill[];
  languages: ResumeLanguage[];
  projects: ResumeProject[];
  certificates: ResumeCertificate[];
  awards: ResumeAward[];
  volunteer: ResumeVolunteerEntry[];
  /** Optional: not every source provides publications. */
  publications?: ResumePublication[];
  meta: ResumeMeta;
}
