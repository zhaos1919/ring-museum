# 祭礼之音·节奏（§9.2）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为《逆锈者：凤鸟纹爵》新增第三关「祭礼之音」——引入 `beat`（节奏敲击）归一化事件，孩子按凰鸣节拍用食指空中叩击，复原爵的腹部（礼器之魂）。

**Architecture:** 沿用既有输入抽象层（EventBus 归一化事件）。新增纯逻辑节奏判定器 `RhythmTrainer`（时间窗判定，可单测）；`camera-source.js` 出一路 `beat`（食指尖竖向速度过零检测）；`StoryMode` 编排「凰鸣示范→开放输入→逐拍判定→复原 body + 凰羽」线性接在三足关之后；HUD 增节奏点阵指示器。`Stage` 展示层零改动。

**Tech Stack:** Vite 5 + 原生 ES Module + MediaPipe HandLandmarker + Vitest。

**约束（本仓库现状）：**
- `f:\code\ring` 非 git 仓库 → 计划中的 `git commit` 步骤在本仓库不可执行；以 Vitest 单测 + 构建 + 浏览器端到端作为安全网。若需版本管理可在 `web/` 下单独 `git init`。
- 无「实现型」子代理、CodeReview 子代理需 git → 采用内联实现 + `GetProblems` 自检。

---

## File Structure

- **新建** `web/src/training/rhythm.js` —— 节奏判定器（时间窗 perfect/good/miss + 连击 + 凰羽），纯逻辑无 DOM。
- **新建** `web/test/rhythm.test.js` —— rhythm 单测。
- **修改** `web/src/input/event-bus.js` —— 登记 `BEAT` 常量 + 更新注释（顺带清理遗留音阶注释）。
- **修改** `web/src/input/camera-source.js` —— 新增「弹指鸣钟」食指尖速度过零 → `beat` 事件。
- **修改** `web/src/story/chapters.js` —— parts 追加 `body`；chapters 追加 `ritual`（rhythm 型）章节。
- **修改** `web/src/story/jue-figure.js` —— body 分区注释更新（参与逆锈）。
- **修改** `web/src/theme/story.css` —— body 参与锈蚀；新增节奏点阵样式。
- **修改** `web/src/story/hud.js` —— 节奏点阵：`showBeats/pulseDemo/pulseHit/clearBeats`。
- **修改** `web/src/story/story-mode.js` —— 订阅 `BEAT`；rhythm 章节编排；`_timer` → `_timers[]`。
- **修改** `web/test/chapters.test.js` —— 断言 ritual 章节形状。
- **修改** `web/game.js` —— 空格键 debug 触发 `beat`。

---

## Task 1: 节奏判定器 RhythmTrainer（纯逻辑 + TDD）

**Files:**
- Create: `web/src/training/rhythm.js`
- Test: `web/test/rhythm.test.js`

- [ ] **Step 1: 写失败测试**

```js
// web/test/rhythm.test.js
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

  it('全 perfect → 3 羽；正确率区间给 2/1 羽', () => {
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
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test -- rhythm`
Expected: FAIL（`rhythm.js` 不存在 / 无导出）

- [ ] **Step 3: 实现**

