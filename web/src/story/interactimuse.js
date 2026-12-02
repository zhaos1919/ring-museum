import { EventBus, GestureEvent, AudioEvent } from '../input/event-bus.js';
import { JUE_HOTSPOTS } from '../data/jueHotspots.js';
import { VoiceSeal } from '../audio/voice-seal.js';
import { playChime, unlockChime } from '../audio/chime.js';

const CHAPTERS = [
  { n: '01', title: '看见 · 旋转', prompt: '张开手掌移动，或拖动鼠标，从不同方向观察凤鸟纹爵。' },
  { n: '02', title: '认识 · 结构与倒酒', prompt: '先让三足归位，再找到鋬和酒液流出的“流”。' },
  { n: '03', title: '声音 · 回响', prompt: '先用食指叩响祭礼节奏，再用智能指环留下声音。' },
  { n: '04', title: '总结 · 我的发现', prompt: '把观察、动作和声音连接成你的文物意义图谱。' },
];

const RHYTHM_INTERVAL_MS = 600;
const RHYTHM_DEBOUNCE_MS = 220;
const RHYTHM_PERFECT_WINDOW_MS = 180;
// 摄像头识别、DOM 事件和真实动作都会带来延迟；±450ms 保留节奏感，
// 同时避免部署环境下因设备性能差异频繁误判。
const RHYTHM_GOOD_WINDOW_MS = 450;

export function gradeRhythmInterval(intervalMs) {
  const intervalError = Math.abs(intervalMs - RHYTHM_INTERVAL_MS);
  return intervalError <= RHYTHM_PERFECT_WINDOW_MS
    ? 'perfect'
    : intervalError <= RHYTHM_GOOD_WINDOW_MS ? 'good' : 'miss';
}

export class InteractiMuseStory {
  constructor(doc, { stage, explore }) {
    this.doc = doc;
    this.stage = stage;
    this.explore = explore;
    this.viewer = null;
    this.active = false;
    this.chapter = 0;
    this.rotation = 0;
    this.found = new Set();
    this.pour = 0;
    this.pourComplete = false;
    this.tripodComplete = false;
    this.tripodCount = 0;
    this.structureStage = 'tripod';
    this._tripodFinishTimer = null;
    this.rhythmComplete = false;
    this.rhythmDemoRunning = false;
    this.rhythmOpen = false;
    this.rhythmIndex = 0;
    this.rhythmStartedAt = 0;
    this.rhythmLastBeatAt = 0;
    this.rhythmMisses = 0;
    this.rhythmNeedsRetry = false;
    this.rhythmConfirmed = false;
    this.rhythmMarks = ['', '', '', ''];
    this._rhythmTimers = [];
    this._pourAnimation = null;
    this.voiceSeal = new VoiceSeal();
    this.voice = this._loadSavedVoice();
    this.voiceCapturedThisRun = false;
    this.lastNdc = { x: 0, y: 0 };
    this._offs = [];
    this._grabDom();
    this._bind();
  }

  _grabDom() {
    this.el = {
      start: this.doc.querySelector('#museStart'),
      panel: this.doc.querySelector('#musePanel'),
      close: this.doc.querySelector('#museClose'),
      steps: [...this.doc.querySelectorAll('.muse-step')],
      kicker: this.doc.querySelector('#museKicker'),
      title: this.doc.querySelector('#museTitle'),
      prompt: this.doc.querySelector('#musePrompt'),
      body: this.doc.querySelector('#museBody'),
      progress: this.doc.querySelector('#museProgressFill'),
      prev: this.doc.querySelector('#musePrev'),
      next: this.doc.querySelector('#museNext'),
    };
  }

