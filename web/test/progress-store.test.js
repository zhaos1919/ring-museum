import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadExploreProgress,
  saveExploreProgress,
  loadHoumuwuStoryProgress,
  saveHoumuwuStoryProgress,
  loadContentDepth,
  saveContentDepth,
  createThrottledSave,
} from '../src/utils/progress-store.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

test('persists hotspot progress per artifact and ignores unknown values', () => {
  const storage = new MemoryStorage();
  saveExploreProgress('houmuwu-ding', new Map([['ears', 'viewed'], ['legs', 'collected']]), storage);
  const restored = loadExploreProgress('houmuwu-ding', ['ears', 'legs', 'taotie'], storage);
  assert.deepEqual(Object.fromEntries(restored), { ears: 'viewed', legs: 'collected', taotie: 'none' });
  assert.equal(loadExploreProgress('bronze-wine-cup', ['ears'], storage).get('ears'), 'none');
});

test('restores and clamps Houmuwu chapter progress safely', () => {
  const storage = new MemoryStorage();
  saveHoumuwuStoryProgress({
    flowVersion: 2, chapter: 2, rotation: 0.82, inscriptionIndex: 2, inscriptionViewed: [0, 1, 2, 99],
    craftIndex: 0, craftViewed: [0], completed: false,
  }, storage);
  assert.deepEqual(loadHoumuwuStoryProgress(storage), {
    flowVersion: 2,
    connectionIndex: 0, connectionAnswers: [], connectionCompleted: true,
    chapter: 2, rotation: 0.82, inscriptionIndex: 2, inscriptionViewed: [0, 1, 2],
    craftIndex: 0, craftViewed: [0], completed: false,
  });
});

test('persists the knowledge connection opening and starts new visitors there', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(loadHoumuwuStoryProgress(storage).connectionAnswers, []);
  assert.equal(loadHoumuwuStoryProgress(storage).connectionCompleted, false);
  saveHoumuwuStoryProgress({
    connectionIndex: 1, connectionAnswers: [0, 2], connectionCompleted: false,
    chapter: 0, rotation: 0, inscriptionViewed: [], craftViewed: [], completed: false,
  }, storage);
  const restored = loadHoumuwuStoryProgress(storage);
  assert.equal(restored.connectionIndex, 1);
  assert.deepEqual(restored.connectionAnswers, [0, 2]);
  assert.equal(restored.connectionCompleted, false);
});

test('migrates the removed discovery chapter without skipping inscription content', () => {
  const storage = new MemoryStorage();
  saveHoumuwuStoryProgress({ chapter: 2, inscriptionIndex: 2, inscriptionViewed: [0, 1, 2] }, storage);
  assert.equal(loadHoumuwuStoryProgress(storage).chapter, 1);
});

test('migrates and removes the legacy Houmuwu completion key', () => {
  const storage = new MemoryStorage();
  storage.setItem('interactimuse:houmuwu-complete', 'true');
  assert.equal(loadHoumuwuStoryProgress(storage).completed, true);
  saveHoumuwuStoryProgress({ completed: false }, storage);
  assert.equal(storage.getItem('interactimuse:houmuwu-complete'), null);
  assert.equal(loadHoumuwuStoryProgress(storage).completed, false);
});

test('falls back when saved JSON is corrupt', () => {
  const storage = new MemoryStorage();
  storage.setItem('interactimuse:progress:v1:story:houmuwu-ding', '{bad json');
  assert.equal(loadHoumuwuStoryProgress(storage).chapter, 0);
});

test('persists only supported content depth values', () => {
  const storage = new MemoryStorage();
  assert.equal(loadContentDepth(storage), 'basic');
  assert.equal(saveContentDepth('research', storage), 'research');
  assert.equal(loadContentDepth(storage), 'research');
  assert.equal(saveContentDepth('unsupported', storage), 'basic');
  assert.equal(loadContentDepth(storage), 'basic');
});

test('throttled progress save coalesces writes and can flush immediately', async () => {
  const writes = [];
  const saver = createThrottledSave((value) => writes.push(value), 20);
  saver.schedule(1);
  saver.schedule(2);
  saver.schedule(3);
  assert.deepEqual(writes, []);
  saver.flush();
  assert.deepEqual(writes, [3]);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(writes, [3]);
});
