import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import * as store from '../public/offline-store.js';

let root;
const originalFetch = globalThis.fetch;
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

// Filesystem adapter exercises streaming writes and cleanup with real temporary files.
function directory(base) {
  return {
    async getDirectoryHandle(name, { create } = {}) {
      const target = path.join(base, name);
      if (create) await fs.mkdir(target, { recursive: true });
      return directory(target);
    },
    async getFileHandle(name, { create } = {}) {
      const target = path.join(base, name);
      if (create) await fs.appendFile(target, '');
      else {
        try { await fs.stat(target); }
        catch { throw new DOMException('Missing file', 'NotFoundError'); }
      }
      return {
        async getFile() { return new File([await fs.readFile(target)], name); },
        async createWritable() {
          const handle = await fs.open(target, 'w');
          return {
            write: async value => handle.write(value instanceof Blob ? Buffer.from(await value.arrayBuffer()) : value),
            close: () => handle.close(),
            abort: () => handle.close(),
          };
        },
      };
    },
    async removeEntry(name) {
      try { await fs.unlink(path.join(base, name)); }
      catch (error) {
        if (error.code === 'ENOENT') throw new DOMException('Missing file', 'NotFoundError');
        throw error;
      }
    },
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'media-offline-test-'));
  const values = new Map();
  globalThis.localStorage = {
    get length() { return values.size; },
    key: index => [...values.keys()][index],
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    storage: { getDirectory: async () => directory(root), estimate: async () => ({ quota: 1000000, usage: 0 }) },
  } });
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete globalThis.navigator;
  delete globalThis.localStorage;
  await fs.rm(root, { force: true, recursive: true });
});

const details = { path: '/library/course/lesson #1.mp4', title: 'Lesson <one>', course: 'Course', src: '/api/video/test', image: '/image' };
function videoResponse(body = 'video bytes', length = body.length) {
  return new Response(body, { headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(length) } });
}

test('complete download is readable after reload; removal preserves watch history', async () => {
  globalThis.fetch = async url => url === details.src ? videoResponse() : new Response('', { status: 404 });
  const updates = [];
  const item = await store.saveDownload(details, new AbortController().signal, (...args) => updates.push(args));
  assert.equal(await store.isReady(item.id), true);
  assert.equal(await (await store.localFile(item.id)).text(), 'video bytes');
  assert.deepEqual(updates.at(-1), [11, 11]);
  store.writeProgress(item.id, 125, 600);
  const reloaded = await import('../public/offline-store.js?reload');
  assert.equal(reloaded.listItems()[0].title, details.title);
  assert.deepEqual(reloaded.readProgress(item.id), { position: 125, duration: 600 });
  // Already-downloaded lessons do not hit the network again.
  globalThis.fetch = async () => { throw new Error('Offline'); };
  assert.equal((await store.saveDownload(details, new AbortController().signal, () => {})).id, item.id);
  await store.removeDownload(item.id);
  assert.equal(await store.isReady(item.id), false);
  assert.equal(store.listItems().length, 0);
  assert.equal(store.readProgress(item.id).position, 125);
  store.writeProgress(item.id, 0, 0);
  assert.equal(store.readProgress(item.id).position, 0);
});

test('incomplete video is never marked ready and partial files are removed', async () => {
  globalThis.fetch = async () => videoResponse('short', 100);
  await assert.rejects(store.saveDownload(details, new AbortController().signal, () => {}), /incomplete/);
  assert.equal(store.listItems().length, 0);
  assert.deepEqual(await fs.readdir(path.join(root, 'media-player-downloads')), []);
});

test('cancellation during streaming removes partial files', async () => {
  const controller = new AbortController();
  globalThis.fetch = async () => videoResponse();
  await assert.rejects(store.saveDownload(details, controller.signal, () => controller.abort()), { name: 'AbortError' });
  assert.equal(store.listItems().length, 0);
  assert.deepEqual(await fs.readdir(path.join(root, 'media-player-downloads')), []);
});

test('HTTP failures, login HTML, and storage exhaustion do not create ready entries', async () => {
  for (const response of [new Response('error', { status: 500 }), new Response('<html>login</html>')]) {
    globalThis.fetch = async () => response;
    await assert.rejects(store.saveDownload(details, new AbortController().signal, () => {}));
    assert.equal(store.listItems().length, 0);
  }
  navigator.storage.estimate = async () => ({ quota: 1, usage: 0 });
  globalThis.fetch = async () => videoResponse();
  await assert.rejects(store.saveDownload(details, new AbortController().signal, () => {}), /Not enough storage/);
  assert.equal(store.listItems().length, 0);
});

test('missing stored videos fail readiness checks', async () => {
  globalThis.fetch = async url => url === details.src ? videoResponse() : new Response('', { status: 404 });
  const item = await store.saveDownload(details, new AbortController().signal, () => {});
  await fs.unlink(path.join(root, 'media-player-downloads', item.id + '.video'));
  assert.equal(await store.isReady(item.id), false);
});

test('thumbnail is saved locally alongside the lesson', async () => {
  globalThis.fetch = async url => url === details.src ? videoResponse()
    : new Response('image bytes', { headers: { 'Content-Type': 'image/png' } });
  const item = await store.saveDownload(details, new AbortController().signal, () => {});
  assert.equal(item.imageMime, 'image/png');
  assert.equal(await (await store.localFile(item.id, true)).text(), 'image bytes');
});