```js
// web/src/training/rhythm.js
// 节奏判定器（C·祭礼之音）。纯逻辑，无 DOM。
// pattern: 期望拍点相对起始(start)的毫秒偏移数组，如 [0, 600, 1200, 1800]。
// 每次 beat 顺序消费下一个拍点：|Δ|<=perfectMs→perfect；<=goodMs→good；否则 miss。
export const GRADE = { PERFECT: 'perfect', GOOD: 'good', MISS: 'miss' };

export class RhythmTrainer {
  constructor({ pattern = [0, 600, 1200, 1800], perfectMs = 160, goodMs = 320 } = {}) {
    this.pattern = pattern.slice();
    this.perfectMs = perfectMs;
    this.goodMs = goodMs;
    this.startAt = null;
    this.idx = 0;        // 下一个待判定拍点索引
    this.hits = 0;       // 命中数（perfect+good）
    this.perfects = 0;
    this.combo = 0;      // 连续命中
    this.results = [];
  }

  start(now) { this.startAt = now; this.idx = 0; }
  isComplete() { return this.idx >= this.pattern.length; }
  duration() { return this.pattern.length ? this.pattern[this.pattern.length - 1] : 0; }

  onBeat(now) {
    if (this.startAt === null || this.isComplete()) {
      return { grade: GRADE.MISS, ignored: true };
    }
    const expected = this.startAt + this.pattern[this.idx];
    const delta = now - expected;
    const ad = Math.abs(delta);
    let grade;
    if (ad <= this.perfectMs) { grade = GRADE.PERFECT; this.perfects++; this.hits++; this.combo++; }
    else if (ad <= this.goodMs) { grade = GRADE.GOOD; this.hits++; this.combo++; }
    else { grade = GRADE.MISS; this.combo = 0; }
    const r = { index: this.idx, delta: +delta.toFixed(1), grade, done: false };
    this.idx++;
    r.done = this.isComplete();
    this.results.push(r);
    return r;
  }

  accuracy() { return this.pattern.length ? +(this.hits / this.pattern.length).toFixed(3) : 0; }

  // 凰羽：全对 3 羽；命中率 >=0.6 给 2 羽；否则 1 羽（重在鼓励）。
  feathers() {
    const acc = this.accuracy();
    if (acc >= 0.99) return 3;
    if (acc >= 0.6) return 2;
    return 1;
  }
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test -- rhythm`
Expected: PASS（5 个测试全绿）

- [ ] **Step 5: 提交**（非 git 仓库则跳过）

```bash
git add web/src/training/rhythm.js web/test/rhythm.test.js
git commit -m "feat(story): add RhythmTrainer beat time-window judge"
```

---

## Task 2: EventBus 登记 BEAT 常量

**Files:**
- Modify: `web/src/input/event-bus.js`

- [ ] **Step 1: 在 GestureEvent 常量对象追加 BEAT**

在 `DUAL_GESTURE: 'dual_gesture',` 之后追加一行：

```js
  BEAT: 'beat',
```

- [ ] **Step 2: 更新顶部注释**

把注释块中 `game_gesture {gestureId,label}  玩法手势（宫商角徵羽 / 抓取）` 改为不含音阶占位、并补 beat 说明：

```
//   game_gesture {gestureId,label}  玩法手势（点数手指 / 抓取）
//   dual_gesture {gestureId,label}  双手复合手势（拍手等）
//   beat {t, strength}          节奏敲击：空中弹指鸣钟（节奏窗口判定）
```

- [ ] **Step 3: 自检**

Run: `GetProblems web/src/input/event-bus.js`
Expected: 无报错

- [ ] **Step 4: 提交**（非 git 仓库则跳过）

```bash
git add web/src/input/event-bus.js
git commit -m "feat(input): register BEAT normalized event"
```

---

## Task 3: chapters.js 追加 ritual 章节 + body 参与逆锈

**Files:**
- Modify: `web/src/story/chapters.js`
- Test: `web/test/chapters.test.js`

- [ ] **Step 1: 写失败测试**（追加到 chapters.test.js 末尾的 describe 内）

```js
  it('含 ritual 节奏章节，pattern 与 body 复原目标齐备', () => {
    const ritual = JUE.chapters.find((c) => c.id === 'ritual');
    expect(ritual).toBeTruthy();
    expect(ritual.type).toBe('rhythm');
    expect(Array.isArray(ritual.pattern)).toBe(true);
    expect(ritual.pattern.length).toBeGreaterThanOrEqual(3);
    expect(ritual.restorePart).toBe('body');
    expect(JUE.parts.some((p) => p.id === 'body')).toBe(true);
  });
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test -- chapters`
Expected: FAIL（找不到 ritual / body）

- [ ] **Step 3: parts 追加 body**

在 `parts` 数组 `{ id: 'foot-3', name: '右足' },` 之后追加：

```js
    { id: 'body', name: '腹（礼器之魂）' },
```

- [ ] **Step 4: chapters 追加 ritual 章节**