  _bind() {
    this.el.start?.addEventListener('click', () => this.start());
    this.el.close?.addEventListener('click', () => this.stop());
    this.el.prev?.addEventListener('click', () => this._previous());
    this._offs.push(EventBus.on(GestureEvent.CURSOR_MOVE, (e) => {
      this.lastNdc = { x: e.payload.ndcX, y: e.payload.ndcY };
    }));
    this._offs.push(EventBus.on(GestureEvent.CONFIRM, () => {
      if (this.active && this.chapter === 1) this.handlePick(this.lastNdc);
    }));
    this._offs.push(EventBus.on(GestureEvent.GAME_GESTURE, (e) => {
      if (this.active && this.chapter === 1 && !this.tripodComplete) {
        this._judgeTripod(e.payload?.gestureId);
      }
    }));
    this._offs.push(EventBus.on(GestureEvent.BEAT, (e) => this._onRhythmBeat(e.payload)));
    window.addEventListener('interactimuse:ring-recording', (e) => {
      if (this.voiceSeal.recording) return;
      this._applyVoice(e.detail, { automatic: true });
    });
    [GestureEvent.HAND_MOVE, GestureEvent.TWO_HAND_ROTATE, GestureEvent.MODEL_ROTATE]
      .forEach((type) => this._offs.push(EventBus.on(type, (e) => this._onMotion(type, e.payload))));
    this._offs.push(EventBus.on(GestureEvent.TILT, (e) => {
      if (!this.active || this.chapter !== 1 || this.found.size < 2) return;
      this._setPour(Math.max(0, Math.min(1, (e.payload.x + 0.2) / 0.85)));
    }));
  }

  setViewer(viewer, config) {
    this.viewer = viewer;
    this.config = config;
    const depth = this.doc.querySelector('#museDepth');
    if (depth) depth.hidden = true;
    const overall = this.doc.querySelector('#museOverall');
    if (overall) overall.hidden = true;
    if (this.el.start) this.el.start.hidden = !viewer;
  }

  clearViewer() {
    if (this.active) this.stop();
    this.viewer = null;
    this.config = null;
    if (this.el.start) this.el.start.hidden = true;
  }

  start() {
    if (!this.viewer) return;
    this.active = true;
    this.chapter = 0;
    this.rotation = 0;
    this.found.clear();
    this.pour = 0;
    this.pourComplete = false;
    this.tripodComplete = false;
    this.tripodCount = 0;
    this.structureStage = 'tripod';
    clearTimeout(this._tripodFinishTimer);
    this._tripodFinishTimer = null;
    this.rhythmComplete = false;
    this.rhythmDemoRunning = false;
    this.rhythmOpen = false;
    this.rhythmIndex = 0;
    this.rhythmStartedAt = 0;
    this.rhythmLastBeatAt = 0;
    this.rhythmMisses = 0;
    this.rhythmNeedsRetry = false;
    this.rhythmConfirmed = false;
    this.rhythmMarks = ['', '', '', ''];
    // 历史声音只用于留存，不得让新一轮探索提前满足完成条件。
    this.voice = null;
    this.voiceCapturedThisRun = false;
    this._clearRhythmTimers();
    this.explore.deactivate();
    this.doc.body.classList.add('muse-active');
    this.el.panel.hidden = false;
    this._render();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.doc.body.classList.remove('muse-active');
    this.el.panel.hidden = true;
    this.viewer?.clearHotspotHighlight();
    this.viewer?.setPourTilt?.(0);
    this.viewer?.setTripodHighlightCount?.(0);
    clearTimeout(this._tripodFinishTimer);
    this._tripodFinishTimer = null;
    this._clearRhythmTimers();
    if (this.viewer && this.config) this.explore.activate(this.viewer, this.config);
  }

  go(index) {
    if (!this.active || index < 0 || index >= CHAPTERS.length) return;
    clearTimeout(this._tripodFinishTimer);
    this._tripodFinishTimer = null;
    if (this.tripodCount >= 3) this.tripodComplete = true;
    this.viewer?.setTripodHighlightCount?.(0);
    this.chapter = index;
    this._clearRhythmTimers();
    this.rhythmDemoRunning = false;
    this.rhythmOpen = false;
    this.viewer?.clearHotspotHighlight();
    this.viewer?.setPourTilt?.(0);
    if (index === 1) this.viewer?.preparePourView?.();
    this._render();
  }

  allowsModelMotion() {
    return this.active && this.chapter === 0;
  }

  _previous() {
    if (!this.active) return;
    if (this.chapter === 1 && this.structureStage === 'parts') {
      this.structureStage = 'tripod';
      this.viewer?.clearHotspotHighlight();
      this.viewer?.setPourTilt?.(0);
      this._render();
      this._message('三足归位已经完成，你可以再次查看三足，或继续下一阶段。');
      return;
    }
    this.go(this.chapter - 1);
  }

