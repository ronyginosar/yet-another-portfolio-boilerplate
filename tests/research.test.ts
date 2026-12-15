/**
 * Unit tests for the research data layer and the research check.
 * Run with `npm test` (Node's built-in test runner, through tsx).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeDoi, rebuildAbstract, toOpenAlexWork, toShortOpenAlexId } from '../lib/openalex';
import { buildBehanceCoverIndex, getBehanceProjectId, getMainTitle, toOriginalCoverUrl } from '../lib/behance-covers';
import { findUnlistedWorks, mergeResearch } from '../lib/research';
import type { OpenAlexWork, ResearchFile } from '../lib/research-types';
import { FeedType, type FeedEntry } from '../lib/rss-service';
import { parseScholarTitles } from '../scripts/research/google-scholar';
import {
  describeBehanceTitleMatches,
  describeNewPaperChecklist,
  findOpenAlexChanges,
  findResearchFileProblems,
  findTitlesMissingElsewhere,
  hasOpenAlexChanges,
  suggestEntryId,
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
    const problems = findResearchFileProblems(researchFile, {
      currentWorks: [habitatWork, inbetweenWork],
      openAlexEnabled: true,
      publicFileExists: (publicPath) => publicPath === '/images/habitat.jpg',
    });
    assert.equal(problems.length, 6, problems.join('\n'));
    assert.match(problems[0], /Not on the site yet: “Inbetween”/);
    assert.ok(problems.some((problem) => problem.includes('public/missing.pdf')));
    assert.ok(problems.some((problem) => problem.includes("doesn't list W99")));
    assert.ok(problems.some((problem) => problem.includes('needs a "year"')));
    assert.ok(problems.some((problem) => problem.includes('used twice')));
    assert.ok(problems.some((problem) => problem.includes('should start with "/"')));
  });
});

describe('status and Behance images', () => {
  const behanceFeed: FeedEntry<FeedType.Behance>[] = [
    {
      title: 'Specimen',
      link: 'https://www.behance.net/gallery/123456/Specimen?tracking_source=feed',
      date: '2026-01-01',
      content: '<img src="https://mir-s3-cdn-cf.behance.net/projects/404/abc.Y3JvcCw4MDgsNjMyLDAsMA.png"><p>text</p>',
      snippet: '',
      type: FeedType.Behance,
    },
  ];
  const behanceCovers = buildBehanceCoverIndex(behanceFeed);

  it('reads project IDs and original cover addresses', () => {
    assert.equal(getBehanceProjectId('https://www.behance.net/gallery/123456/Specimen'), '123456');
    assert.equal(getBehanceProjectId(' 123456 '), '123456');
    assert.equal(getBehanceProjectId('https://example.com/x'), undefined);
    assert.equal(
      toOriginalCoverUrl('https://cdn/projects/808/abc.crop.png'),
      'https://cdn/projects/source/abc.crop.png'
    );
    assert.equal(
      behanceCovers.byProjectId.get('123456')?.originalImageUrl,
      'https://mir-s3-cdn-cf.behance.net/projects/source/abc.Y3JvcCw4MDgsNjMyLDAsMA.png'
    );
  });

  it('shows manual WIP and under-review entries, with Behance or local images', () => {
    const items = mergeResearch(
      [],
      {
        entries: [
          {
            id: 'wip',
            status: 'wip',
            title: 'Ongoing',
            behanceProjectUrl: 'https://www.behance.net/gallery/123456/Specimen',
          },
          {
            id: 'review',
            status: 'under-review',
            title: 'Submitted',
            year: 2026,
            authors: ['A'],
            image: '/r.jpg',
            behanceProjectUrl: '123456',
          },
          { id: 'not-in-feed', status: 'wip', title: 'Elsewhere', behanceProjectUrl: '999' },
          { id: 'published', title: 'Old', year: 2010, image: '/o.jpg' },
        ],
      },
      behanceCovers
    );
    assert.deepEqual(
      items.map((item) => [item.id, item.status, item.imageSource]),
      [
        ['review', 'under-review', 'local'],
        ['published', 'published', 'local'],
        ['wip', 'wip', 'behance'],
      ]
    );
    assert.match(items[2].image, /\/projects\/source\//);
  });

  it('checks status, year rules and Behance projects', () => {
    const problems = findResearchFileProblems(
      {
        entries: [
          { id: 'wip', status: 'wip', title: 'Ongoing', behanceProjectUrl: '123456' },
          { id: 'missing', status: 'wip', title: 'Gone', behanceProjectUrl: '999' },
          { id: 'bad-url', title: 'Bad', year: 2020, behanceProjectUrl: 'https://example.com' },
          { id: 'odd', status: 'draft' as never, title: 'Odd', image: '/o.jpg' },
        ],
      },
      { currentWorks: [], openAlexEnabled: false, behanceCovers, publicFileExists: () => true }
    );
    assert.equal(problems.length, 3, problems.join('\n'));
    assert.ok(problems.some((problem) => problem.includes("project 999 isn't in the Behance feed")));
    assert.ok(problems.some((problem) => problem.includes('behance.net/gallery/<id>')));
    assert.ok(problems.some((problem) => problem.includes('unknown "status" "draft"')));
  });
});

describe('Behance title match', () => {
  const feedItem = (projectId: string, title: string): FeedEntry<FeedType.Behance> => ({
    title,
    link: `https://www.behance.net/gallery/${projectId}/x`,
    date: '2026-01-01',
    content: `<img src="https://cdn/projects/404/${projectId}.png">`,
    snippet: '',
    type: FeedType.Behance,
  });
  const behanceCovers = buildBehanceCoverIndex([
    feedItem('1', 'Inbetween: Visual Selection'),
    feedItem('2', 'Explicit project'),
    feedItem('3', 'Twin'),
    feedItem('4', 'twin!'),
  ]);

  it('applies local image, then explicit link, then title match', () => {
    const items = mergeResearch(
      [],
      {
        entries: [
          { id: 'local', title: 'Inbetween visual selection', year: 3, image: '/l.jpg', behanceProjectUrl: '2' },
          { id: 'linked', title: 'INBETWEEN — visual selection', year: 2, behanceProjectUrl: '2' },
          { id: 'matched', title: 'inbetween visual  SELECTION', year: 1 },
        ],
      },
      behanceCovers
    );
    assert.deepEqual(
      items.map((item) => [item.id, item.imageSource, item.behanceProjectUrl]),
      [
        ['local', 'local', undefined],
        ['linked', 'behance', 'https://www.behance.net/gallery/2/x'],
        ['matched', 'behance-title', 'https://www.behance.net/gallery/1/x'],
      ]
    );
    assert.equal(items[2].image, 'https://cdn/projects/source/1.png');
  });

  it('matches OpenAlex titles too, and can be switched off per entry', () => {
    const work: OpenAlexWork = { openalexId: 'W5', title: 'Inbetween: Visual Selection', authors: [] };
    assert.equal(mergeResearch([work], { entries: [{ id: 'oa', openalexId: 'W5' }] }, behanceCovers).length, 1);
    assert.equal(
      mergeResearch([work], { entries: [{ id: 'oa', openalexId: 'W5', behanceTitleMatch: false }] }, behanceCovers)
        .length,
      0
    );
  });

  it('skips titles shared by several projects and reports matches', () => {
    assert.equal(mergeResearch([], { entries: [{ id: 't', title: 'Twin', year: 1 }] }, behanceCovers).length, 0);
    const notes = describeBehanceTitleMatches(
      { entries: [{ id: 'm', title: 'inbetween visual selection' }] },
      [],
      behanceCovers
    );
    assert.equal(notes.length, 1);
    assert.match(notes[0], /gallery\/1/);
    const problems = findResearchFileProblems(
      { entries: [{ id: 'm', title: 'inbetween visual selection', year: 1 }] },
      { currentWorks: [], openAlexEnabled: false, behanceCovers, publicFileExists: () => true }
    );
    assert.deepEqual(problems, []);
  });
});

describe('Behance main-title match', () => {
  const feedItem = (projectId: string, title: string): FeedEntry<FeedType.Behance> => ({
    title,
    link: `https://www.behance.net/gallery/${projectId}/x`,
    date: '2026-01-01',
    content: `<img src="https://cdn/projects/404/${projectId}.png">`,
    snippet: '',
    type: FeedType.Behance,
  });
  const behanceCovers = buildBehanceCoverIndex([
    feedItem('1', 'Inbetween: Visual Selection in Parametric Design'),
    feedItem('2', 'Here Stood - Visual Interventions'),
    feedItem('3', 'Here Stood'),
    feedItem('4', 'Posters: One'),
    feedItem('5', 'Posters – Two'),
  ]);
  const matchedProject = (title: string): string | undefined =>
    mergeResearch([], { entries: [{ id: 'e', title, year: 1 }] }, behanceCovers)[0]?.behanceProjectUrl;

  it('takes the part before ":" or a spaced dash, and keeps hyphenated words', () => {
    assert.equal(getMainTitle('Inbetween: Visual Selection'), 'Inbetween');
    assert.equal(getMainTitle('Here Stood - Visual Interventions'), 'Here Stood');
    assert.equal(getMainTitle('Here Stood — Visual'), 'Here Stood');
    assert.equal(getMainTitle('Self-Portrait'), 'Self-Portrait');
    assert.equal(getMainTitle('No subtitle'), 'No subtitle');
  });

  it('matches a short title to a project with a subtitle, and the other way round', () => {
    assert.equal(matchedProject('Inbetween'), 'https://www.behance.net/gallery/1/x');
    assert.equal(matchedProject('Inbetween: A Different Subtitle'), 'https://www.behance.net/gallery/1/x');
  });

  it('prefers the exact title, and skips main titles shared by several projects', () => {
    assert.equal(matchedProject('Here Stood'), 'https://www.behance.net/gallery/3/x');
    assert.equal(matchedProject('Here Stood: Another Paper'), undefined);
    assert.equal(matchedProject('Posters'), undefined);
  });

  it("doesn't match a word that only starts a title", () => {
    assert.equal(matchedProject('Inbetween Visual'), undefined);
  });
});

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
