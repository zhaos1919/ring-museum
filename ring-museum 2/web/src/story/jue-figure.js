// 凤鸟纹爵占位矢量图（MVP）。各逆锈部位用带 data-part 的分区，便于 HUD 高亮 / 去锈。
// 锈蚀态由 CSS（.jue-svg 默认灰度）表现，复原后分区加 .restored 恢复撞色青铜。
// .jue-root 组用于整体「呼吸」缩放（祭礼之音）；guide-line 为「指尖引线」（三足归位）。
const INK = '#1a1a1a';

export function renderJue(accent = '#17a29b') {
  return `<svg viewBox="0 0 200 260" xmlns="http://www.w3.org/2000/svg" role="img" class="jue-svg">
    <!-- 指尖引线：从顶部「指尖」锚点牵向每只足，默认隐藏，逐足 .draw 画入 -->
    <g class="guide-lines" stroke="#f5a623" stroke-width="3" stroke-linecap="round" fill="none">
      <line class="guide-line" data-guide="foot-1" x1="100" y1="20" x2="72" y2="180"/>
      <line class="guide-line" data-guide="foot-2" x1="100" y1="20" x2="101" y2="182"/>
      <line class="guide-line" data-guide="foot-3" x1="100" y1="20" x2="128" y2="180"/>
    </g>
    <g class="jue-root">
      <g fill="${INK}" stroke="${accent}" stroke-width="4" stroke-linejoin="round">
        <!-- 流（前倾长嘴）、柱、腹：本体（腹参与「祭礼之音」逆锈，data-part=body） -->
        <path data-part="body" d="M70 60 h60 l-6 74 h-48 z"/>
        <path data-part="body" d="M124 60 q28 -14 32 -2 q-20 6 -28 14 z"/>
        <circle data-part="body" cx="90" cy="56" r="5"/>
        <circle data-part="body" cx="110" cy="56" r="5"/>
        <!-- 鋬（把手） -->
        <path data-part="handle" d="M70 80 q-28 4 -26 34 q2 18 22 14 l0 -12 q-10 0 -10 -10 q0 -12 14 -14 z"/>
        <!-- 三足 -->
        <path data-part="foot-1" d="M74 134 l-8 62 l10 0 l6 -58 z"/>
        <path data-part="foot-2" d="M96 136 l0 62 l10 0 l0 -62 z"/>
        <path data-part="foot-3" d="M122 134 l8 62 l-10 0 l-6 -58 z"/>
      </g>
    </g>
  </svg>`;
}
