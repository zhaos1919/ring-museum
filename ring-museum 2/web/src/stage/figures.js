// 文物占位矢量图形（M1）。策展提供高清图 / 故宫 3D 模型后，
// 在 stage.js 里优先用 artifact.image / artifact.model 渲染，figure 作为回退。
// 统一以墨黑剪影 + 撞色描边呈现，契合孟菲斯「深色文物本体」策略。

const INK = '#1a1a1a';

function wrap(inner, accent) {
  return `<svg viewBox="0 0 200 260" xmlns="http://www.w3.org/2000/svg" role="img">
    <g fill="${INK}" stroke="${accent}" stroke-width="4" stroke-linejoin="round">
      ${inner}
    </g>
  </svg>`;
}

const FIGURES = {
  // 编钟：钟架 + 三口悬钟
  bells: (a) => wrap(`
    <rect x="24" y="40" width="152" height="14" rx="4"/>
    <rect x="30" y="54" width="12" height="150"/>
    <rect x="158" y="54" width="12" height="150"/>
    <rect x="24" y="200" width="152" height="16" rx="4"/>
    <path d="M62 60 h28 l6 46 q-20 14 -40 0 z"/>
    <path d="M92 60 h28 l6 54 q-20 14 -40 0 z"/>
    <path d="M122 60 h28 l6 62 q-20 14 -40 0 z"/>
  `, a.accent),

  // 鼎：两耳 + 深腹 + 三足
  ding: (a) => wrap(`
    <path d="M60 58 q-14 -22 4 -30 q10 -4 12 8"/>
    <path d="M140 58 q14 -22 -4 -30 q-10 -4 -12 8"/>
    <rect x="52" y="58" width="96" height="18"/>
    <path d="M56 76 h88 l-8 84 h-72 z"/>
    <rect x="60" y="160" width="14" height="46"/>
    <rect x="126" y="160" width="14" height="46"/>
    <rect x="93" y="160" width="14" height="52"/>
  `, a.accent),

  // 方尊：撇口 + 方腹 + 圈足（四角羊首示意）
  zun: (a) => wrap(`
    <path d="M50 56 h100 l-14 34 h-72 z"/>
    <rect x="66" y="90" width="68" height="70"/>
    <circle cx="66" cy="120" r="12"/>
    <circle cx="134" cy="120" r="12"/>
    <path d="M70 160 h60 l12 44 h-84 z"/>
  `, a.accent),

  // 方壶：立鹤 + 莲瓣盖 + 修长壶身
  hu: (a) => wrap(`
    <path d="M96 34 q10 -12 18 -2 q-6 4 -10 10 z"/>
    <rect x="92" y="44" width="10" height="16"/>
    <path d="M70 60 q30 -16 60 0 l-6 12 h-48 z"/>
    <path d="M74 72 h52 l-6 92 h-40 z"/>
    <path d="M80 164 h40 l10 44 h-60 z"/>
  `, a.accent),

  // 三彩马：昂首 + 鬃 + 身 + 四腿
  horse: (a) => wrap(`
    <path d="M120 60 q26 -18 30 6 q2 14 -12 18 l-6 -4 z"/>
    <path d="M128 54 q10 -14 4 -22 q-10 6 -12 18 z"/>
    <path d="M70 100 q30 -30 62 -18 q14 6 14 22 l-8 26 h-70 z"/>
    <rect x="66" y="150" width="12" height="46"/>
    <rect x="92" y="150" width="12" height="46"/>
    <rect x="120" y="150" width="12" height="46"/>
    <rect x="140" y="150" width="12" height="46"/>
    <path d="M64 96 q-14 4 -18 22 q10 -4 22 -8 z"/>
  `, a.accent),
};

export function renderFigure(artifact) {
  const fn = FIGURES[artifact.figure] || FIGURES.ding;
  return fn(artifact);
}
