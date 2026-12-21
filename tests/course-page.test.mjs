import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getCoursePageData } from '../src/lib/db.ts';

test('course metadata, bookmark and video progress share one fresh read per request', t => {
  const files = Array.from({ length: 68 }, (_, i) => ({ path: '/course/' + i }));
  const store = {
    courses: { '/course': { title: 'Course', files } },
    bookmarks: [{ path: '/course' }],
    progress: { '/course/0': { position_sec: 50, duration_sec: 100, last_watched: 1 } },
  };
  const read = t.mock.method(fs, 'readFileSync', file => {
    assert.equal(file, path.resolve('data/data.json'));
    return JSON.stringify(store);
  });

  const page = getCoursePageData('/course');
  assert.equal(page.isBookmarked, true);
  assert.equal(page.meta.files.length, 68);
  const positions = page.meta.files.map(f => page.progress[f.path]?.position_sec ?? 0);
  assert.deepEqual(positions, [50, ...Array(67).fill(0)]);
  assert.equal(read.mock.callCount(), 1);

  store.progress['/course/0'].position_sec = 95;
  store.bookmarks = [];
  const refreshed = getCoursePageData('/course');
  assert.equal(refreshed.progress['/course/0'].position_sec, 95);
  assert.equal(refreshed.isBookmarked, false);
  assert.equal(read.mock.callCount(), 2);
  assert.equal(getCoursePageData('/missing'), null);
});
