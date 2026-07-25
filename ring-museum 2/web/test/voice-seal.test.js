import { describe, it, expect } from 'vitest';
import { VoiceSeal } from '../src/audio/voice-seal.js';

// buildTotem 是纯函数（不依赖麦克风/AudioContext），可直接单测：
// 音高 → 形状；节奏 → 外圈形状数量；音量 → 大小。
describe('VoiceSeal.buildTotem 声纹 → 孟菲斯几何图腾', () => {
  const seal = new VoiceSeal();
  const count = (svg, tag) => (svg.match(new RegExp(`<${tag}`, 'g')) || []).length;

  it('返回 100×100 viewBox 的 SVG，含撞色外框', () => {
    const svg = seal.buildTotem({ pitchNorm: 0.5, volume: 0.6, rhythm: 4 });
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox="0 0 100 100"');
    expect(count(svg, 'rect')).toBe(1); // 外框卡片
  });

  it('相同特征 → 完全相同的图腾（可复现，供 localStorage 留存）', () => {
    const feat = { pitchNorm: 0.42, volume: 0.7, rhythm: 5 };
    expect(seal.buildTotem(feat)).toBe(seal.buildTotem(feat));
  });

  it('节奏（起音次数）决定外圈形状数量：rhythm 个外圈 + 1 个中心', () => {
    const svg = seal.buildTotem({ pitchNorm: 0.9, volume: 0.5, rhythm: 6 });
    // pitchNorm=0.9 → star（polygon）；外圈 6 + 中心 1 = 7 个几何元素
    expect(count(svg, 'polygon') + count(svg, 'circle')).toBe(7);
    const svg2 = seal.buildTotem({ pitchNorm: 0.9, volume: 0.5, rhythm: 2 });
    expect(count(svg2, 'polygon') + count(svg2, 'circle')).toBe(3);
  });

  it('音高决定形状：低音 → 圆，高音 → 星', () => {
    const low = seal.buildTotem({ pitchNorm: 0, volume: 0.5, rhythm: 3 });
    const high = seal.buildTotem({ pitchNorm: 0.99, volume: 0.5, rhythm: 3 });
    expect(count(low, 'circle')).toBeGreaterThan(0);   // circle 外圈
    expect(count(high, 'polygon')).toBeGreaterThan(0); // star 外圈
    expect(low).not.toBe(high);
  });

  it('音量决定大小：音量越大，形状半径越大', () => {
    const small = seal.buildTotem({ pitchNorm: 0, volume: 0.1, rhythm: 3 });
    const big = seal.buildTotem({ pitchNorm: 0, volume: 1, rhythm: 3 });
    const rOf = (svg) => parseFloat(svg.match(/r="([\d.]+)"/)[1]);
    expect(rOf(big)).toBeGreaterThan(rOf(small));
  });
});
