/**
 * Unit tests for the research data layer and the research check.
 * Run with `npm test` (Node's built-in test runner, through tsx).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeDoi, rebuildAbstract, toOpenAlexWork, toShortOpenAlexId } from '../lib/openalex';
import { findUnlistedWorks, mergeResearch } from '../lib/research';
import type { OpenAlexWork, ResearchFile } from '../lib/research-types';
import { parseScholarTitles } from '../scripts/research/google-scholar';
import {
  findOpenAlexChanges,
  findResearchFileProblems,
  findTitlesMissingElsewhere,
  hasOpenAlexChanges,
} from '../scripts/research/research-changes';

const habitatWork: OpenAlexWork = {
  openalexId: 'W1',
  doi: '10.1145/abc',
  title: 'Parametric Habitat',
  authors: ['A. Author', 'B. Author'],
  year: 2018,
  venue: 'DIS',
  abstract: 'About habitats.',
  type: 'article',
};
const inbetweenWork: OpenAlexWork = {
  openalexId: 'W2',
  title: 'Inbetween',
  authors: ['A. Author'],
  year: 2022,
};

describe('openalex helpers', () => {
  it('rebuilds an abstract from the inverted index', () => {
    assert.equal(rebuildAbstract({ world: [1], hello: [0], again: [2] }), 'hello world again');
    assert.equal(rebuildAbstract(null), undefined);
    assert.equal(rebuildAbstract({}), undefined);
  });

  it('normalizes IDs and DOIs', () => {
    assert.equal(toShortOpenAlexId('https://openalex.org/w123'), 'W123');
    assert.equal(toShortOpenAlexId('A5009182621'), 'A5009182621');
    assert.equal(normalizeDoi('https://doi.org/10.1145/ABC'), '10.1145/abc');
  });

  it('maps an API work', () => {
    const work = toOpenAlexWork({
      id: 'https://openalex.org/W9',
      doi: 'https://doi.org/10.1/X',
      title: 'T',
      publication_year: 2020,
      type: 'preprint',
      authorships: [{ author: { display_name: 'Someone' } }],
      primary_location: { source: null },
      abstract_inverted_index: null,
    });
    assert.deepEqual(work, {
      openalexId: 'W9',
      doi: '10.1/x',
      title: 'T',
      authors: ['Someone'],
      year: 2020,
      venue: undefined,
      abstract: undefined,
      type: 'preprint',
    });
  });
});

describe('mergeResearch', () => {
  const researchFile: ResearchFile = {
    entries: [
      { id: 'habitat', openalexId: 'w1', image: '/images/research/habitat.jpg', pdf: '/research/habitat.pdf' },
      { id: 'inbetween', openalexId: 'W2', image: '/i.jpg', title: 'Inbetween (short)', abstract: 'Hand-written.' },
      { id: 'no-image', openalexId: 'W2' },
      { id: 'hidden', openalexId: 'W1', image: '/h.jpg', hidden: true },
      {
        id: 'manual',
        title: 'A talk paper',
        year: 2015,
        image: '/m.jpg',
        links: [{ label: 'video', href: 'https://v' }],
      },
      { id: 'pinned', title: 'Pinned', year: 2000, image: '/p.jpg', order: 1 },
    ],
  };

  it('shows only entries with an image, not hidden, pinned first then newest', () => {
    const items = mergeResearch([habitatWork, inbetweenWork], researchFile);
    assert.deepEqual(
      items.map((item) => item.id),
      ['pinned', 'inbetween', 'habitat', 'manual']
    );
  });

  it('takes OpenAlex fields, overridden by the file', () => {
    const items = mergeResearch([habitatWork, inbetweenWork], researchFile);
    const habitat = items.find((item) => item.id === 'habitat');
    assert.equal(habitat?.title, 'Parametric Habitat');
    assert.equal(habitat?.doiUrl, 'https://doi.org/10.1145/abc');
    assert.equal(habitat?.pdf, '/research/habitat.pdf');
    const inbetween = items.find((item) => item.id === 'inbetween');
    assert.equal(inbetween?.title, 'Inbetween (short)');
    assert.equal(inbetween?.abstract, 'Hand-written.');
    assert.equal(inbetween?.year, 2022);
  });

  it('matches by DOI when there is no OpenAlex ID', () => {
    const items = mergeResearch([habitatWork], {
      entries: [{ id: 'd', doi: 'https://doi.org/10.1145/ABC', image: '/d.jpg' }],
    });
    assert.equal(items[0].title, 'Parametric Habitat');
  });

  it('drops a linked entry when OpenAlex is unavailable and the file has no title', () => {
    assert.deepEqual(mergeResearch([], { entries: [{ id: 'x', openalexId: 'W1', image: '/x.jpg' }] }), []);
  });

  it('lists works with no entry', () => {
    assert.deepEqual(findUnlistedWorks([habitatWork, inbetweenWork], { entries: [{ id: 'a', openalexId: 'W1' }] }), [
      inbetweenWork,
    ]);
  });
});

describe('findOpenAlexChanges', () => {
  it('finds added, removed and changed works', () => {
    const changedHabitat = { ...habitatWork, title: 'Parametric Habitat (v2)', abstract: undefined };
    const newWork: OpenAlexWork = { openalexId: 'W3', title: 'New', authors: [] };
    const changes = findOpenAlexChanges([habitatWork, inbetweenWork], [changedHabitat, newWork]);
    assert.deepEqual(
      changes.addedWorks.map((work) => work.openalexId),
      ['W3']
    );
    assert.deepEqual(
      changes.removedWorks.map((work) => work.openalexId),
      ['W2']
    );
    assert.deepEqual(
      changes.changedWorks[0].fieldChanges.map((fieldChange) => fieldChange.field),
      ['title', 'abstract']
    );
    assert.equal(changes.changedWorks[0].fieldChanges[1].after, '(none)');
    assert.equal(hasOpenAlexChanges(changes), true);
  });

  it('reports nothing when equal', () => {
    assert.equal(hasOpenAlexChanges(findOpenAlexChanges([habitatWork], [{ ...habitatWork }])), false);
  });
});

describe('findResearchFileProblems', () => {
  it('reports unlisted works, missing files, unknown IDs and incomplete manual entries', () => {
    const researchFile: ResearchFile = {
      entries: [
        { id: 'habitat', openalexId: 'W1', image: '/images/habitat.jpg', pdf: '/missing.pdf' },
        { id: 'gone', openalexId: 'W99', image: '/images/habitat.jpg' },
        { id: 'manual', title: 'No year', image: 'relative.jpg' },
        { id: 'habitat', openalexId: 'W1', hidden: true },
      ],
    };
    const problems = findResearchFileProblems(
      researchFile,
      [habitatWork, inbetweenWork],
      true,
      (publicPath) => publicPath === '/images/habitat.jpg'
    );
    assert.equal(problems.length, 6, problems.join('\n'));
    assert.match(problems[0], /Not on the site yet: “Inbetween”/);
    assert.ok(problems.some((problem) => problem.includes('public/missing.pdf')));
    assert.ok(problems.some((problem) => problem.includes("doesn't list W99")));
    assert.ok(problems.some((problem) => problem.includes('needs its own "title" and "year"')));
    assert.ok(problems.some((problem) => problem.includes('used twice')));
    assert.ok(problems.some((problem) => problem.includes('should start with "/"')));
  });
});

describe('Google Scholar', () => {
  it('parses titles from profile HTML', () => {
    const profileHtml =
      '<td><a href="/x" class="gsc_a_at">Inbetween: Visual Selection</a></td>' +
      '<a class="gsc_a_at" href="/y">Tom &amp; Jerry&#39;s paper</a>';
    assert.deepEqual(parseScholarTitles(profileHtml), ['Inbetween: Visual Selection', "Tom & Jerry's paper"]);
  });

  it('finds Scholar titles unknown elsewhere, ignoring case and punctuation', () => {
    const missingTitles = findTitlesMissingElsewhere(
      ['PARAMETRIC HABITAT', 'Inbetween (short)', 'Unknown paper'],
      [habitatWork],
      { entries: [{ id: 'i', title: 'Inbetween - short' }] }
    );
    assert.deepEqual(missingTitles, ['Unknown paper']);
  });
});
