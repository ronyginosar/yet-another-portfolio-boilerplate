/**
 * Reads the PDF that LinkedIn generates from a profile
 * (profile page → "More"/"Resources" → "Save to PDF").
 *
 * The PDF is a visual layout, not structured data, so this parser relies on
 * LinkedIn's current template:
 *   - a left sidebar (Contact, Top Skills, Languages, …) and a main column;
 *   - font sizes that identify the line type (see FONT_SIZE thresholds);
 *   - a location line placed tighter under the date line than description text.
 * If LinkedIn changes the template, adjust the constants below.
 *
 * Privacy: email addresses and phone numbers in the Contact block are never
 * read into the result.
 */
import type {
  ResumeBasics,
  ResumeData,
  ResumeEducationEntry,
  ResumeWorkEntry,
} from '../../lib/resume-types';
import { normalizeLinkedInDate } from './to-json-resume';

/** Items left of this x position (in PDF points) belong to the sidebar. */
const SIDEBAR_MAX_X = 200;
/** Items within this many points vertically are treated as one line. */
const SAME_LINE_TOLERANCE = 2;
/** A line closer than this under the date line is the job's location. */
const LOCATION_MAX_GAP = 17;
/**
 * In sidebar lists, a line closer than this under the previous one continues
 * the same item (a wrapped title, ~12.5pt apart); separate items are ~18pt apart.
 */
const SIDEBAR_WRAP_MAX_GAP = 15;
/** Font-size thresholds (points) for the main column's line types. */
const FONT_SIZE = {
  name: 20, // "Rony Ginosar" (26pt)
  sectionHeading: 14, // "Summary", "Experience", "Education" (15.75pt)
  organization: 11.75, // company or school (12pt)
  jobTitle: 11.25, // job title (11.5pt); smaller text is body (10.5pt)
};

/** The parts of the resume the profile PDF can provide. */
export type ImportedResume = Omit<ResumeData, 'meta'>;

interface PdfLine {
  pageNumber: number;
  isSidebar: boolean;
  /** Distance from the bottom of the page, in points. */
  y: number;
  fontSize: number;
  text: string;
}

/** Text item as returned by pdf.js `getTextContent()` (only the fields we use). */
interface PdfTextItem {
  str: string;
  transform: number[];
  height: number;
}

const DATE_RANGE_PATTERN = /^(?<start>(?:[A-Za-z]+ )?\d{4}) - (?<end>Present|(?:[A-Za-z]+ )?\d{4})(?: \(.*\))?$/;
const DURATION_ONLY_PATTERN = /^\d+ (?:years?|months?)(?: \d+ months?)?$/;
const PAGE_FOOTER_PATTERN = /^Page \d+ of \d+$/;

/** Extracts the PDF's text as visual lines, in reading order per column. */
const readPdfLines = async (pdfPath: string): Promise<PdfLine[]> => {
  // pdf.js is ESM-only; the legacy build is the one meant for Node.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfDocument = await getDocument({ url: pdfPath, verbosity: 0 }).promise;
  const lines: PdfLine[] = [];

  for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
    const page = await pdfDocument.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const pageLines: (PdfLine & { fragments: { x: number; text: string }[] })[] = [];

    for (const item of textContent.items as PdfTextItem[]) {
      if (!item.str?.trim()) continue;
      const [, , , , itemX, itemY] = item.transform;
      const isSidebar = itemX < SIDEBAR_MAX_X;
      const matchingLine = pageLines.find(
        (line) => line.isSidebar === isSidebar && Math.abs(line.y - itemY) <= SAME_LINE_TOLERANCE
      );
      if (matchingLine) {
        matchingLine.fragments.push({ x: itemX, text: item.str });
        matchingLine.fontSize = Math.max(matchingLine.fontSize, item.height);
      } else {
        pageLines.push({ pageNumber, isSidebar, y: itemY, fontSize: item.height, text: '', fragments: [{ x: itemX, text: item.str }] });
      }
    }

    for (const line of pageLines) {
      line.text = line.fragments
        .sort((first, second) => first.x - second.x)
        .map((fragment) => fragment.text.trim())
        .join(' ');
    }

    // Sidebar first, then main column; each top to bottom.
    pageLines
      .filter((line) => !PAGE_FOOTER_PATTERN.test(line.text))
      .sort((first, second) => Number(second.isSidebar) - Number(first.isSidebar) || second.y - first.y)
      .forEach(({ fragments: _fragments, ...line }) => lines.push(line));
  }

  return lines;
};

/**
 * Joins wrapped lines back into text. A line ending in sentence punctuation
 * (. : ! ?) is kept as a line break; any other break is treated as wrapping.
 */
export const joinWrappedLines = (lineTexts: string[]): string =>
  lineTexts.reduce((joinedText, lineText) => {
    if (!joinedText) return lineText;
    return /[.:!?]$/.test(joinedText) ? `${joinedText}\n${lineText}` : `${joinedText} ${lineText}`;
  }, '');

