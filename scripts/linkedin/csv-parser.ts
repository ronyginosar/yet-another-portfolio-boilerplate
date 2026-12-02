import type { LinkedInRecord } from './linkedin-domains';

/**
 * Parses CSV text (RFC 4180) into rows of string cells.
 *
 * Handles quoted fields, escaped quotes (`""`), commas and line breaks inside
 * quotes, CRLF line endings and a leading byte-order mark — all of which occur
 * in LinkedIn's export files (descriptions often span several lines).
 */
export const parseCsvRows = (csvText: string): string[][] => {
  const text = csvText.replace(/^﻿/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let isInsideQuotes = false;

  for (let charIndex = 0; charIndex < text.length; charIndex++) {
    const character = text[charIndex];

    if (isInsideQuotes) {
      if (character === '"' && text[charIndex + 1] === '"') {
        currentCell += '"';
        charIndex++; // skip the second quote of the escaped pair
      } else if (character === '"') {
        isInsideQuotes = false;
      } else {
        currentCell += character;
      }
      continue;
    }

    if (character === '"') {
      isInsideQuotes = true;
    } else if (character === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[charIndex + 1] === '\n') charIndex++;
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += character;
    }
  }

  // Last row, if the file doesn't end with a newline.
  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
};

/**
 * Parses CSV text into records keyed by the header row's column names.
 */
export const parseCsvRecords = (csvText: string): LinkedInRecord[] => {
  const [headerRow, ...dataRows] = parseCsvRows(csvText);
  if (!headerRow) return [];

  const columnNames = headerRow.map((columnName) => columnName.trim());
  return dataRows.map((dataRow) =>
    Object.fromEntries(columnNames.map((columnName, columnIndex) => [columnName, dataRow[columnIndex] ?? '']))
  );
};