  _next() {
    if (!this.active) return;
    if (this.chapter === 1 && this.structureStage === 'tripod') {
      if (!this.tripodComplete) return;
      this.structureStage = 'parts';
      this.viewer?.setTripodHighlightCount?.(0);
      this._render();
      this._message('接下来认识用于执持的鋬，再找到酒液流出的“流”。');
      return;
    }
    this.go(this.chapter + 1);
  }

  _onMotion(type, payload) {
    if (!this.active) return;
    if (this.chapter === 0) {
      const delta = type === GestureEvent.HAND_MOVE
        ? Math.abs(payload.dx || 0) + Math.abs(payload.dy || 0)
        : Math.abs(payload.delta || payload.dy || 0);
      this.rotation = Math.min(1, this.rotation + delta * 0.45);
      this._updateProgress();
      if (this.rotation >= 0.7) this.el.next.disabled = false;
    }
  }

  handlePick(ndc) {
    if (!this.active || this.chapter !== 1 || !this.viewer) return false;
    const hit = this.viewer.pick(ndc);
    if (!hit) return false;
    const id = hit.targetId;
    const wanted = this.found.has('handle') ? 'part_spout' : 'part_handle';
    if (id !== wanted) {
      this._message(this.found.has('handle') ? '再找找向前伸出的槽形“流”。' : '先找侧面的半环形把手——鋬。');
      return true;
    }
    const key = id === 'part_handle' ? 'handle' : 'spout';
    this._selectPart(key);
    return true;
  }

  _selectPart(key) {
    if (!this.tripodComplete) {
      this._message('先伸出三根手指，让爵的三足稳稳归位。');
      return;
    }
    const expected = this.found.has('handle') ? 'spout' : 'handle';
    if (key !== expected) {
      this._message(expected === 'handle' ? '请先认识用于执持的鋬。' : '鋬已经找到，接着认识酒液流出的“流”。');
      return;
    }
    this.found.add(key);
    const hotspot = JUE_HOTSPOTS.hotspots.find((h) => h.id === key);
    if (hotspot) this.viewer.showHotspotHighlight(hotspot, 'detail');
    this._message(key === 'handle'
      ? '找到了鋬！它是侧面的半环形把手。接着寻找向前伸出的“流”。'
      : '找到了流！现在用倾掌手势或下方控制条模拟倒酒。');
    this._renderChapterBody();
  }

  _setPour(value, completed = false) {
    this.pour = value;
    if (completed || value >= 0.62) this.pourComplete = true;
    this.viewer?.setPourTilt?.(value);
    const slider = this.doc.querySelector('#musePour');
    if (slider && Math.abs(Number(slider.value) / 100 - value) > 0.02) slider.value = String(Math.round(value * 100));
    const liquid = this.doc.querySelector('#museLiquid');
    liquid?.classList.toggle('is-flowing', value > 0.32);
    if (this.pourComplete) {
      this.el.next.disabled = false;
      this._message('倒酒成功！酒液从“流”中倾出，这正是它的结构与用途之间的联系。');
    }
    this._updateProgress();
  }

  _autoPour() {
    if (this._pourAnimation || this.pourComplete) return;
    const button = this.doc.querySelector('#musePourAction');
    if (button) { button.disabled = true; button.textContent = '正在平稳倾倒…'; }
    const startedAt = performance.now();
    const duration = 1800;
    const step = (now) => {
      const t = Math.min(1, (now - startedAt) / duration);
      // 缓入缓出，一键模式使用 82% 倾角，既明显出流又不会翻倒。
      const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      this._setPour(eased * 0.82);
      if (t < 1) {
        this._pourAnimation = requestAnimationFrame(step);
      } else {
        this._pourAnimation = null;
        this._setPour(0.82, true);
        if (button) { button.textContent = '✓ 倒酒完成'; button.disabled = true; }
      }
    };
    this._pourAnimation = requestAnimationFrame(step);
  }