/**
 * Joins a sidebar list's wrapped lines into one text per item, e.g.
 * "Efi Rywkind 2025 Research Fellows" + "Grant" → one award title.
 */
export const joinSidebarItems = (itemLines: Pick<PdfLine, 'pageNumber' | 'y' | 'text'>[]): string[] => {
  const itemTexts: string[] = [];
  let previousLine: Pick<PdfLine, 'pageNumber' | 'y'> | undefined;
  for (const line of itemLines) {
    const continuesPreviousItem =
      previousLine && previousLine.pageNumber === line.pageNumber && previousLine.y - line.y < SIDEBAR_WRAP_MAX_GAP;
    if (continuesPreviousItem) itemTexts[itemTexts.length - 1] += ` ${line.text}`;
    else itemTexts.push(line.text);
    previousLine = line;
  }
  return itemTexts;
};

/** Groups lines under the heading that precedes them ("Contact", "Experience", …). */
const groupBySection = (lines: PdfLine[], isHeading: (line: PdfLine) => boolean): Map<string, PdfLine[]> => {
  const sections = new Map<string, PdfLine[]>();
  let currentSectionName = 'Header';
  for (const line of lines) {
    if (isHeading(line)) {
      currentSectionName = line.text;
      if (!sections.has(currentSectionName)) sections.set(currentSectionName, []);
      continue;
    }
    if (!sections.has(currentSectionName)) sections.set(currentSectionName, []);
    sections.get(currentSectionName)?.push(line);
  }
  return sections;
};

/**
 * Reads the public links from the Contact block, e.g.
 * "www.linkedin.com/in/name-" + "a123 (LinkedIn)" or "example.com (Portfolio)".
 * Emails and phone numbers are skipped.
 */
const parseContactLinks = (contactLines: PdfLine[]): Pick<ResumeBasics, 'websites' | 'profiles'> => {
  // Re-join links that LinkedIn wrapped at a hyphen.
  const contactEntries: string[] = [];
  for (const { text } of contactLines) {
    const previousEntry = contactEntries[contactEntries.length - 1];
    if (previousEntry?.endsWith('-')) contactEntries[contactEntries.length - 1] = previousEntry + text;
    else contactEntries.push(text);
  }

  const websites: string[] = [];
  const profiles: { network: string; url: string }[] = [];
  for (const entry of contactEntries) {
    const linkMatch = entry.match(/^(?<address>[^\s@()]+\.[^\s@()]+)(?: \((?<label>[^)]+)\))?$/);
    if (!linkMatch?.groups) continue; // emails, phone numbers, anything that isn't a link
    const { address, label } = linkMatch.groups;
    const url = address.startsWith('http') ? address : `https://${address}`;
    if (label === 'LinkedIn') profiles.push({ network: 'LinkedIn', url });
    else websites.push(url);
  }
  return { websites, profiles };
};

/** Parses "Hebrew (Native or Bilingual)" style lines. */
const parseLanguages = (languageLines: PdfLine[]): ImportedResume['languages'] =>
  languageLines.map(({ text }) => {
    const languageMatch = text.match(/^(?<language>.+?)(?: \((?<fluency>[^)]+)\))?$/);
    return languageMatch?.groups?.fluency
      ? { language: languageMatch.groups.language, fluency: languageMatch.groups.fluency }
      : { language: text };
  });

/** Parses the Experience section into work entries. */
const parseExperience = (experienceLines: PdfLine[]): ResumeWorkEntry[] => {
  const workEntries: ResumeWorkEntry[] = [];
  let currentOrganization: string | undefined;
  let currentEntry: (ResumeWorkEntry & { descriptionLines: string[] }) | undefined;
  let dateLine: PdfLine | undefined; // set right after a date line, to detect the location line

  const finishEntry = () => {
    if (!currentEntry) return;
    const { descriptionLines, ...entry } = currentEntry;
    const summary = joinWrappedLines(descriptionLines);
    workEntries.push(summary ? { ...entry, summary } : entry);
    currentEntry = undefined;
  };

  for (const line of experienceLines) {
    if (line.fontSize >= FONT_SIZE.organization) {
      finishEntry();
      currentOrganization = line.text;
      continue;
    }
    if (line.fontSize >= FONT_SIZE.jobTitle) {
      finishEntry();
      currentEntry = { name: currentOrganization, position: line.text, descriptionLines: [] };
      continue;
    }

    const dateMatch = line.text.match(DATE_RANGE_PATTERN);
    if (currentEntry && dateMatch?.groups && !currentEntry.startDate) {
      currentEntry.startDate = normalizeLinkedInDate(dateMatch.groups.start);
      const endDate = normalizeLinkedInDate(dateMatch.groups.end);
      if (endDate) currentEntry.endDate = endDate;
      dateLine = line;
      continue;
    }
    if (!currentEntry && DURATION_ONLY_PATTERN.test(line.text)) continue; // total time at a multi-role employer

    const isDirectlyUnderDate =
      dateLine && dateLine.pageNumber === line.pageNumber && dateLine.y - line.y < LOCATION_MAX_GAP;
    dateLine = undefined;
    if (!currentEntry) continue;
    if (isDirectlyUnderDate) currentEntry.location = line.text;
    else currentEntry.descriptionLines.push(line.text);
  }
  finishEntry();
  return workEntries;
};

