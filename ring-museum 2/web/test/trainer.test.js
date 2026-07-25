import { describe, it, expect } from 'vitest';
import { CountTrainer, gestureToCount } from '../src/training/trainer.js';

describe('gestureToCount', () => {
  it('把摄像头手势 id 映射为手指数', () => {
    expect(gestureToCount('one_finger')).toBe(1);
    expect(gestureToCount('two_fingers')).toBe(2);
    expect(gestureToCount('three_fingers')).toBe(3);
    expect(gestureToCount('fist')).toBe(0);
    expect(gestureToCount('open_palm')).toBe(5);
    expect(gestureToCount('unknown')).toBe(null);
  });
});

describe('CountTrainer', () => {
  it('答对目标数：correct 为 true，streak 累加', () => {
    const t = new CountTrainer({ target: 3 });
    const r = t.judge('three_fingers');
    expect(r.correct).toBe(true);
    expect(r.value).toBe(3);
    expect(t.streak).toBe(1);
  });

  it('答错：correct 为 false，streak 归零', () => {
    const t = new CountTrainer({ target: 3 });
    t.judge('three_fingers');
    const r = t.judge('two_fingers');
    expect(r.correct).toBe(false);
    expect(t.streak).toBe(0);
  });

  it('无法识别的手势被忽略，不计入总数', () => {
    const t = new CountTrainer({ target: 3 });
    const r = t.judge('unknown');
    expect(r.ignored).toBe(true);
    expect(t.total).toBe(0);
  });

  it('螭鳞：连击>=3 给 3 鳞，1-2 给 2 鳞，刚失误给 1 鳞', () => {
    const t = new CountTrainer({ target: 2 });
    expect(t.feathers()).toBe(1);
    t.judge('two_fingers');
    expect(t.feathers()).toBe(2);
    t.judge('two_fingers'); t.judge('two_fingers');
    expect(t.feathers()).toBe(3);
    t.judge('one_finger');
    expect(t.feathers()).toBe(1);
  });
});