在 `tripod` 章节对象（以 `retryLine: '再数数看——爵有几只足呢？',` 结尾的 `}`）之后追加：

```js
    {
      id: 'ritual',
      type: 'rhythm',
      title: '祭礼之音',
      question: '爵是祭祀的礼器。先听凰鸣的节拍……',
      goLine: '到你了——用食指在空中「叩击」，跟上刚才的节拍！',
      pattern: [0, 600, 1200, 1800],  // 4 拍，相对起始 ms
      restorePart: 'body',
      successLine: '祭礼之音重现！礼器之魂苏醒，我的羽色又亮了一分。',
      retryLine: '节拍差一点点，但礼器之魂已被唤醒。',
    },
```

- [ ] **Step 5: 运行确认通过**

Run: `npm test -- chapters`
Expected: PASS

- [ ] **Step 6: 提交**（非 git 仓库则跳过）

```bash
git add web/src/story/chapters.js web/test/chapters.test.js
git commit -m "feat(story): add ritual rhythm chapter and body part"
```

---

## Task 4: jue-figure + story.css —— body 参与锈蚀

**Files:**
- Modify: `web/src/story/jue-figure.js`
- Modify: `web/src/theme/story.css`

- [ ] **Step 1: 更新 jue-figure body 注释**

把 `<!-- 流（前倾长嘴）、柱、腹：本体，MVP 不参与逆锈 -->` 改为：

```
      <!-- 流（前倾长嘴）、柱、腹：本体（腹参与「祭礼之音」逆锈，data-part=body） -->
```

（SVG 路径不变，body 分区已带 `data-part="body"`。）

- [ ] **Step 2: story.css 让 body 参与锈蚀**

删除 `.jue-svg [data-part="body"] { filter: none; } /* 本体默认可见 */` 这一行——删除后 body 会沿用第 13 行的默认灰度锈蚀，复原后加 `.restored` 恢复撞色。

- [ ] **Step 3: story.css 追加节奏点阵样式**

在 `.hud-feathers { ... }` 之后追加：

```css
/* 节奏点阵（祭礼之音） */
.hud-beats { display: flex; gap: 12px; }
.beat-dot {
  width: 18px; height: 18px; border-radius: 50%;
  background: #2a2622; border: 2px solid #1a1a1a;
  transition: transform .12s ease, background .12s ease;
}
.beat-dot.demo    { background: #17a29b; transform: scale(1.35); }
.beat-dot.perfect { background: #f5a623; transform: scale(1.4); }
.beat-dot.good    { background: #17a29b; transform: scale(1.2); }
.beat-dot.miss    { background: #e7402e; }
```

- [ ] **Step 4: 自检**

Run: `GetProblems web/src/story/jue-figure.js web/src/theme/story.css`
Expected: 无报错

- [ ] **Step 5: 提交**（非 git 仓库则跳过）

```bash
git add web/src/story/jue-figure.js web/src/theme/story.css
git commit -m "feat(story): body participates in rust; add beat-dot styles"
```

---

## Task 5: HUD 节奏点阵指示器

**Files:**
- Modify: `web/src/story/hud.js`

- [ ] **Step 1: mount 注入节奏点阵容器**

在 `mount()` 的模板字符串里，`<div class="hud-feathers" id="hudFeathers"></div>` 之后追加一行：

```html
        <div class="hud-beats" id="hudBeats"></div>
```

并在 `this.el = { ... }` 对象里追加：

```js
      beats: wrap.querySelector('#hudBeats'),
```

- [ ] **Step 2: 追加节奏点阵方法**

在 `addFeathers(n) { ... }` 之后、`unmount()` 之前追加：