  _judgeTripod(gestureId) {
    const counts = { one_finger: 1, two_fingers: 2, three_fingers: 3 };
    const recognized = counts[gestureId];
    if (!recognized) return;
    const expected = this.tripodCount + 1;
    if (recognized !== expected) {
      if (recognized > expected) {
        this._message(this.tripodCount === 0
          ? '请从一根手指开始：先唤醒第一只足。'
          : `不能跳过第 ${expected} 只足，请先伸出 ${expected} 根手指。`);
      } else {
        this._message(`前 ${this.tripodCount} 只足已经亮起，请增加到 ${expected} 根手指。`);
      }
      return;
    }
    this.tripodCount = recognized;
    this.viewer?.setTripodHighlightCount?.(this.tripodCount);
    playChime([0, 523.25, 587.33, 659.25][this.tripodCount], 0.28);
    this._message(this.tripodCount < 3
      ? `第 ${this.tripodCount} 只足亮起来了，再增加一根手指。`
      : '三只足都亮起来了，爵已经稳稳站住！');
    this._renderChapterBody();
    this._updateProgress();
    if (this.tripodCount === 3 && !this._tripodFinishTimer) {
      this._tripodFinishTimer = setTimeout(() => {
        this._tripodFinishTimer = null;
        this.tripodComplete = true;
        this.viewer?.setTripodHighlightCount?.(0);
        this._render();
        this._message('三足归位完成！点击“下一章”后，再认识用于执持的鋬和倾酒的流。');
      }, 850);
    }
  }

  _clearRhythmTimers() {
    this._rhythmTimers.forEach((timer) => clearTimeout(timer));
    this._rhythmTimers = [];
  }

  _startRhythmDemo() {
    if (this.rhythmDemoRunning || this.rhythmComplete) return;
    unlockChime();
    this._clearRhythmTimers();
    this.rhythmDemoRunning = true;
    this.rhythmOpen = false;
    this.rhythmIndex = 0;
    this.rhythmStartedAt = 0;
    this.rhythmLastBeatAt = 0;
    this.rhythmMisses = 0;
    this.rhythmNeedsRetry = false;
    this.rhythmConfirmed = false;
    this.rhythmMarks = ['', '', '', ''];
    this._message('先听四下祭礼编钟，再用食指向下叩击模仿。');
    this._renderChapterBody();
    const notes = [523.25, 587.33, 659.25, 783.99];
    notes.forEach((note, index) => {
      this._rhythmTimers.push(setTimeout(() => {
        this.rhythmMarks[index] = 'demo';
        playChime(note, 0.36);
        this._renderChapterBody();
      }, 450 + index * 600));
    });
    this._rhythmTimers.push(setTimeout(() => {
      this.rhythmDemoRunning = false;
      this.rhythmOpen = true;
      this.rhythmMarks = ['', '', '', ''];
      this._message('轮到你了：食指向下叩击四次。也可以点击“叩击”或按空格键。');
      this._renderChapterBody();
    }, 3050));
  }

  _onRhythmBeat(payload = {}) {
    if (!this.active || this.chapter !== 2 || !this.rhythmOpen || this.rhythmComplete) return;
    const now = payload.t || performance.now();
    // 摄像头可能在一次下压动作中发出相邻事件，避免被误算成多拍。
    if (this.rhythmLastBeatAt && now - this.rhythmLastBeatAt < RHYTHM_DEBOUNCE_MS) return;

    let grade = 'perfect';
    if (this.rhythmIndex === 0) {
      this.rhythmStartedAt = now;
    } else {
      // 每一下只和前一下比较，避免早期误差在后续拍点中持续累积。
      grade = gradeRhythmInterval(now - this.rhythmLastBeatAt);
    }
    this.rhythmLastBeatAt = now;
    if (grade === 'miss') this.rhythmMisses += 1;
    this.rhythmMarks[this.rhythmIndex] = grade;
    playChime(grade === 'perfect' ? 880 : grade === 'good' ? 659.25 : 220, 0.28);
    this.rhythmIndex += 1;
    if (this.rhythmIndex >= 4) {
      this.rhythmOpen = false;
      if (this.rhythmMisses > 0) {
        this.rhythmNeedsRetry = true;
        this._message('这次有拍点没有对齐。不会自动进入下一环节，请重新听一次再试。');
      } else {
        this.rhythmComplete = true;
        this._message('四拍节奏完成！确认后再进入声音录制。');
      }
    }
    this._renderChapterBody();
    this._updateProgress();
  }

