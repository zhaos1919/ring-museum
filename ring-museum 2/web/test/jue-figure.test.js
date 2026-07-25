import { describe, it, expect } from 'vitest';
import { renderJue } from '../src/story/jue-figure.js';

describe('renderJue', () => {
  it('返回含三足与鋬分区的 svg 字符串', () => {
    const svg = renderJue();
    expect(svg).toContain('<svg');
    ['handle', 'foot-1', 'foot-2', 'foot-3'].forEach((id) => {
      expect(svg).toContain(`data-part="${id}"`);
    });
  });
});