```js
  // 渲染 count 个节奏点（初始暗）
  showBeats(count) {
    if (!this.el) return;
    this.el.beats.innerHTML = Array.from({ length: count }, () => '<span class="beat-dot"></span>').join('');
  }

  // 凰鸣示范：第 i 个点闪一下（demo 色），短暂后复原
  pulseDemo(i) {
    const dot = this.el?.beats.children[i];
    if (!dot) return;
    dot.classList.add('demo');
    setTimeout(() => dot.classList.remove('demo'), 260);
  }

  // 用户命中：按 grade 给第 i 个点上色（保留，作为成绩显示）
  pulseHit(i, grade) {
    const dot = this.el?.beats.children[i];
    if (!dot) return;
    dot.classList.remove('demo');
    dot.classList.add(grade);
  }

  clearBeats() { if (this.el) this.el.beats.innerHTML = ''; }
```

- [ ] **Step 3: 自检**

Run: `GetProblems web/src/story/hud.js`
Expected: 无报错

- [ ] **Step 4: 提交**（非 git 仓库则跳过）

```bash
git add web/src/story/hud.js
git commit -m "feat(story): HUD rhythm beat-dot indicator"
```

---

## Task 6: StoryMode 编排 rhythm 章节

**Files:**
- Modify: `web/src/story/story-mode.js`

- [ ] **Step 1: 引入 RhythmTrainer + 定时器数组**

顶部导入区，在 `import { CountTrainer } from '../training/trainer.js';` 之后追加：

```js
import { RhythmTrainer } from '../training/rhythm.js';
```

`constructor` 里把 `this._offs = [];` 之后追加：

```js
    this._timers = [];
    this._rhythmOpen = false;
    this._rhythmDone = false;
```

- [ ] **Step 2: _bind 订阅 BEAT**

把 `_bind()` 改为：

```js
  _bind() {
    this._offs.push(EventBus.on(GestureEvent.GAME_GESTURE, (e) => this._onGesture(e.payload?.gestureId)));
    this._offs.push(EventBus.on(GestureEvent.BEAT, () => this._onBeat()));
  }
```

- [ ] **Step 3: _enterChapter 支持 rhythm 分支**

把 `_enterChapter(i)` 中的分支行改为（追加 rhythm 分支）：

```js
    if (ch.type === 'teaching') this._playTeaching(ch);
    else if (ch.type === 'count') { this.trainer = new CountTrainer({ target: ch.target }); this.hud.say(ch.question); }
    else if (ch.type === 'rhythm') this._startRhythm(ch);
```

- [ ] **Step 4: _playTeaching 定时器改用 _timers**

把 `_playTeaching(ch)` 中三处 `this._timer = setTimeout(...)` 改为 `this._timers.push(setTimeout(...))`。改后：

```js
  _playTeaching(ch) {
    let li = 0;
    const step = () => {
      this.hud.say(ch.lines[li]);
      li += 1;
      if (li < ch.lines.length) { this._timers.push(setTimeout(step, 2600)); return; }
      this._timers.push(setTimeout(() => {
        this.rust.restore(ch.restorePart);
        this.hud.say(ch.hint);
        this._timers.push(setTimeout(() => this._enterChapter(this.chapterIdx + 1), 2200));
      }, 2600));
    };
    step();
  }
```

- [ ] **Step 5: 追加 rhythm 编排方法**

在 `_onGesture(gestureId) { ... }` 之后追加：

