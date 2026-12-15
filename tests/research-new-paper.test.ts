/**
 * Unit tests for the checklist the weekly research check writes for each
 * paper that's new on OpenAlex. Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBehanceCoverIndex } from '../lib/behance-covers';
import type { OpenAlexWork } from '../lib/research-types';
import { FeedType } from '../lib/rss-service';
import { describeNewPaperChecklist, suggestEntryId } from '../scripts/research/research-changes';

describe('New paper checklist', () => {
  const newWork: OpenAlexWork = {
    openalexId: 'W9',
    title: 'Soft Matter: A Study',
    authors: ['A. Author'],
    year: 2026,
    type: 'article',
  };

  it('suggests a readable entry id from the main title and year', () => {
    assert.equal(suggestEntryId(newWork), 'soft-matter-2026');
    assert.equal(suggestEntryId({ openalexId: 'W7', title: '', authors: [] }), 'w7');
  });

  it('asks to verify, add an image, and says the paper is hidden, with an entry to paste', () => {
    const checklist = describeNewPaperChecklist(newWork, { entries: [] }, undefined).join('\n');
    assert.match(checklist, /1\. Verify the data/);
    assert.match(checklist, /Venue: \*\*missing\*\*/);
    assert.match(checklist, /Abstract: \*\*missing\*\*/);
    assert.match(checklist, /2\. Add an image/);
    assert.match(checklist, /3\. Hidden until it has an entry with an image/);
    assert.match(checklist, /"openalexId": "W9"/);
    assert.match(checklist, /"image": "\/research\/soft-matter-2026\.jpg"/);
  });

  it('notes a Behance title match and an existing entry', () => {
    const behanceCovers = buildBehanceCoverIndex([
      {
        title: 'Soft Matter',
        link: 'https://www.behance.net/gallery/42/x',
        date: '2026-01-01',
        content: '<img src="https://cdn/projects/404/42.png">',
        snippet: '',
        type: FeedType.Behance,
      },
    ]);
    const matched = describeNewPaperChecklist(newWork, { entries: [] }, behanceCovers).join('\n');
    assert.match(matched, /gallery\/42\/x has a matching title/);
    assert.doesNotMatch(matched, /"image":/);

    const listed = describeNewPaperChecklist(newWork, { entries: [{ id: 'soft', openalexId: 'W9' }] }, undefined);
    assert.match(listed.join('\n'), /entry "soft" links it, but it stays off the site/);
    assert.ok(!listed.includes('```json'));
  });
});