/** Parses the Education section: school line, then "Degree, Field · (2014 - 2019)". */
const parseEducation = (educationLines: PdfLine[]): ResumeEducationEntry[] => {
  const educationEntries: ResumeEducationEntry[] = [];
  for (const line of educationLines) {
    if (line.fontSize >= FONT_SIZE.organization) {
      educationEntries.push({ institution: line.text });
      continue;
    }
    const currentEntry = educationEntries[educationEntries.length - 1];
    if (!currentEntry) continue;

    const [degreeText, datesText] = line.text.split(' · ');
    const lastCommaIndex = degreeText.lastIndexOf(', ');
    if (lastCommaIndex > 0) {
      currentEntry.studyType = degreeText.slice(0, lastCommaIndex);
      currentEntry.area = degreeText.slice(lastCommaIndex + 2);
    } else {
      currentEntry.studyType = degreeText;
    }
    const yearsMatch = datesText?.match(/(?<start>\d{4})(?: - (?<end>\d{4}))?/);
    if (yearsMatch?.groups) {
      currentEntry.startDate = yearsMatch.groups.start;
      if (yearsMatch.groups.end) currentEntry.endDate = yearsMatch.groups.end;
    }
  }
  return educationEntries;
};

/**
 * Parses a LinkedIn profile PDF into resume data.
 *
 * Sidebar lists that only give names (Certifications, Honors-Awards,
 * Publications) are returned as names; details stay whatever you enter by hand.
 * The sidebar may show only some of a profile's entries (e.g. 4 of 5 awards),
 * so these sections only ever add entries, never remove them.
 * Sections this parser doesn't know are reported as warnings.
 *
 * @param pdfPath - Path to the downloaded `Profile.pdf`.
 */
export const readLinkedInPdf = async (pdfPath: string): Promise<{ resume: ImportedResume; warnings: string[] }> => {
  const lines = await readPdfLines(pdfPath);
  const warnings: string[] = [];

  // In the sidebar, headings are slightly larger (13pt) than their items (10.5–11pt).
  const sidebarSections = groupBySection(
    lines.filter((line) => line.isSidebar),
    (line) => line.fontSize >= 12.5
  );
  const mainSections = groupBySection(
    lines.filter((line) => !line.isSidebar),
    (line) => line.fontSize >= FONT_SIZE.sectionHeading && line.fontSize < FONT_SIZE.name
  );

  const sidebarNames = (sectionName: string) => joinSidebarItems(sidebarSections.get(sectionName) ?? []);
  const [nameLine, headlineLine, locationLine] = mainSections.get('Header') ?? [];
  const [city, ...regionParts] = (locationLine?.text ?? '').split(', ');

  const knownSections = ['Header', 'Contact', 'Top Skills', 'Languages', 'Certifications', 'Honors-Awards', 'Publications', 'Summary', 'Experience', 'Education'];
  for (const sectionName of [...sidebarSections.keys(), ...mainSections.keys()]) {
    if (!knownSections.includes(sectionName)) warnings.push(`Section "${sectionName}" isn't imported yet; add it by hand if needed.`);
  }

  const summary = joinWrappedLines((mainSections.get('Summary') ?? []).map((line) => line.text));
  const basics: ResumeBasics = {
    name: nameLine?.text,
    label: headlineLine?.text,
    ...(summary ? { summary } : {}),
    ...(city ? { location: { city, ...(regionParts.length ? { region: regionParts.join(', ') } : {}) } } : {}),
    ...parseContactLinks(sidebarSections.get('Contact') ?? []),
  };

  return {
    resume: {
      basics,
      work: parseExperience(mainSections.get('Experience') ?? []),
      education: parseEducation(mainSections.get('Education') ?? []),
      skills: sidebarNames('Top Skills').map((skillName) => ({ name: skillName })),
      languages: parseLanguages(sidebarSections.get('Languages') ?? []),
      projects: [],
      certificates: sidebarNames('Certifications').map((certificateName) => ({ name: certificateName })),
      awards: sidebarNames('Honors-Awards').map((awardTitle) => ({ title: awardTitle })),
      volunteer: [],
      publications: sidebarNames('Publications').map((publicationName) => ({ name: publicationName })),
    },
    warnings,
  };
};
