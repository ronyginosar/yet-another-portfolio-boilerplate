/**
 * Unit tests for the order of resume Experience (`work`) entries.
 * Run with `npm test` (Node's built-in test runner, through tsx).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sortWorkByRecency } from '../lib/resume-order';
import type { ResumeWorkEntry } from '../lib/resume-types';

/** Names of the entries, in order, for readable assertions. */
const namesOf = (workEntries: ResumeWorkEntry[]): Array<string | undefined> => workEntries.map((entry) => entry.name);

describe('sortWorkByRecency', () => {
  it('puts current roles (no end date) first', () => {
    const sorted = sortWorkByRecency([
      { name: 'past', startDate: '2020-01', endDate: '2026-11' },
      { name: 'current', startDate: '2010-01' },
    ]);
    assert.deepEqual(namesOf(sorted), ['current', 'past']);
  });

  it('orders past roles by end date, newest first', () => {
    const sorted = sortWorkByRecency([
      { name: 'oldest', startDate: '2010-01', endDate: '2012-01' },
      { name: 'newest', startDate: '2010-01', endDate: '2026-02' },
      { name: 'middle', startDate: '2010-01', endDate: '2020-06' },
    ]);
    assert.deepEqual(namesOf(sorted), ['newest', 'middle', 'oldest']);
  });

  it('breaks end-date ties by start date, newest first, also among current roles', () => {
    const sorted = sortWorkByRecency([
      { name: 'current, older start', startDate: '2023-06' },
      { name: 'past, older start', startDate: '2016-08', endDate: '2017-11' },
      { name: 'current, newer start', startDate: '2024-03' },
      { name: 'past, newer start', startDate: '2017-09', endDate: '2017-11' },
    ]);
    assert.deepEqual(namesOf(sorted), [
      'current, newer start',
      'current, older start',
      'past, newer start',
      'past, older start',
    ]);
  });

  it('keeps file order when entries are still equal', () => {
    const sorted = sortWorkByRecency([
      { name: 'first', startDate: '2020-01', endDate: '2021-01' },
      { name: 'second', startDate: '2020-01', endDate: '2021-01' },
      { name: 'third' },
      { name: 'fourth' },
    ]);
    assert.deepEqual(namesOf(sorted), ['third', 'fourth', 'first', 'second']);
  });

  it('sorts a missing start date after any start date', () => {
    const sorted = sortWorkByRecency([
      { name: 'no start', endDate: '2020-01' },
      { name: 'with start', startDate: '2001-01', endDate: '2020-01' },
    ]);
    assert.deepEqual(namesOf(sorted), ['with start', 'no start']);
  });

  it('does not change the input array', () => {
    const workEntries: ResumeWorkEntry[] = [{ name: 'past', endDate: '2020-01' }, { name: 'current' }];
    sortWorkByRecency(workEntries);
    assert.deepEqual(namesOf(workEntries), ['past', 'current']);
  });
});