  async _record() {
    const button = this.doc.querySelector('#museRecord');
    const meter = this.doc.querySelector('#museMeterFill');
    if (!button || this.voiceSeal.recording) return;
    button.disabled = true;
    button.textContent = this.voiceSeal.ringConnected ? '请长按戒指录音，松开后等待…' : '正在聆听…';
    EventBus.emit(AudioEvent.RECORDING_STARTED, {}, 'interactimuse');
    try {
      const voice = await this.voiceSeal.record({
        ms: 3600,
        onLevel: (level) => { if (meter) meter.style.width = `${level * 100}%`; },
      });
      this._applyVoice(voice);
    } catch (err) {
      this._message(`录音暂时不可用：${err.message}`);
    } finally {
      EventBus.emit(AudioEvent.RECORDING_ENDED, {}, 'interactimuse');
      button.disabled = false;
      button.textContent = '重新录音';
    }
  }

  _applyVoice(voice, { automatic = false } = {}) {
    if (!voice) return;
    // 指环后台录音只在当前确实进入录音步骤后接收，避免提前完成章节。
    if (automatic && (!this.active || this.chapter !== 2 || !this.rhythmConfirmed)) return;
    this.voice = voice;
    this.voiceCapturedThisRun = true;
    localStorage.setItem('interactimuse:jue-voice', JSON.stringify({
      pitch: voice.pitch,
      volume: voice.volume,
      rhythm: voice.rhythm,
      pitchNorm: voice.pitchNorm,
    }));
    if (!this.active || this.chapter !== 2 || !this.rhythmConfirmed) return;

    const totem = this.voiceSeal.buildTotem(voice);
    const totemEl = this.doc.querySelector('#museTotem');
    if (totemEl) totemEl.innerHTML = totem;
    const audio = this.doc.querySelector('#musePlayback');
    if (audio && voice.audioUrl) {
      audio.src = voice.audioUrl;
      audio.hidden = false;
      audio.addEventListener('play', () => EventBus.emit(AudioEvent.PLAYBACK_STARTED, {}, 'interactimuse'));
      audio.addEventListener('ended', () => EventBus.emit(AudioEvent.PLAYBACK_ENDED, {}, 'interactimuse'));
      audio.addEventListener('pause', () => EventBus.emit(AudioEvent.PLAYBACK_ENDED, {}, 'interactimuse'));
    }
    this._message(automatic
      ? '收到指环刚刚保存的声音，声音图腾已生成。'
      : voice.source === 'ring'
        ? '指环已经记住了你的声音。'
        : '已使用浏览器麦克风完成录音；连接指环后会自动优先使用指环。');
    this.el.next.disabled = false;
    const button = this.doc.querySelector('#museRecord');
    if (button && automatic) button.textContent = '重新录音';
  }

  _render() {
    const chapter = CHAPTERS[this.chapter];
    this.el.steps.forEach((step, i) => step.classList.toggle('is-active', i === this.chapter));
    this.el.kicker.textContent = `${chapter.n} / 04 · InteractiMuse`;
    this.el.title.textContent = chapter.title;
    this.el.prompt.textContent = chapter.prompt;
    this.el.prev.disabled = this.chapter === 0;
    this.el.next.textContent = this.chapter === 3 ? '完成探索' : '下一章';
    this.el.next.disabled = this.chapter === 0
      ? this.rotation < 0.7
      : this.chapter === 1
        ? this.structureStage === 'tripod' ? !this.tripodComplete : !this.pourComplete
        : this.chapter === 2
          ? !this.rhythmConfirmed || !this.voiceCapturedThisRun
          : false;
    if (this.chapter === 3) {
      this.el.next.onclick = () => this.stop();
    } else {
      this.el.next.onclick = () => this._next();
    }
    this._renderChapterBody();
    this._updateProgress();
  }

