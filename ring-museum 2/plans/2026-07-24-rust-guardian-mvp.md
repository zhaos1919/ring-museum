# 逆锈者·序章+三足归位 MVP 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 `ring-museum/web` 内新增一个独立游戏入口，跑通《逆锈者：凤鸟纹爵》序章教学 + 三足归位（手指点数训练）的核心闭环：凰对话 → 手指点数 → 三足逆锈复原 → 凰凝实度上升 + 凰羽奖励。

**Architecture:** 纯逻辑（逆锈状态机 `rust.js`、点数训练器 `trainer.js`、章节配置 `chapters.js`、爵矢量图 `jue-figure.js`）与展示层（HUD `hud.js`、控制器 `story-mode.js`）分离；所有输入经现有 EventBus 归一化事件驱动，复用现成的摄像头 `game_gesture`（one/two/three_fingers）。游戏页 `game.html` 独立入口，与现有 5 件展厅（`index.html`）并存，零侵入。

**Tech Stack:** Vite 5 + 原生 ES Module + GSAP + @mediapipe/tasks-vision（复用现有 `camera-source.js`）；新增 Vitest 作纯逻辑单测。

---

## File Structure

**新建：**
- `web/src/story/rust.js` — 逆锈进度 + 凰凝实度状态机（纯逻辑）
- `web/src/training/trainer.js` — 手指点数训练器（纯逻辑）
- `web/src/story/chapters.js` — 爵·序章+三足归位配置（纯数据）
- `web/src/story/jue-figure.js` — 凤鸟纹爵占位矢量图（含 data-part 分区）
- `web/src/story/hud.js` — 故事模式 HUD（凰对话/进度/凝实/凰羽，DOM）
- `web/src/story/story-mode.js` — 故事控制器（编排上述 + EventBus 订阅）
- `web/src/theme/story.css` — HUD 与爵分区样式（不改 memphis.css）
- `web/game.js` — 游戏页入口（实例化 StoryMode + 输入源 + 调试键）
- `web/game.html` — 游戏页 HTML
- `web/test/rust.test.js` `web/test/trainer.test.js` `web/test/chapters.test.js` `web/test/jue-figure.test.js` — 单测
- `web/vitest.config.js` — 测试配置

**修改：**
- `web/package.json` — 加 vitest devDep + `test` 脚本
- `web/vite.config.js` — 多页入口（index + game）
- `web/index.html` — 加「进入游戏」入口链接

**不在本计划（后续 plan）：** `beat`（节奏）、`pinch`（指尖引线）、凤纹重光（序列记忆）、祭礼之音、终章浴火、余音图腾、家长视图。

---

## Task 1: 引入 Vitest 测试工具

**Files:**
- Modify: `web/package.json`
- Create: `web/vitest.config.js`

- [ ] **Step 1: 加测试脚本与依赖声明**

修改 `web/package.json`，在 `scripts` 加 `"test"`，在 `devDependencies` 加 `vitest`：

```json
{
  "name": "ring-museum-web",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "devDependencies": {
    "vite": "^5.4.0",
    "vitest": "^2.1.0"
  },
  "dependencies": {
    "@mediapipe/tasks-vision": "^0.10.35",
    "gsap": "^3.12.5"
  }
}
```

- [ ] **Step 2: 建 vitest 配置（node 环境，纯逻辑测试）**

Create `web/vitest.config.js`:

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
```

- [ ] **Step 3: 安装依赖**

Run: `npm install`（在 `f:\code\ring\ring-museum\web` 目录）
Expected: 成功安装 vitest，无报错。

- [ ] **Step 4: 提交**

```bash
git add web/package.json web/vitest.config.js
git commit -m "chore: add vitest for pure-logic unit tests"
```

---

## Task 2: 逆锈状态机 rust.js

**Files:**
- Create: `web/src/story/rust.js`
- Test: `web/test/rust.test.js`

- [ ] **Step 1: 写失败测试**

Create `web/test/rust.test.js`:

```js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run test/rust.test.js`
Expected: FAIL —「Cannot find module '../src/story/rust.js'」

- [ ] **Step 3: 实现 rust.js**

Create `web/src/story/rust.js`:

```js
// 逆锈进度 + 凰凝实度状态机（纯逻辑，无 DOM）。
// 每个部位有锈蚀度 rust ∈ [0,1]，1=全锈，0=复原。
// 凰凝实度 solidity = 整体复原进度（0 虚影 → 1 浴火实体）。
export class RustState {
  constructor(partIds = []) {
    this.parts = new Map();
    partIds.forEach((id) => this.parts.set(id, 1));
    this._listeners = new Set();
  }

