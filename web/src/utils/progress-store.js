const PREFIX = 'interactimuse:progress:v1';

function storageOrNull(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage; } catch { return null; }
}

function read(key, fallback, storage) {
  const target = storageOrNull(storage);
  if (!target) return fallback;
  try {
    const value = JSON.parse(target.getItem(`${PREFIX}:${key}`));
    return value && typeof value === 'object' ? value : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value, storage) {
  const target = storageOrNull(storage);
  if (!target) return;
  try { target.setItem(`${PREFIX}:${key}`, JSON.stringify(value)); } catch { /* unavailable or full */ }
}

export function loadExploreProgress(artifactId, hotspotIds, storage) {
  const saved = read(`artifact:${artifactId}:hotspots`, {}, storage);
  const valid = new Set(['none', 'previewed', 'viewed', 'collected']);
  return new Map(hotspotIds.map((id) => [id, valid.has(saved[id]) ? saved[id] : 'none']));
}

export function saveExploreProgress(artifactId, progress, storage) {
  write(`artifact:${artifactId}:hotspots`, Object.fromEntries(progress), storage);
}

export function loadHoumuwuStoryProgress(storage) {
  const saved = read('story:houmuwu-ding', {}, storage);
  const target = storageOrNull(storage);
  const legacyCompleted = (() => {
    try { return target?.getItem('interactimuse:houmuwu-complete') === 'true'; } catch { return false; }
  })();
  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));
  const list = (value, max) => [...new Set(Array.isArray(value) ? value : [])]
    .map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= max);
  const connectionAnswers = Array.isArray(saved.connectionAnswers)
    ? saved.connectionAnswers.slice(0, 3).map((value) => clamp(value, 0, 2))
    : [];
  const hasEarlierProgress = Number(saved.chapter) > 0 || Number(saved.rotation) > 0
    || list(saved.inscriptionViewed, 3).length > 1 || list(saved.craftViewed, 3).length > 1
    || saved.completed === true || legacyCompleted;
  const oldChapter = clamp(saved.chapter, 0, 3);
  const chapter = saved.flowVersion === 2
    ? clamp(oldChapter, 0, 2)
    : oldChapter <= 1 ? oldChapter : oldChapter - 1;
  return {
    flowVersion: 2,
    connectionIndex: clamp(saved.connectionIndex, 0, 2),
    connectionAnswers,
    connectionCompleted: saved.connectionCompleted === true || hasEarlierProgress,
    chapter,
    rotation: clamp(saved.rotation, 0, 1),
    inscriptionIndex: clamp(saved.inscriptionIndex, 0, 3),
    inscriptionViewed: list(saved.inscriptionViewed, 3),
    craftIndex: clamp(saved.craftIndex, 0, 3),
    craftViewed: list(saved.craftViewed, 3),
    completed: saved.completed === true || legacyCompleted,
  };
}

export function saveHoumuwuStoryProgress(progress, storage) {
  write('story:houmuwu-ding', progress, storage);
  const target = storageOrNull(storage);
  try { target?.removeItem('interactimuse:houmuwu-complete'); } catch { /* legacy cleanup is best-effort */ }
}

export function loadContentDepth(storage) {
  const saved = read('settings:content-depth', {}, storage);
  return saved.value === 'research' ? 'research' : 'basic';
}

export function saveContentDepth(value, storage) {
  const depth = value === 'research' ? 'research' : 'basic';
  write('settings:content-depth', { value: depth }, storage);
  return depth;
}

export function createThrottledSave(writeValue, delay = 400) {
  let timer = null;
  let pending;
  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (pending === undefined) return;
    const value = pending;
    pending = undefined;
    writeValue(value);
  };
  return {
    schedule(value) {
      pending = value;
      if (timer !== null) return;
      timer = setTimeout(flush, delay);
    },
    flush,
  };
}