  _renderChapterBody() {
    if (this.chapter === 0) {
      this.el.body.innerHTML = `<div class="muse-discovery"><b>观察任务</b><span>从侧面找到鋬，从前方找到流，并观察支撑器身的三足。</span></div>`;
    } else if (this.chapter === 1) {
      if (this.structureStage === 'tripod') {
        this.el.body.innerHTML = `
          <div class="muse-mini-task">
            <b>三足归位</b>
            <span>${this.tripodComplete ? '三只足已经全部归位。点击下方“下一章”继续认识鋬和流。' : '观察爵的底部，依次增加举起的手指。'}</span>
            <div class="muse-count-figure" aria-label="已点亮 ${this.tripodCount} 只足">
              ${[1, 2, 3].map((n) => `<i class="${this.tripodCount >= n ? 'active' : ''}"><em>${n}</em></i>`).join('')}
            </div>
            <button type="button" class="muse-task-action" id="museTripod">${this.tripodComplete ? '✓ 三足归位完成' : this.tripodCount < 3 ? `点亮第 ${this.tripodCount + 1} 只足` : '三足正在归位…'}</button>
            <small>依次伸出一指、二指、三指　·　鼠标点击逐只点亮　·　键盘 1 / 2 / 3</small>
          </div>`;
        const tripodButton = this.doc.querySelector('#museTripod');
        if (tripodButton) {
          tripodButton.disabled = this.tripodCount >= 3 || this.tripodComplete;
          tripodButton.addEventListener('click', () => {
            const gesture = ['', 'one_finger', 'two_fingers', 'three_fingers'][Math.min(3, this.tripodCount + 1)];
            this._judgeTripod(gesture);
          });
        }
        return;
      }
      const handleDone = this.found.has('handle');
      const spoutDone = this.found.has('spout');
      this.el.body.innerHTML = `
        <div class="muse-parts">
          <button type="button" data-muse-part="handle" class="${handleDone ? 'done' : ''}">① 鋬 · 执持</button>
          <button type="button" data-muse-part="spout" class="${spoutDone ? 'done' : ''}">② 流 · 倾注</button>
        </div>
        ${handleDone && spoutDone ? `
          <button type="button" class="muse-pour-action" id="musePourAction">${this.pourComplete ? '✓ 倒酒完成' : '点击开始倒酒'}</button>
          <label class="muse-pour-label" for="musePour">也可以倾掌，或拖动控制条</label>
          <input id="musePour" class="muse-pour" type="range" min="0" max="100" value="${Math.round(this.pour * 100)}" />
          <div class="muse-liquid" id="museLiquid"><span></span>酒液从“流”中倾出</div>
        ` : `<p class="muse-tip">${handleDone ? '很好，现在找到向前伸出的“流”。' : '用食指停留并握拳确认，或直接点击模型上的鋬。'}</p>`}`;
      this.doc.querySelector('#musePour')?.addEventListener('input', (e) => this._setPour(Number(e.target.value) / 100));
      this.doc.querySelector('#musePourAction')?.addEventListener('click', () => this._autoPour());
      this.doc.querySelectorAll('[data-muse-part]').forEach((button) => {
        button.addEventListener('click', () => this._selectPart(button.dataset.musePart));
      });
    } else if (this.chapter === 2) {
      if (!this.rhythmComplete) {
        this.el.body.innerHTML = `
          <div class="muse-mini-task">
            <b>祭礼之音</b>
            <span>${this.rhythmDemoRunning
              ? '仔细听编钟的四拍节奏。'
              : this.rhythmOpen
                ? `保持均匀：每两次叩击间隔约 ${RHYTHM_INTERVAL_MS / 1000} 秒。`
                : this.rhythmNeedsRetry ? '有拍点未对齐，请重新听示范再试。' : '先听，再模仿古老的祭礼节奏。'}</span>
            <div class="muse-beats" aria-label="四拍节奏">
              ${this.rhythmMarks.map((mark, i) => `<i class="${mark}">${i + 1}</i>`).join('')}
            </div>
            ${this.rhythmOpen
              ? '<button type="button" class="muse-task-action" id="museBeat">叩击</button><small>食指向下叩击 · 点击按钮 · 空格键</small>'
              : `<button type="button" class="muse-task-action" id="museRhythmStart" ${this.rhythmDemoRunning ? 'disabled' : ''}>${this.rhythmDemoRunning ? '正在示范…' : this.rhythmNeedsRetry ? '重新听并再试' : '先听四拍节奏'}</button>`}
          </div>`;
        this.doc.querySelector('#museRhythmStart')?.addEventListener('click', () => this._startRhythmDemo());
        this.doc.querySelector('#museBeat')?.addEventListener('click', () => this._onRhythmBeat({ t: performance.now() }));
        return;
      }
      if (!this.rhythmConfirmed) {
        this.el.body.innerHTML = `
          <div class="muse-mini-task muse-rhythm-success">
            <b>✓ 四拍节奏已对齐</b>
            <span>节奏环节已经完成。页面不会自动跳转，由你决定何时开始录音。</span>
            <div class="muse-beats" aria-label="四拍节奏已完成">
              ${this.rhythmMarks.map((mark, i) => `<i class="${mark}">${i + 1}</i>`).join('')}
            </div>
            <button type="button" class="muse-task-action" id="museConfirmRhythm">进入声音录制</button>
          </div>`;
        this.doc.querySelector('#museConfirmRhythm')?.addEventListener('click', () => {
          this.rhythmConfirmed = true;
          this._message('现在再开始录音；完成录音后，才能点击“下一章”。');
          this._render();
        });
        return;
      }
      const source = this.voiceSeal.ringConnected
        ? '智能指环已连接 · 可直接长按戒指录音'
        : location.protocol === 'https:'
          ? '本机指环桥接未连接 · 请先启动桥接，或使用浏览器麦克风'
          : '指环未连接 · 浏览器麦克风兜底';
      const localBridgeLink = !this.voiceSeal.ringConnected && location.protocol === 'https:'
        ? '<a class="muse-local-link" href="http://127.0.0.1:8765/">打开本机指环版</a>'
        : '';
      this.el.body.innerHTML = `
        <div class="muse-source">${source}</div>${localBridgeLink}
        <p class="muse-question">“如果凤鸟纹爵能听见，你想对它说什么？”</p>
        <div class="muse-record-row">
          <button class="muse-record" id="museRecord">${this.voice ? '重新录音' : '开始录音'}</button>
          <div class="muse-meter"><span id="museMeterFill"></span></div>
        </div>
        <audio id="musePlayback" controls ${this.voice?.audioUrl ? '' : 'hidden'} src="${this.voice?.audioUrl || ''}"></audio>
        <div class="muse-totem" id="museTotem">${this.voice ? this.voiceSeal.buildTotem(this.voice) : ''}</div>`;
      this.doc.querySelector('#museRecord')?.addEventListener('click', () => this._record());
    } else {
      const totem = this.voice ? this.voiceSeal.buildTotem(this.voice) : '';
      this.el.body.innerHTML = `
        <div class="muse-summary">
          <div class="muse-map">
            <span>西周垂冠凤鸟纹爵</span>
            <i>我看见：三足、鋬、流与凤鸟纹</i>
            <i>我理解：握住鋬，酒从流中倾出</i>
            <i>我聆听：用四拍节奏唤醒祭礼之音</i>
            <i>我表达：留下自己的声音记忆</i>
          </div>
          <div class="muse-summary-totem">${totem}</div>
        </div>
        <p class="muse-meaning">我看见它 → 我理解它 → 我回应它 → 我赋予它个人意义</p>`;
    }
  }

  _message(text) {
    this.el.prompt.textContent = text;
  }

  _loadSavedVoice() {
    try {
      const saved = localStorage.getItem('interactimuse:jue-voice');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }

  _updateProgress() {
    const local = this.chapter === 0 ? this.rotation
      : this.chapter === 1
        ? (this.tripodComplete ? 0.22 : 0) + Math.max(this.found.size / 3, this.pourComplete ? 0.78 : this.pour * 0.78)
        : this.chapter === 2
          ? (this.rhythmComplete ? 0.45 : this.rhythmIndex * 0.1) + (this.voiceCapturedThisRun ? 0.55 : 0)
          : 1;
    this.el.progress.style.width = `${((this.chapter + local) / 4) * 100}%`;
  }
}