  onChange(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _emit() { const s = this.snapshot(); this._listeners.forEach((f) => f(s)); }

  // 复原某部位：amount 为本次去锈量（默认一次复原到 0）。
  restore(id, amount = 1) {
    if (!this.parts.has(id)) return false;
    const cur = this.parts.get(id);
    const next = Math.max(0, +(cur - amount).toFixed(4));
    if (next === cur) return false;
    this.parts.set(id, next);
    this._emit();
    return true;
  }

  rustOf(id) { return this.parts.get(id) ?? 1; }
  isRestored(id) { return (this.parts.get(id) ?? 1) <= 0; }

  // 整体复原进度 0..1
  progress() {
    if (this.parts.size === 0) return 0;
    let sum = 0;
    this.parts.forEach((v) => { sum += (1 - v); });
    return +(sum / this.parts.size).toFixed(4);
  }

  // 凰凝实度 = 整体复原进度
  solidity() { return this.progress(); }
  allRestored() { return [...this.parts.values()].every((v) => v <= 0); }

  snapshot() {
    return {
      parts: Object.fromEntries(this.parts),
      progress: this.progress(),
      solidity: this.solidity(),
      allRestored: this.allRestored(),
    };
  }

  reset() { this.parts.forEach((_, k) => this.parts.set(k, 1)); this._emit(); }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run test/rust.test.js`
Expected: PASS（5 个用例全绿）

- [ ] **Step 5: 提交**

```bash
git add web/src/story/rust.js web/test/rust.test.js
git commit -m "feat: rust state machine (progress + phoenix solidity)"
```

---

## Task 3: 手指点数训练器 trainer.js

**Files:**
- Create: `web/src/training/trainer.js`
- Test: `web/test/trainer.test.js`

- [ ] **Step 1: 写失败测试**

Create `web/test/trainer.test.js`:

```js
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

  it('凰羽：连击>=3 给 3 羽，1-2 给 2 羽，刚失误给 1 羽', () => {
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run test/trainer.test.js`
Expected: FAIL —「Cannot find module '../src/training/trainer.js'」

- [ ] **Step 3: 实现 trainer.js**

Create `web/src/training/trainer.js`:

```js
// 训练编排器（MVP：仅 B·手指点数）。纯逻辑，无 DOM。
// 把摄像头 game_gesture 的 gestureId 映射为手指数，判定是否等于目标数。
// 隐形自适应在 MVP 里以凰羽（连击）体现；更复杂的难度调节留后续 plan。
const FINGER_COUNT = { fist: 0, one_finger: 1, two_fingers: 2, three_fingers: 3, open_palm: 5 };

export function gestureToCount(gestureId) {
  const v = FINGER_COUNT[gestureId];
  return v === undefined ? null : v;
}

export class CountTrainer {
  constructor({ target = 3 } = {}) {
    this.target = target; // 当前要求的手指数
    this.streak = 0;      // 连续答对数
    this.total = 0;
    this.correct = 0;
  }

  setTarget(n) { this.target = n; }

  // 判定一次手势输入；无法识别则忽略（不计分）。
  judge(gestureId) {
    const value = gestureToCount(gestureId);
    if (value === null) return { value: null, correct: false, target: this.target, ignored: true };
    this.total += 1;
    const correct = value === this.target;
    if (correct) { this.correct += 1; this.streak += 1; } else { this.streak = 0; }
    return { value, correct, target: this.target };
  }

  accuracy() { return this.total ? +(this.correct / this.total).toFixed(3) : 0; }

  // 凰羽：连击>=3 给 3 羽；1-2 给 2 羽；刚失误（streak=0）给 1 羽。
  feathers() { return this.streak >= 3 ? 3 : this.streak >= 1 ? 2 : 1; }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run test/trainer.test.js`
Expected: PASS（全绿）

- [ ] **Step 5: 提交**

```bash
git add web/src/training/trainer.js web/test/trainer.test.js
git commit -m "feat: finger-count trainer with streak-based feathers"
```

---

## Task 4: 章节配置 chapters.js

**Files:**
- Create: `web/src/story/chapters.js`
- Test: `web/test/chapters.test.js`

- [ ] **Step 1: 写失败测试**

Create `web/test/chapters.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { JUE } from '../src/story/chapters.js';

describe('JUE 章节配置', () => {
  it('含鋬 + 三足共 4 个逆锈部位', () => {
    const ids = JUE.parts.map((p) => p.id);
    expect(ids).toEqual(['handle', 'foot-1', 'foot-2', 'foot-3']);
  });

  it('序章为 teaching，复原 handle', () => {
    const p = JUE.chapters[0];
    expect(p.type).toBe('teaching');
    expect(p.restorePart).toBe('handle');
    expect(p.lines.length).toBeGreaterThan(0);
  });

  it('三足归位为 count，目标 3，按序复原三足', () => {
    const t = JUE.chapters[1];
    expect(t.type).toBe('count');
    expect(t.target).toBe(3);
    expect(t.restoreOrder).toEqual(['foot-1', 'foot-2', 'foot-3']);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run test/chapters.test.js`
Expected: FAIL —「Cannot find module '../src/story/chapters.js'」

- [ ] **Step 3: 实现 chapters.js**

Create `web/src/story/chapters.js`:

```js
// 《逆锈者：凤鸟纹爵》章节配置（MVP：序章 + 三足归位）。纯数据，供控制器编排。
export const JUE = {
  id: 'phoenix-jue',
  name: '西周垂冠凤鸟纹爵',
  // 逆锈部位（MVP 只涉及鋬 + 三足；腹/柱/流后续阶段接入）
  parts: [
    { id: 'handle', name: '鋬（把手）' },
    { id: 'foot-1', name: '左足' },
    { id: 'foot-2', name: '中足' },
    { id: 'foot-3', name: '右足' },
  ],
  chapters: [
    {
      id: 'prologue',
      type: 'teaching',
      title: '凰的低语',
      lines: [
        '呜……是谁唤醒了我？我是栖于此爵的凰，如今只剩残魂。',
        '时光的锈潮让爵沉睡了。你，愿做逆锈的守护者吗？',
        '先看清这把手「鋬」——它是握住爵的地方。',
      ],
      restorePart: 'handle',       // 教学关：复原 handle 即过
      hint: '很好！鋬已逆锈重光。接下来，让我们让爵重新站起来。',
    },
    {
      id: 'tripod',
      type: 'count',
      title: '三足归位',
      question: '这只爵，靠几只足稳稳站立？伸出手指告诉我！',
      target: 3,
      restoreOrder: ['foot-1', 'foot-2', 'foot-3'], // 答对后依次点亮
      successLine: '三足归位！爵稳稳立住了，我的羽色也回来一分。',
      retryLine: '再数数看——爵有几只足呢？',
    },
  ],
};
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run test/chapters.test.js`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add web/src/story/chapters.js web/test/chapters.test.js
git commit -m "feat: jue chapter config (prologue + tripod)"
```

---

## Task 5: 爵占位矢量图 jue-figure.js

**Files:**
- Create: `web/src/story/jue-figure.js`
- Test: `web/test/jue-figure.test.js`

- [ ] **Step 1: 写失败测试**

Create `web/test/jue-figure.test.js`:

```js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run test/jue-figure.test.js`
Expected: FAIL —「Cannot find module '../src/story/jue-figure.js'」

- [ ] **Step 3: 实现 jue-figure.js**

Create `web/src/story/jue-figure.js`:

```js
// 凤鸟纹爵占位矢量图（MVP）。各逆锈部位用带 data-part 的分区，便于 HUD 高亮 / 去锈。
// 锈蚀态由 CSS（.jue-svg 默认灰度）表现，复原后分区加 .restored 恢复撞色青铜。
const INK = '#1a1a1a';

export function renderJue(accent = '#17a29b') {
  return `<svg viewBox="0 0 200 260" xmlns="http://www.w3.org/2000/svg" role="img" class="jue-svg">
    <g fill="${INK}" stroke="${accent}" stroke-width="4" stroke-linejoin="round">
      <!-- 流（前倾长嘴）、柱、腹：本体，MVP 不参与逆锈 -->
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
  </svg>`;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run test/jue-figure.test.js`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add web/src/story/jue-figure.js web/test/jue-figure.test.js
git commit -m "feat: placeholder jue vector figure with part zones"
```

---

## Task 6: 故事模式样式 story.css

**Files:**
- Create: `web/src/theme/story.css`

- [ ] **Step 1: 写样式**

Create `web/src/theme/story.css`:

```css
/* 《逆锈者》故事模式样式：独立于 memphis.css，game.html 同时引入两者。 */
.story-stage {
  position: relative; min-height: 100vh;
  display: grid; place-items: center;
  background: #12100f;
  overflow: hidden;
}

/* 爵展示区 */
#storyFigure { width: min(46vh, 360px); filter: drop-shadow(0 18px 24px rgba(0,0,0,.5)); }
#storyFigure .jue-svg { width: 100%; height: auto; }
/* 未复原分区：灰暗锈蚀（去饱和 + 压暗）；复原后恢复青铜撞色 */
.jue-svg [data-part] { filter: grayscale(1) brightness(.5); transition: filter .5s ease; }
.jue-svg [data-part].restored { filter: none; }
.jue-svg [data-part="body"] { filter: none; } /* 本体默认可见 */

/* HUD 覆盖层 */
.story-hud { position: fixed; inset: 0; pointer-events: none; z-index: 40; }
.hud-phoenix {
  position: absolute; top: 8%; left: 50%; transform: translateX(-50%);
  font-size: 64px; transition: opacity .5s ease, filter .5s ease;
}
.hud-bubble {
  position: absolute; top: 20%; left: 50%; transform: translateX(-50%);
  max-width: min(80vw, 560px); padding: 14px 20px;
  background: #fff; color: #1a1a1a; border: 3px solid #1a1a1a;
  border-radius: 14px; font-size: 20px; font-weight: 700; line-height: 1.5;
  box-shadow: 6px 6px 0 #e7402e;
}
.hud-meters {
  position: absolute; bottom: 6%; left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 10px;
}
.hud-progress { width: min(60vw, 420px); height: 16px; background: #2a2622; border: 2px solid #1a1a1a; border-radius: 999px; overflow: hidden; }
.hud-progress span { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, #f5a623, #17a29b); transition: width .5s ease; }
.hud-feathers { font-size: 24px; letter-spacing: 2px; }

/* 顶部入口链接（index.html 用） */
.game-entry {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 14px; margin-left: 12px;
  background: #e7402e; color: #fff; text-decoration: none;
  font-weight: 800; border: 2px solid #1a1a1a; border-radius: 10px;
  box-shadow: 3px 3px 0 #1a1a1a;
}
```

- [ ] **Step 2: 提交**

```bash
git add web/src/theme/story.css
git commit -m "feat: story-mode styles (jue rust zones + phoenix hud)"
```

---

## Task 7: HUD 组件 hud.js

**Files:**
- Create: `web/src/story/hud.js`

（HUD 为 DOM 组件，随后在浏览器端集成验证；此处不写 jsdom 单测。）

- [ ] **Step 1: 实现 hud.js**

Create `web/src/story/hud.js`:

```js
// 故事模式 HUD：凰对话气泡 + 逆锈进度条 + 凰凝实虚影 + 凰羽计数。DOM 层。
// 传入一个容器元素（#storyHud），mount 时注入内部结构。
export class StoryHud {
  constructor(root) {
    this.root = root;
    this.el = null;
    this.feathers = 0;
  }

  mount() {
    const wrap = document.createElement('div');
    wrap.className = 'story-hud';
    wrap.innerHTML = `
      <div class="hud-phoenix" id="hudPhoenix" style="opacity:.25">🐦‍🔥</div>
      <div class="hud-bubble" id="hudBubble"></div>
      <div class="hud-meters">
        <div class="hud-progress"><span id="hudProgressFill"></span></div>
        <div class="hud-feathers" id="hudFeathers"></div>
      </div>`;
    this.root.appendChild(wrap);
    this._wrap = wrap;
    this.el = {
      phoenix: wrap.querySelector('#hudPhoenix'),
      bubble: wrap.querySelector('#hudBubble'),
      fill: wrap.querySelector('#hudProgressFill'),
      feathers: wrap.querySelector('#hudFeathers'),
    };
  }

  say(text) { if (this.el) this.el.bubble.textContent = text; }
  setProgress(p) { if (this.el) this.el.fill.style.width = `${Math.round(p * 100)}%`; }

  // 凝实度 0→1：虚影(opacity .25, 去饱和) → 实体(opacity 1, 满饱和)
  setSolidity(s) {
    if (!this.el) return;
    this.el.phoenix.style.opacity = (0.25 + 0.75 * s).toFixed(2);
    this.el.phoenix.style.filter = `saturate(${Math.round(30 + s * 70)}%)`;
  }

  addFeathers(n) {
    this.feathers += n;
    if (this.el) this.el.feathers.textContent = '🪶'.repeat(Math.min(this.feathers, 9));
  }

  unmount() { this._wrap?.remove(); this.el = null; }
}
```

- [ ] **Step 2: 提交**

```bash
git add web/src/story/hud.js
git commit -m "feat: story HUD (phoenix bubble, progress, solidity, feathers)"
```

---

## Task 8: 故事控制器 story-mode.js

**Files:**
- Create: `web/src/story/story-mode.js`

- [ ] **Step 1: 实现 story-mode.js**

Create `web/src/story/story-mode.js`:

```js
// 故事控制器：编排 章节配置 + 逆锈状态机 + 点数训练器 + HUD，并订阅 EventBus 归一化事件。
// MVP 流程：序章教学（复原鋬）→ 三足归位（手指点数 → 依次点亮三足 → 凰凝实 + 凰羽）。
import { EventBus, GestureEvent } from '../input/event-bus.js';
import { RustState } from './rust.js';
import { CountTrainer } from '../training/trainer.js';
import { StoryHud } from './hud.js';
import { JUE } from './chapters.js';
import { renderJue } from './jue-figure.js';

export class StoryMode {
  constructor(root) {
    this.root = root;
    this.config = JUE;
    this.rust = new RustState(this.config.parts.map((p) => p.id));
    this.hud = new StoryHud(root.querySelector('#storyHud'));
    this.figure = root.querySelector('#storyFigure');
    this.chapterIdx = 0;
    this._offs = [];
    this._answered = false;
  }

  start() {
    this.figure.innerHTML = renderJue();
    this.hud.mount();
    this.rust.onChange((s) => {
      this.hud.setProgress(s.progress);
      this.hud.setSolidity(s.solidity);
      this._syncZones(s);
    });
    this._bind();
    this._enterChapter(0);
  }

  // 把状态机的部位锈蚀度同步到 svg 分区（复原→加 .restored）。
  _syncZones(s) {
    for (const [id, v] of Object.entries(s.parts)) {
      this.figure.querySelectorAll(`[data-part="${id}"]`).forEach((n) => {
        n.classList.toggle('restored', v <= 0);
      });
    }
  }

  _bind() {
    this._offs.push(EventBus.on(GestureEvent.GAME_GESTURE, (e) => this._onGesture(e.payload?.gestureId)));
  }

  _enterChapter(i) {
    this.chapterIdx = i;
    this._answered = false;
    const ch = this.config.chapters[i];
    if (!ch) { this.hud.say('爵已归位，凰即将浴火重生……（后续章节待续）'); return; }
    if (ch.type === 'teaching') this._playTeaching(ch);
    else if (ch.type === 'count') { this.trainer = new CountTrainer({ target: ch.target }); this.hud.say(ch.question); }
  }

  _playTeaching(ch) {
    let li = 0;
    const step = () => {
      this.hud.say(ch.lines[li]);
      li += 1;
      if (li < ch.lines.length) { this._timer = setTimeout(step, 2600); return; }
      this._timer = setTimeout(() => {
        this.rust.restore(ch.restorePart);
        this.hud.say(ch.hint);
        this._timer = setTimeout(() => this._enterChapter(this.chapterIdx + 1), 2200);
      }, 2600);
    };
    step();
  }

  _onGesture(gestureId) {
    const ch = this.config.chapters[this.chapterIdx];
    if (!ch || ch.type !== 'count' || this._answered) return;
    const r = this.trainer.judge(gestureId);
    if (r.ignored) return;
    if (r.correct) {
      this._answered = true;
      this.hud.addFeathers(this.trainer.feathers());
      // 依次点亮三足（视觉逐一，逻辑批量复原）
      ch.restoreOrder.forEach((part, k) => setTimeout(() => this.rust.restore(part), k * 420));
      this.hud.say(ch.successLine);
    } else {
      this.hud.say(`${ch.retryLine}（你比划的是 ${r.value}）`);
    }
  }

  stop() {
    this._offs.forEach((off) => off());
    this._offs = [];
    clearTimeout(this._timer);
    this.hud.unmount();
  }
}
```

- [ ] **Step 2: 提交**

```bash
git add web/src/story/story-mode.js
git commit -m "feat: story-mode controller wiring chapters/rust/trainer/hud"
```

---

## Task 9: 游戏入口 game.html + game.js

**Files:**
- Create: `web/game.html`
- Create: `web/game.js`

- [ ] **Step 1: 写 game.html**

Create `web/game.html`:

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>逆锈者：凤鸟纹爵</title>
  <link rel="stylesheet" href="/src/theme/memphis.css" />
  <link rel="stylesheet" href="/src/theme/story.css" />
</head>
<body>
  <main class="story-stage" id="storyStage">
    <div id="storyFigure"></div>
    <div id="storyHud"></div>

    <!-- 手势识别 HUD（摄像头画中画，复用现有 camera-source） -->
    <div class="gesture-hud" id="gestureHud">
      <div class="gesture-badge" id="gestureBadge">无手</div>
      <div class="gesture-cam">
        <video id="camVideo" playsinline muted></video>
        <canvas id="camCanvas"></canvas>
      </div>
    </div>
    <div class="mode-hint" id="modeHint" style="position:fixed;bottom:8px;right:12px">手势 · 摄像头</div>
  </main>
  <script type="module" src="/game.js"></script>
</body>
</html>
```

- [ ] **Step 2: 写 game.js（含无摄像头时的数字键调试）**

Create `web/game.js`:

```js
// 《逆锈者》游戏页入口：实例化 StoryMode + 输入源。
// 无摄像头时可用数字键 1/2/3 模拟手指点数（映射到 game_gesture），便于测试。
import { StoryMode } from './src/story/story-mode.js';
import { startPointerSource } from './src/input/pointer-source.js';
import { startCameraSource } from './src/input/camera-source.js';
import { EventBus, GestureEvent } from './src/input/event-bus.js';

const story = new StoryMode(document);
story.start();
window.story = story;

startPointerSource(document.querySelector('#storyStage'));
startCameraSource({
  video: document.querySelector('#camVideo'),
  canvas: document.querySelector('#camCanvas'),
  badge: document.querySelector('#gestureBadge'),
  status: document.querySelector('#modeHint'),
}).catch((err) => {
  console.warn('[逆锈者] 手势启动失败，可用数字键 1/2/3 测试：', err);
  document.querySelector('#modeHint').textContent = '手势不可用 · 键盘 1/2/3';
});

// 调试：数字键模拟点数手势
const KEY_GESTURE = { '1': 'one_finger', '2': 'two_fingers', '3': 'three_fingers' };
window.addEventListener('keydown', (e) => {
  const g = KEY_GESTURE[e.key];
  if (g) EventBus.emit(GestureEvent.GAME_GESTURE, { gestureId: g, label: g }, 'debug-key');
});
```

- [ ] **Step 3: 提交**

```bash
git add web/game.html web/game.js
git commit -m "feat: standalone game entry (game.html + game.js)"
```

---

## Task 10: 多页构建 + 展厅入口链接

**Files:**
- Modify: `web/vite.config.js`
- Modify: `web/index.html`

- [ ] **Step 1: vite 多页入口**

修改 `web/vite.config.js` 的 `build` 段，加 `rollupOptions.input`：

```js
import { defineConfig } from 'vite';
import { resolve } from 'path';

// 家庭本地场景：dev server 绑定 localhost，端口固定便于预览。
export default defineConfig({
  root: '.',
  server: {
    host: 'localhost',
    port: 5273,
    open: false,
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        game: resolve(__dirname, 'game.html'),
      },
    },
  },
});
```

- [ ] **Step 2: 展厅顶栏加游戏入口链接**

修改 `web/index.html`，在 `<div class="mode-hint" id="modeHint">…</div>` 之后插入入口链接（story.css 已定义 `.game-entry`），并在 `<head>` 引入 story.css：

```html
  <link rel="stylesheet" href="/src/theme/memphis.css" />
  <link rel="stylesheet" href="/src/theme/story.css" />
```

```html
    <div class="mode-hint" id="modeHint">手势 · 摄像头（待接入）</div>
    <a class="game-entry" href="/game.html">🛡️ 逆锈者：凤鸟纹爵</a>
```

- [ ] **Step 3: 提交**

```bash
git add web/vite.config.js web/index.html
git commit -m "feat: multi-page build + game entry link from gallery"
```

---

## Task 11: 端到端验证（浏览器）

**Files:** 无（验证任务）

- [ ] **Step 1: 全量单测通过**

Run: `npm test`（在 `web` 目录）
Expected: rust / trainer / chapters / jue-figure 四个测试文件全绿。

- [ ] **Step 2: 启动 dev server**

Run: `npm run dev`
Expected: 输出 `http://localhost:5273`。

- [ ] **Step 3: 打开游戏页手动核验**

浏览器打开 `http://localhost:5273/game.html`，确认：
- 序章：凰气泡依次显示 3 句台词；末尾【鋬】分区由灰暗转青铜（加 `.restored`），进度条 25%，凰虚影变亮一档。
- 进入三足归位：气泡显示「几只足…」；按数字键 `2` → 气泡提示数错、无复原；按 `3` → 三足依次点亮、进度条到 100%、凰凝实到实体、出现 🪶 凰羽。
- 控制台无报错。

- [ ] **Step 4: 展厅入口核验**

浏览器打开 `http://localhost:5273/`，确认顶栏出现红色「🛡️ 逆锈者：凤鸟纹爵」链接，点击跳转到游戏页；原 5 件文物展厅功能不受影响。

- [ ] **Step 5: 构建核验**

Run: `npm run build`
Expected: `dist/` 同时产出 `index.html` 与 `game.html`，无构建错误。

- [ ] **Step 6: 最终提交（如验证中有微调）**

```bash
git add -A
git commit -m "test: verify rust-guardian MVP prologue + tripod end-to-end"
```

---

## Self-Review 结论

- **Spec 覆盖（对照 STORY-DESIGN.md §9.1）**：`chapters.js`（序章+三足配置）✓、`rust.js`（逆锈进度+凝实度）✓、`hud.js`（凰对话/进度/凝实/凰羽）✓、`trainer.js`（B·手指点数）✓、复用 `game_gesture` 驱动三足 ✓、占位矢量爵 + 三足分区 ✓、独立入口与展厅并存 ✓。§9.1「不在本计划」项（beat/pinch/记忆/浴火/图腾/家长视图）均未纳入 ✓。
- **类型一致性**：`gestureId` 取值（one_finger/two_fingers/three_fingers/fist/open_palm）与 `camera-source.js` 实际派发一致；`EventBus.on/emit(type, payload, source)`、`GestureEvent.GAME_GESTURE`、`payload.gestureId` 与现有约定一致；`RustState.snapshot()` 字段（parts/progress/solidity/allRestored）在 HUD/控制器中调用一致。
- **无占位符**：每个代码步骤均含完整可运行代码与明确的运行命令/预期。
- **假设**：序章台词/爵纹样为占位文案与占位矢量图，待策展替换（STORY-DESIGN.md §10）；「三足」以一次正确点数（3）触发三足逐一点亮，符合计数训练语义。
