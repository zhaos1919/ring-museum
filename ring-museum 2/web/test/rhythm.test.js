import { describe, it, expect } from 'vitest';
import { RhythmTrainer, GRADE } from '../src/training/rhythm.js';

describe('RhythmTrainer', () => {
  it('正好落在拍点：perfect，索引前进', () => {
    const t = new RhythmTrainer({ pattern: [0, 500], perfectMs: 140, goodMs: 300 });
    t.start(1000);
    const r = t.onBeat(1000);
    expect(r.grade).toBe(GRADE.PERFECT);
    expect(r.index).toBe(0);
  });

  it('落在容差外但窗口内：good；偏差过大：miss 且连击归零', () => {
    const t = new RhythmTrainer({ pattern: [0, 500], perfectMs: 140, goodMs: 300 });
    t.start(1000);
    t.onBeat(1000);                 // perfect (第0拍)
    const good = t.onBeat(1000 + 500 + 200); // Δ200 → good (第1拍)
    expect(good.grade).toBe(GRADE.GOOD);
    const t2 = new RhythmTrainer({ pattern: [0], perfectMs: 140, goodMs: 300 });
    t2.start(0);
    const miss = t2.onBeat(999);    // Δ999 → miss
    expect(miss.grade).toBe(GRADE.MISS);
    expect(t2.combo).toBe(0);
  });

  it('敲满 pattern 后 isComplete，最后一拍 done=true', () => {
    const t = new RhythmTrainer({ pattern: [0, 400] });
    t.start(0);
    t.onBeat(0);
    const last = t.onBeat(400);
    expect(last.done).toBe(true);
    expect(t.isComplete()).toBe(true);
  });

  it('全 perfect → 3 羽；正确率满', () => {
    const t = new RhythmTrainer({ pattern: [0, 500] });
    t.start(0);
    t.onBeat(0); t.onBeat(500);
    expect(t.accuracy()).toBe(1);
    expect(t.feathers()).toBe(3);
  });

  it('duration 返回最后一个拍点偏移', () => {
    const t = new RhythmTrainer({ pattern: [0, 600, 1200] });
    expect(t.duration()).toBe(1200);
  });
});
