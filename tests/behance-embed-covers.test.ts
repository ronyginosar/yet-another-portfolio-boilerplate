/**
 * Unit tests for covers of Behance projects older than the RSS feed
 * (read from their embed pages). Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addCoversByProjectId,
  buildBehanceCoverIndex,
  findLinkedProjectsOutsideFeed,
  parseBehanceEmbedCover,
} from '../lib/behance-covers';
import { mergeResearch } from '../lib/research';
import type { ResearchFile } from '../lib/research-types';
import { FeedType } from '../lib/rss-service';

describe('Behance projects older than the feed', () => {
  const embedHtml =
    '<html><head><title>Virtual Catalogs - ACM Publication :: Behance</title></head><body>' +
    '<img srcset="https://mir-s3-cdn-cf.behance.net/projects/115_webp/78ed4d66699949.Y3Jv.jpg 115w, ' +
    'https://mir-s3-cdn-cf.behance.net/projects/404_webp/78ed4d66699949.Y3Jv.jpg 404w">' +
    '<img src="https://mir-s3-cdn-cf.behance.net/user/50/123456.png"></body></html>';

  it('reads the cover and title from an embed page', () => {
    assert.deepEqual(parseBehanceEmbedCover(embedHtml, '66699949'), {
      projectId: '66699949',
      title: 'Virtual Catalogs - ACM Publication',
      projectUrl: 'https://www.behance.net/gallery/66699949',
      originalImageUrl: 'https://mir-s3-cdn-cf.behance.net/projects/source/78ed4d66699949.Y3Jv.jpg',
    });
    assert.equal(parseBehanceEmbedCover('<title>Behance</title>', '66699949'), undefined);
    assert.equal(parseBehanceEmbedCover(embedHtml, '12345678'), undefined);
  });

  it('lists only linked projects that need a cover and are missing from the feed', () => {
    const feedIndex = buildBehanceCoverIndex([
      {
        title: 'New',
        link: 'https://www.behance.net/gallery/11111111/x',
        date: '2026-01-01',
        content: '<img src="https://cdn/projects/404/aa11111111.png">',
        snippet: '',
        type: FeedType.Behance,
      },
    ]);
    const researchFile: ResearchFile = {
      entries: [
        { id: 'in-feed', behanceProjectUrl: '11111111' },
        { id: 'older', behanceProjectUrl: 'https://www.behance.net/gallery/66699949/Virtual' },
        { id: 'older-again', behanceProjectUrl: '66699949' },
        { id: 'local', image: '/l.jpg', behanceProjectUrl: '22222222' },
        { id: 'hidden', hidden: true, behanceProjectUrl: '33333333' },
      ],
    };
    assert.deepEqual(findLinkedProjectsOutsideFeed(researchFile, feedIndex), ['66699949']);
  });

  it('shows an entry linked to an older project once its cover is added', () => {
    const olderCover = parseBehanceEmbedCover(embedHtml, '66699949');
    assert.ok(olderCover);
    const researchFile: ResearchFile = {
      entries: [{ id: 'habitat', title: 'Parametric Habitat', year: 2018, behanceProjectUrl: '66699949' }],
    };
    const coverIndex = addCoversByProjectId(buildBehanceCoverIndex([]), [olderCover]);
    const [item] = mergeResearch([], researchFile, coverIndex);
    assert.equal(item.imageSource, 'behance');
    assert.equal(item.image, olderCover.originalImageUrl);
    assert.equal(coverIndex.byNormalizedTitle.size, 0);
  });
});