```js
  _startRhythm(ch) {
    this.rhythm = new RhythmTrainer({ pattern: ch.pattern });
    this._rhythmOpen = false;
    this._rhythmDone = false;
    this.hud.showBeats(ch.pattern.length);
    this.hud.say(ch.question);
    const DEMO_LEAD = 1200;  // 提示语停留后开始示范
    // 凰鸣示范：逐拍闪烁
    ch.pattern.forEach((offset, i) => {
      this._timers.push(setTimeout(() => this.hud.pulseDemo(i), DEMO_LEAD + offset));
    });
    // 示范结束 → 开放输入
    const demoEnd = DEMO_LEAD + ch.pattern[ch.pattern.length - 1] + 700;
    this._timers.push(setTimeout(() => {
      this.hud.showBeats(ch.pattern.length);  // 清空示范上色，重置点阵
      this._rhythmOpen = true;
      this.rhythm.start(performance.now());
      this.hud.say(ch.goLine);
    }, demoEnd));
    // 输入窗口兜底：整段时长后未敲满则以当前成绩结算
    this._timers.push(setTimeout(() => {
      if (!this._rhythmDone) this._finishRhythm(ch);
    }, demoEnd + this.rhythm.duration() + 2000));
  }

  _onBeat() {
    if (!this._rhythmOpen || !this.rhythm || this._rhythmDone) return;
    const r = this.rhythm.onBeat(performance.now());
    if (r.ignored) return;
    this.hud.pulseHit(r.index, r.grade);
    if (r.done) this._finishRhythm(this.config.chapters[this.chapterIdx]);
  }

  _finishRhythm(ch) {
    if (this._rhythmDone) return;
    this._rhythmDone = true;
    this._rhythmOpen = false;
    this.hud.addFeathers(this.rhythm.feathers());
    this.rust.restore(ch.restorePart);
    this.hud.say(this.rhythm.accuracy() >= 0.6 ? ch.successLine : ch.retryLine);
    this._timers.push(setTimeout(() => this._enterChapter(this.chapterIdx + 1), 2600));
  }
```

- [ ] **Step 6: stop 清理全部定时器**

把 `stop()` 改为：

```js
  stop() {
    this._offs.forEach((off) => off());
    this._offs = [];
    this._timers.forEach((t) => clearTimeout(t));
    this._timers = [];
    this.hud.unmount();
  }
```

- [ ] **Step 7: 自检**

Run: `GetProblems web/src/story/story-mode.js`
Expected: 无报错

- [ ] **Step 8: 提交**（非 git 仓库则跳过）

```bash
git add web/src/story/story-mode.js
git commit -m "feat(story): orchestrate ritual rhythm chapter"
```

---

## Task 7: camera-source 弹指鸣钟 → beat

**Files:**
- Modify: `web/src/input/camera-source.js`

- [ ] **Step 1: 顶部注释补 beat**

在静态手势注释块 `//   grab ... → 召唤部件` 之后、`// 双手复合手势` 之前追加：

```
//
// 节奏敲击（弹指鸣钟）：
//   beat {t, strength}  食指尖(lm[8]) 竖向速度过零：下探够快→待命，击底速度回落→触发一拍
```

- [ ] **Step 2: 循环内新增 beat 状态与阈值**

在 `let lastHandAngle = null;` 附近（识别循环状态区）追加：

```js
  // 弹指鸣钟：食指尖竖向速度过零 → BEAT
  let lastTipY = null;        // 上一帧食指尖 y（归一化）
  let lastTipT = 0;
  let tipVy = 0;              // 最近一帧竖向速度（归一化/s，向下为正）
  let beatArmed = false;      // 下探够快后待命
  let lastBeatAt = 0;
  const BEAT_ARM_SPEED = 0.9; // 下探速度阈值（归一化/s）
  const BEAT_COOLDOWN = 220;  // ms 去抖
```

- [ ] **Step 3: onHand 内加入 beat 检测（在 TILT emit 之后、swipeTrail 之前）**

在 `EventBus.emit(GestureEvent.TILT, { x: -(palm.x * 2 - 1), y: palm.y * 2 - 1 }, SOURCE);` 之后追加：

```js
    // 弹指鸣钟：食指尖竖向速度过零 → beat（与静态/挥手/环游并行，不 return）
    const tip = lm[8];
    if (lastTipY !== null) {
      const dtb = Math.max(1, now - lastTipT);
      const vy = (tip.y - lastTipY) / dtb * 1000;   // 归一化/s，向下为正
      if (vy > BEAT_ARM_SPEED) beatArmed = true;     // 快速下探 → 待命
      if (beatArmed && vy < 0.15 && now - lastBeatAt > BEAT_COOLDOWN) {
        beatArmed = false;
        lastBeatAt = now;
        const strength = Math.max(0.2, Math.min(1, Math.abs(tipVy) / 2.5));
        EventBus.emit(GestureEvent.BEAT, { t: now, strength }, SOURCE);
      }
      tipVy = vy;
    }
    lastTipY = tip.y;
    lastTipT = now;
```

