/**
 * Unit tests for joining wrapped lines in the LinkedIn profile PDF's sidebar lists.
 * Positions mirror a real profile PDF: wrapped lines ~12.5pt apart, items ~18pt apart.
 * Run with `npm test` (Node's built-in test runner, through tsx).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { joinSidebarItems } from '../scripts/linkedin/linkedin-pdf-reader';

describe('joinSidebarItems', () => {
  it('joins a wrapped title into one item and keeps separate items apart', () => {
    const items = joinSidebarItems([
      { pageNumber: 1, y: 428, text: 'Efi Rywkind 2025 Research Fellows' },
      { pageNumber: 1, y: 416, text: 'Grant' },
      { pageNumber: 1, y: 398, text: 'Kantar Information is Beautiful' },
      { pageNumber: 1, y: 385, text: 'Awards, Unusual category, 2018 -' },
      { pageNumber: 1, y: 373, text: 'Longlisted' },
      { pageNumber: 1, y: 355, text: 'One-line award' },
    ]);
    assert.deepEqual(items, [
      'Efi Rywkind 2025 Research Fellows Grant',
      'Kantar Information is Beautiful Awards, Unusual category, 2018 - Longlisted',
      'One-line award',
    ]);
  });

  it('starts a new item on a new page', () => {
    const items = joinSidebarItems([
      { pageNumber: 1, y: 40, text: 'Last on page one' },
      { pageNumber: 2, y: 760, text: 'First on page two' },
    ]);
    assert.deepEqual(items, ['Last on page one', 'First on page two']);
  });
});
