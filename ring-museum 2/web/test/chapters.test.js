import { describe, it, expect } from 'vitest';
import { JUE } from '../src/story/chapters.js';

describe('JUE 章节配置', () => {
  it('含鋬 + 三足 + 腹共 5 个逆锈部位', () => {
    const ids = JUE.parts.map((p) => p.id);
    expect(ids).toEqual(['handle', 'foot-1', 'foot-2', 'foot-3', 'body']);
  });

  it('序章为 teaching，复原 handle', () => {
    const p = JUE.chapters[0];
    expect(p.type).toBe('teaching');
    expect(p.restorePart).toBe('handle');
    expect(p.lines.length).toBeGreaterThan(0);
  });

  it('序章含互动教学 moves（≥3），每招有 event 与 prompt', () => {
    const p = JUE.chapters[0];
    expect(Array.isArray(p.moves)).toBe(true);
    expect(p.moves.length).toBeGreaterThanOrEqual(3);
    p.moves.forEach((m) => {
      expect(typeof m.event).toBe('string');
      expect(typeof m.prompt).toBe('string');
      expect(m.prompt.length).toBeGreaterThan(0);
    });
  });

  it('三关均含文物小知识 knowledge', () => {
    ['prologue', 'tripod', 'ritual'].forEach((id) => {
      const ch = JUE.chapters.find((c) => c.id === id);
      expect(ch).toBeTruthy();
      expect(typeof ch.knowledge).toBe('string');
      expect(ch.knowledge.length).toBeGreaterThan(0);
    });
  });

  it('三关均含通关回顾 recap（供关卡总结用）', () => {
    ['prologue', 'tripod', 'ritual'].forEach((id) => {
      const ch = JUE.chapters.find((c) => c.id === id);
      expect(typeof ch.recap).toBe('string');
      expect(ch.recap.length).toBeGreaterThan(0);
    });
  });

  it('含通关总结 ending，title/lead/outro 齐备', () => {
    expect(JUE.ending).toBeTruthy();
    ['title', 'lead', 'outro'].forEach((k) => {
      expect(typeof JUE.ending[k]).toBe('string');
      expect(JUE.ending[k].length).toBeGreaterThan(0);
    });
  });

  it('三足归位为 count，目标 3，按序复原三足', () => {
    const t = JUE.chapters[1];
    expect(t.type).toBe('count');
    expect(t.target).toBe(3);
    expect(t.restoreOrder).toEqual(['foot-1', 'foot-2', 'foot-3']);
  });

  it('含 ritual 节奏章节，pattern 与 body 复原目标齐备', () => {
    const ritual = JUE.chapters.find((c) => c.id === 'ritual');
    expect(ritual).toBeTruthy();
    expect(ritual.type).toBe('rhythm');
    expect(Array.isArray(ritual.pattern)).toBe(true);
    expect(ritual.pattern.length).toBeGreaterThanOrEqual(3);
    expect(ritual.restorePart).toBe('body');
    expect(JUE.parts.some((p) => p.id === 'body')).toBe(true);
  });

  it('含 signature 声纹终章（voiceprint），录音提示/按钮/文案齐备', () => {
    const sig = JUE.chapters.find((c) => c.id === 'signature');
    expect(sig).toBeTruthy();
    expect(sig.type).toBe('voiceprint');
    expect(Array.isArray(sig.lines)).toBe(true);
    expect(sig.lines.length).toBeGreaterThan(0);
    ['prompt', 'buttonLabel', 'successLine', 'retryLine', 'recap', 'knowledge'].forEach((k) => {
      expect(typeof sig[k]).toBe('string');
      expect(sig[k].length).toBeGreaterThan(0);
    });
    expect(typeof sig.recordMs).toBe('number');
  });
});