- [ ] **Step 4: 手消失/双手时重置 tip 基准**

在 `loop()` 里每处 `lastHandAngle = null;`（共 3 处：双手分支、无手且 stable!=none 分支、else 无手分支）之后，同一语句块内追加：

```js
        lastTipY = null; beatArmed = false;
```

具体三处：
- `n >= 2` 分支：`lastHandAngle = null;` 之后追加。
- `else if (stable !== 'none')` 分支：`lastHandAngle = null;` 之后追加。
- 末尾 `else` 分支：`lastHandAngle = null;   // 无手：清空转动基准` 之后追加。

- [ ] **Step 5: 自检**

Run: `GetProblems web/src/input/camera-source.js`
Expected: 无报错

- [ ] **Step 6: 提交**（非 git 仓库则跳过）

```bash
git add web/src/input/camera-source.js
git commit -m "feat(input): camera air-tap fingertip -> beat event"
```

---

## Task 8: game.js 空格键 beat 调试 + 端到端验证

**Files:**
- Modify: `web/game.js`

- [ ] **Step 1: 空格键触发 beat**

把 `keydown` 监听器改为：

```js
window.addEventListener('keydown', (e) => {
  const g = KEY_GESTURE[e.key];
  if (g) EventBus.emit(GestureEvent.GAME_GESTURE, { gestureId: g, label: g }, 'debug-key');
  if (e.code === 'Space') {
    e.preventDefault();
    EventBus.emit(GestureEvent.BEAT, { t: performance.now(), strength: 0.8 }, 'debug-key');
  }
});
```

并把顶部注释「无摄像头时可用数字键 1/2/3…」补一句：`空格键模拟节奏敲击（beat）。`

- [ ] **Step 2: 跑全量单测**

Run: `npm test`
Expected: PASS（rust 5 + trainer 5 + chapters 4 + jue-figure 1 + rhythm 5 = 20）

- [ ] **Step 3: 构建**

Run: `npm run build`
Expected: 成功，`dist/` 同时产出 `index.html` 与 `game.html`

- [ ] **Step 4: 浏览器端到端验证**

Run: `npm run dev`，打开 `/game.html`：
1. 序章教学 → handle 复原（进度 1/5 = 20%）。
2. 三足归位：按 `3`（或摄像头三指）→ 三足点亮（进度 4/5 = 80%），得凰羽。
3. 祭礼之音：出现问句 → 点阵示范闪烁 → goLine「到你了」后，按空格 4 次跟拍 → 点阵按 grade 上色 → body 复原（进度 5/5 = 100%）→ 凰羽增加 → successLine。
4. `list_console_messages` 无报错。
5. 展厅入口 `/` 顶栏链接与原 5 件展厅不受影响。

- [ ] **Step 5: 提交**（非 git 仓库则跳过）

```bash
git add web/game.js
git commit -m "feat(game): space key debug beat + verify"
```

---

## Test Plan

- **单元（Vitest）**：`rhythm.test.js`（5）覆盖 perfect/good/miss 判定、完成态、凰羽、duration；`chapters.test.js` 新增 ritual 形状断言。全量目标 20 测试通过。
- **构建**：`npm run build` 多页产物完好。
- **端到端（浏览器）**：三关线性跑通（handle → 三足 → 祭礼之音），进度 0→100%，凰凝实度随进度提升，节奏点阵示范/命中反馈可见，控制台无报错，展厅并存不受影响。
- **降级**：无摄像头时空格键可完成节奏关（debug 路径）。

## Assumptions

- 节奏关线性接在三足关之后（当前 story-mode 为线性流；§3 的 Hub 自由选择结构留待后续 plan）。
- MVP 节奏示范为**视觉**点阵闪烁（无音频）；「凰鸣」音效与对戒指哼声/声波呼吸（⑩）留后续。
- 戒指 `0x0701` 空中敲击出 `beat` 的等价一路属戒指增强，后置（本 plan 只做摄像头一路 + debug 键）。
- body 从此参与逆锈，初始呈锈蚀灰度；不改动 `Stage` 与现有 5 件展厅。
