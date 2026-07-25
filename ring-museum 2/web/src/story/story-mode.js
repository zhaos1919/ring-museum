// 故事控制器：编排 章节配置 + 逆锈状态机 + 点数训练器 + HUD，并订阅 EventBus 归一化事件。
// MVP 流程：序章教学（复原鋬）→ 三足归位（手指点数 → 依次点亮三足 → 蟠螭凝实 + 螭鳞）。
import { EventBus, GestureEvent } from '../input/event-bus.js';
import { RustState } from './rust.js';
import { CountTrainer } from '../training/trainer.js';
import { RhythmTrainer } from '../training/rhythm.js';
import { StoryHud } from './hud.js';
import { JUE } from './chapters.js';
import { renderJue } from './jue-figure.js';
import { playTone, unlockAudio } from '../audio/chime.js';
import { GRADE } from '../training/rhythm.js';
import { Curtain } from '../stage/curtain.js';
import { VoiceSeal } from '../audio/voice-seal.js';

// 蟠螭低吟示范音阶（五声近似，C5 D5 E5 G5），按拍点索引取音。
const DEMO_NOTES = [523.25, 587.33, 659.25, 783.99];
// 敲击反馈音：命中越准，音越亮。
const HIT_TONE = {
  [GRADE.PERFECT]: { freq: 880.0, dur: 0.32, type: 'sine' },
  [GRADE.GOOD]: { freq: 659.25, dur: 0.30, type: 'sine' },
  [GRADE.MISS]: { freq: 196.0, dur: 0.22, type: 'triangle' },
};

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
    this._timers = [];
    this._rhythmOpen = false;
    this._rhythmDone = false;
    this.curtain = null;
    this._pendingNext = null;
    this._awaitWave = false;
    this._teach = null;   // 序章互动教学态：{ moves, idx, done }
    this.seal = new VoiceSeal();   // 余音留声：声纹 → 孟菲斯几何图腾
    this._voiceOpen = false;       // 终章录音窗口是否开放
    this._recording = false;
    this._sealSvg = null;          // 当前/已留存的声纹图腾 SVG
  }

  start() {
    this.figure.innerHTML = renderJue();
    this.hud.mount();
    const curtainEl = this.root.querySelector('#gameCurtain');
    this.curtain = curtainEl ? new Curtain(curtainEl) : null;
    this.rust.onChange((s) => {
      this.hud.setProgress(s.progress);
      this.hud.setSolidity(s.solidity);
      this._syncZones(s);
    });
    this._bind();
    // 若曾留下声纹图腾，开局即贴回爵旁（永久签名）
    this._sealSvg = this._loadSeal();
    if (this._sealSvg) this._affixSeal(this._sealSvg, false);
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
    this._offs.push(EventBus.on(GestureEvent.GAME_GESTURE, (e) => {
      if (this._teach) this._onTeach('game_gesture', e.payload);
      else this._onGesture(e.payload?.gestureId);
    }));
    this._offs.push(EventBus.on(GestureEvent.ORBIT, (e) => { if (this._teach) this._onTeach('orbit', e.payload); }));
    this._offs.push(EventBus.on(GestureEvent.TILT, (e) => { if (this._teach) this._onTeach('tilt', e.payload); }));
    this._offs.push(EventBus.on(GestureEvent.BEAT, () => this._onBeat()));
    this._offs.push(EventBus.on(GestureEvent.WAVE, () => this._onWave()));
    this._offs.push(EventBus.on(GestureEvent.SEAL, () => { if (this._voiceOpen) this._doRecord(this.config.chapters[this.chapterIdx]); }));
  }

  _enterChapter(i) {
    this.chapterIdx = i;
    this._answered = false;
    const ch = this.config.chapters[i];
    if (!ch) { this._finishAll(); return; }
    if (ch.type === 'teaching') this._startTeaching(ch);
    else if (ch.type === 'count') { this.trainer = new CountTrainer({ target: ch.target }); this.hud.say(ch.question); }
    else if (ch.type === 'rhythm') this._startRhythm(ch);
    else if (ch.type === 'voiceprint') this._startVoiceprint(ch);
  }

  // 序章互动教学：短开场旁白 → 依次教三招（判定宽松，8s 超时自动放行）→ 复原鋬 + 知识 + 庆祝
  _startTeaching(ch) {
    this._teach = { moves: ch.moves || [], idx: 0, done: false, timer: null };
    let li = 0;
    const intro = () => {
      this.hud.say(ch.lines[li]);
      li += 1;
      if (li < ch.lines.length) { this._timers.push(setTimeout(intro, 2600)); return; }
      this._timers.push(setTimeout(() => this._promptMove(0), 2600));
    };
    intro();
  }

  _promptMove(i) {
    const t = this._teach;
    if (!t || t.done) return;
    t.idx = i;
    const move = t.moves[i];
    if (!move) { this._finishTeaching(this.config.chapters[this.chapterIdx]); return; }
    this.hud.say(move.prompt);
    // 8s 超时自动放行：温柔提示后进阶，绝不卡关
    clearTimeout(t.timer);
    t.timer = setTimeout(() => {
      if (!this._teach || this._teach.done || this._teach.idx !== i) return;
      this.hud.say('没关系，蟠螭先陪你做一遍——记住这个手感就好。');
      this._breath();
      playTone(659.25, 0.24);
      this._advanceMove();
    }, 8000);
    this._timers.push(t.timer);
  }

  _onTeach(evtType, payload) {
    const t = this._teach;
    if (!t || t.done) return;
    const move = t.moves[t.idx];
    if (!move || evtType !== move.event) return;
    if (move.gestureId && payload?.gestureId !== move.gestureId) return;
    // 命中：即时反馈（爵晃动 + 音 + okLine）→ 下一招
    clearTimeout(t.timer);
    this._breath();
    playTone(659.25, 0.24);
    this.hud.say(move.okLine);
    this._advanceMove();
  }

  _advanceMove() {
    const t = this._teach;
    if (!t || t.done) return;
    const next = t.idx + 1;
    if (next < t.moves.length) this._timers.push(setTimeout(() => this._promptMove(next), 1100));
    else this._timers.push(setTimeout(() => this._finishTeaching(this.config.chapters[this.chapterIdx]), 1100));
  }

  _finishTeaching(ch) {
    if (this._teach) this._teach.done = true;
    this._teach = null;
    this.rust.restore(ch.restorePart);   // 鋬 back.out 弹入（.restored + CSS）
    this.hud.celebrate('#17a29b');
    this.hud.say(ch.hint);
    if (ch.knowledge) this._timers.push(setTimeout(() => this.hud.sayKnowledge(ch.knowledge), 2200));
    this._timers.push(setTimeout(() => this._promptWave(this.chapterIdx + 1), ch.knowledge ? 5200 : 2200));
  }

  // 爵本体呼吸缩放（.jue-root 加 .breath 单次动画）
  _breath() {
    const root = this.figure.querySelector('.jue-root');
    if (!root) return;
    root.classList.remove('breath');
    void root.getBoundingClientRect();
    root.classList.add('breath');
  }

  _onGesture(gestureId) {
    const ch = this.config.chapters[this.chapterIdx];
    if (!ch || ch.type !== 'count' || this._answered) return;
    const r = this.trainer.judge(gestureId);
    if (r.ignored) return;
    if (r.correct) {
      this._answered = true;
      this.hud.addFeathers(this.trainer.feathers());
      this.hud.say(ch.successLine);
      // 逐足归位：指尖引线画入 → 足弹入实体 → 复原音（间隔 620ms）
      ch.restoreOrder.forEach((part, k) => {
        this._timers.push(setTimeout(() => this._lockFoot(part), k * 620));
      });
      // 三足归位后：知识 + 满版撞色庆祝 → 挥手过场
      const doneAt = ch.restoreOrder.length * 620 + 600;
      this._timers.push(setTimeout(() => {
        this.hud.celebrate('#f5a623');
        if (ch.knowledge) this.hud.sayKnowledge(ch.knowledge);
      }, doneAt));
      const advanceAt = doneAt + (ch.knowledge ? 3000 : 1200);
      this._timers.push(setTimeout(() => this._promptWave(this.chapterIdx + 1), advanceAt));
    } else {
      this.hud.say(`${ch.retryLine}（你比划的是 ${r.value}）`);
    }
  }

  // 单足归位：亮引线（画入）→ 足弹入实体（.locking）+ 复原 + 复原音
  _lockFoot(part) {
    const line = this.figure.querySelector(`.guide-line[data-guide="${part}"]`);
    if (line) { line.classList.remove('draw'); void line.getBoundingClientRect(); line.classList.add('draw'); }
    this._timers.push(setTimeout(() => {
      const nodes = this.figure.querySelectorAll(`[data-part="${part}"]`);
      nodes.forEach((n) => { n.classList.remove('locking'); void n.getBoundingClientRect(); n.classList.add('locking'); });
      this.rust.restore(part);
      playTone(523.25, 0.26);
    }, 300));
  }

  _startRhythm(ch) {
    this.rhythm = new RhythmTrainer({ pattern: ch.pattern });
    this._rhythmOpen = false;
    this._rhythmDone = false;
    this.hud.showBeats(ch.pattern.length);
    this.hud.say(ch.question);
    const DEMO_LEAD = 1200;  // 提示语停留后开始示范
    // 蟠螭低吟示范：逐拍闪烁 + 发声
    ch.pattern.forEach((offset, i) => {
      this._timers.push(setTimeout(() => {
        this.hud.pulseDemo(i);
        playTone(DEMO_NOTES[i % DEMO_NOTES.length], 0.4);
        this._breath();
        this.hud.dancePhoenix();
        this.hud.ripple();
      }, DEMO_LEAD + offset));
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
    const tone = HIT_TONE[r.grade];
    if (tone) playTone(tone.freq, tone.dur, { type: tone.type });
    this._breath();
    this.hud.dancePhoenix();
    this.hud.ripple();
    if (r.done) this._finishRhythm(this.config.chapters[this.chapterIdx]);
  }

  _finishRhythm(ch) {
    if (this._rhythmDone) return;
    this._rhythmDone = true;
    this._rhythmOpen = false;
    this.hud.addFeathers(this.rhythm.feathers());
    this.rust.restore(ch.restorePart);
    this.hud.celebrate('#e7402e');
    this.hud.say(this.rhythm.accuracy() >= 0.6 ? ch.successLine : ch.retryLine);
    if (ch.knowledge) this._timers.push(setTimeout(() => this.hud.sayKnowledge(ch.knowledge), 2400));
    this._timers.push(setTimeout(() => this._promptWave(this.chapterIdx + 1), ch.knowledge ? 5400 : 2600));
  }

  // 余音留声（终章）：念开场白 → 打开录音窗口，等待孩子对戒指说一句话。
  _startVoiceprint(ch) {
    let li = 0;
    const intro = () => {
      this.hud.say(ch.lines[li]);
      li += 1;
      if (li < ch.lines.length) { this._timers.push(setTimeout(intro, 2800)); return; }
      this._timers.push(setTimeout(() => {
        this._voiceOpen = true;
        this.hud.showRecorder({
          prompt: ch.prompt,
          label: ch.buttonLabel,
          onStart: () => this._doRecord(ch),
        });
      }, 2800));
    };
    intro();
  }

  // 录音 → 声纹特征 → 孟菲斯几何图腾；失败则以随机特征兜底刻章，绝不卡关。
  async _doRecord(ch) {
    if (this._recording || !this._voiceOpen) return;
    this._recording = true;
    unlockAudio();
    this.hud.setRecorderBusy(true);
    let feat;
    try {
      feat = await this.seal.record({ ms: ch.recordMs || 2600, onLevel: (v) => this.hud.setRecordLevel(v) });
    } catch (err) {
      feat = this._randomFeat();
      this.hud.say(ch.retryLine);
    }
    this._recording = false;
    this._voiceOpen = false;
    const svg = this.seal.buildTotem(feat);
    this._sealSvg = svg;
    this._saveSeal(feat);
    this.hud.hideRecorder();
    this._affixSeal(svg, true);        // 图腾弹入爵旁签名位
    this.hud.celebrate('#f5a623');
    this._breath();
    playTone(659.25, 0.5);
    if (!feat._fallback) this.hud.say(ch.successLine);
    if (ch.knowledge) this._timers.push(setTimeout(() => this.hud.sayKnowledge(ch.knowledge), 2400));
    this._timers.push(setTimeout(() => this._promptWave(this.chapterIdx + 1), ch.knowledge ? 5400 : 2600));
  }

  // 麦克风不可用时的兜底特征：随机但仍能生成一枚独特图腾。
  _randomFeat() {
    const r = Math.random();
    return { pitch: 90 + r * 240, volume: 0.4 + Math.random() * 0.5, rhythm: 2 + Math.floor(Math.random() * 5), pitchNorm: r, _fallback: true };
  }

  // 把声纹图腾贴到爵旁签名位；animate 时弹入（首次刻章）。
  _affixSeal(svg, animate) {
    const wrap = this.root.querySelector('#relicSeal');
    const totem = this.root.querySelector('#relicSealTotem');
    if (!wrap || !totem) return;
    totem.innerHTML = svg;
    wrap.hidden = false;
    if (animate) {
      wrap.classList.remove('pop');
      void wrap.getBoundingClientRect();
      wrap.classList.add('pop');
    }
  }

  _sealKey() { return 'nixiu:seal:' + this.config.id; }

  // 永久留存：声纹特征存 localStorage，下次进馆即可复现同一枚图腾。
  _saveSeal(feat) {
    try { localStorage.setItem(this._sealKey(), JSON.stringify(feat)); } catch (e) { /* 隐私/无痕模式忽略 */ }
  }

  _loadSeal() {
    try {
      const raw = localStorage.getItem(this._sealKey());
      if (!raw) return null;
      return this.seal.buildTotem(JSON.parse(raw));
    } catch (e) { return null; }
  }

  // 全部关卡通关：清爵呼吸 + 满版金色庆祝 → 弹出关卡总结卡片
  _finishAll() {
    this._breath();
    this.hud.celebrate('#f5a623');
    const end = this.config.ending || {};
    const items = this.config.chapters
      .filter((c) => c.recap)
      .map((c) => ({ title: c.title, recap: c.recap }));
    this._timers.push(setTimeout(() => {
      this.hud.showSummary({
        title: end.title || '逆锈成功',
        lead: end.lead || '',
        items,
        feathers: this.hud.feathers,
        outro: end.outro || '',
        sealSvg: this._sealSvg,
      });
    }, 700));
  }

  // 进入下一关前：蟠螭示意孩子挥手 → 挥手（或兜底超时）触发春风过场 → 幕布中点切换章节
  _promptWave(nextIdx) {
    this._pendingNext = nextIdx;
    this._awaitWave = true;
    const next = this.config.chapters[nextIdx];
    this.hud.say(next ? '挥挥手，我带你腾云而起，飞往下一处……' : '挥挥手，看我破锈腾跃、重焕真身！');
    this.hud.setWaveHint(true);
    // 兜底：数秒内无挥手则自动过场，避免卡关
    this._timers.push(setTimeout(() => this._transition(), 6000));
  }

  _onWave() {
    if (this._awaitWave) this._transition();
  }

  _transition() {
    if (!this._awaitWave) return;
    this._awaitWave = false;
    this.hud.setWaveHint(false);
    const nextIdx = this._pendingNext;
    const next = this.config.chapters[nextIdx];
    const reveal = () => this._enterChapter(nextIdx);
    if (this.curtain && !this.curtain.playing) {
      const el = this.root.querySelector('#gameCurtainTitle');
      if (el) el.textContent = next ? next.title : '蟠螭·重焕真身';
      const tl = this.curtain.play({ dir: 1, amplitude: 0.7, onReveal: reveal });
      if (!tl) reveal();
    } else {
      reveal();
    }
  }

  stop() {
    this._offs.forEach((off) => off());
    this._offs = [];
    this._timers.forEach((t) => clearTimeout(t));
    this._timers = [];
    this._teach = null;
    this._voiceOpen = false;
    this.hud.unmount();
  }
}
