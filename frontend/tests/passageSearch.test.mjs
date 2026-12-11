import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterPassages } from '../src/passageSearch.ts';
import { passageDifficulty } from '../src/passageDifficulty.ts';

const passages = [
  { id: 1, title: 'Forest trail', text: 'A runner crosses the quiet woodland.', created_by: null },
  { id: 2, title: 'City race', text: 'Cars follow a forest road out of the city.', created_by: null },
  { id: 3, title: 'Ocean', text: 'Waves roll across the open sea.', created_by: null },
];

test('search matches titles or text regardless of case and surrounding spaces', () => {
  assert.deepEqual(filterPassages(passages, '  FOREST  ').map(row => row.id), [1, 2]);
  assert.deepEqual(filterPassages(passages, 'quiet woodland').map(row => row.id), [1]);
});

test('empty queries restore the list and missing terms give no matches', () => {
  assert.deepEqual(filterPassages(passages, '  '), passages);
  assert.deepEqual(filterPassages(passages, 'missing phrase'), []);
  assert.deepEqual(filterPassages([], 'forest'), []);
});

test('search results can be filtered by difficulty without altering the source list', () => {
  const library = [...passages, { id: 4, title: 'Forest marathon', text: 'x'.repeat(501), created_by: null }];
  const matches = filterPassages(library, 'forest');
  assert.deepEqual(matches.filter(row => passageDifficulty(row.text) === 'long').map(row => row.id), [4]);
  assert.equal(library.length, 4);
});

test('search treats punctuation literally', () => {
  const library = [{ id: 1, title: '100% practice', text: 'Type [brackets] and underscores_like_this.', created_by: null }];
  assert.equal(filterPassages(library, '[brackets]').length, 1);
  assert.equal(filterPassages(library, '100%').length, 1);
  assert.equal(filterPassages(library, '.*').length, 0);
});
