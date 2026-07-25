import { describe, it, expect } from 'vitest';
import { RustState } from '../src/story/rust.js';

describe('RustState', () => {
  it('初始全锈：progress/solidity 为 0，未复原', () => {
    const r = new RustState(['a', 'b']);
    expect(r.progress()).toBe(0);
    expect(r.solidity()).toBe(0);
    expect(r.isRestored('a')).toBe(false);
    expect(r.allRestored()).toBe(false);
  });

  it('复原一个部位：progress 按占比上升，该部位标记为已复原', () => {
    const r = new RustState(['a', 'b']);
    expect(r.restore('a')).toBe(true);
    expect(r.isRestored('a')).toBe(true);
    expect(r.progress()).toBe(0.5);
    expect(r.solidity()).toBe(0.5);
  });

  it('复原全部：allRestored 为 true，progress 为 1', () => {
    const r = new RustState(['a', 'b']);
    r.restore('a');
    r.restore('b');
    expect(r.allRestored()).toBe(true);
    expect(r.progress()).toBe(1);
  });

  it('onChange 在复原时回调 snapshot', () => {
    const r = new RustState(['a']);
    let snap = null;
    r.onChange((s) => { snap = s; });
    r.restore('a');
    expect(snap.progress).toBe(1);
    expect(snap.allRestored).toBe(true);
  });

  it('复原未知部位或已复原部位返回 false，不回调', () => {
    const r = new RustState(['a']);
    let calls = 0;
    r.onChange(() => { calls += 1; });
    expect(r.restore('x')).toBe(false);
    r.restore('a');
    expect(r.restore('a')).toBe(false);
    expect(calls).toBe(1);
  });
});
