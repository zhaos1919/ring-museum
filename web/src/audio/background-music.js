// 背景音乐全局单例：整个页面生命周期只存在一个 HTMLAudioElement。
// 本项目为 Vite 单页应用（无路由），模块级单例天然满足"切换不中断/不重建"。
//
// 规则：
//   - 绝不自动播放，必须由用户点击（音乐按钮 / M 键）触发；
//   - loop = true 原生循环，不新建实例、不用 setInterval；
//   - 淡入约 1000ms、淡出约 500ms，新动画开始前旧动画自动作废（token 机制）；
//   - duck()/restore() 供戒指录音、录音回放、语音讲解模块降低/恢复音量；
//   - localStorage 只存开关偏好与音量，不存播放进度、不存错误对象。
import { EventBus, AudioEvent } from '../input/event-bus.js';

const SRC = '/audio/background-music.mp3';
const LS_ENABLED = 'backgroundMusicEnabled';
const LS_VOLUME = 'backgroundMusicVolume';
const DEFAULT_VOLUME = 0.2;
const DUCK_VOLUME = 0.06;
const FADE_IN_MS = 1000;
const FADE_OUT_MS = 500;
const RESTORE_MS = 800;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

class BackgroundMusic {
  constructor() {
    this.audio = null;            // 懒创建，避免影响首屏
    this.isPlaying = false;
    this.isReady = false;
    this.playbackError = null;
    this.userHasEnabledAudio = false;
    const saved = parseFloat(localStorage.getItem(LS_VOLUME));
    this.currentVolume = Number.isFinite(saved) ? clamp01(saved) : DEFAULT_VOLUME;
    this._duckCount = 0;          // 多来源同时压低时计数，归零才恢复
    this._fadeToken = 0;
    this._pendingPlay = null;     // 防快速连点重复调用 play()
    this._listeners = new Set();
  }

  /** 刷新后读取的用户偏好（true = 用户上次主动开启过） */
  get preferredOn() { return localStorage.getItem(LS_ENABLED) === 'true'; }

  onChange(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _emit() { this._listeners.forEach((fn) => fn(this)); }

  _ensureAudio() {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.src = SRC;
    a.loop = true;            // 原生循环，结束自动从头，不产生音量突变
    a.preload = 'none';       // 不阻塞首屏，首次 play 时才拉流
    a.volume = 0;
    a.addEventListener('canplaythrough', () => { this.isReady = true; this._emit(); });
    a.addEventListener('error', () => {
      this.playbackError = a.error;
      this.isPlaying = false;
      console.warn('[观·藏 BGM] 音频加载失败（检查 /audio/background-music.mp3）：', a.error?.message || a.error);
      this._emit();
    });
    this.audio = a;
    return a;
  }

  /** 音量过渡：返回 Promise<boolean>，被更新的动画取代时结算 false。
   *  用 setTimeout 步进而非 rAF：后台标签页 rAF 会被暂停，导致淡出后的 pause 永不执行；
   *  定时器即使被节流到 1Hz，基于时间戳的进度也能按时完成。 */
  _fade(target, ms) {
    const a = this.audio;
    if (!a) return Promise.resolve(false);
    const token = ++this._fadeToken;
    const from = a.volume;
    const to = clamp01(target);
    const start = performance.now();
    return new Promise((resolve) => {
      const step = () => {
        if (token !== this._fadeToken) return resolve(false); // 旧动画作废
        const t = ms <= 0 ? 1 : Math.min(1, (performance.now() - start) / ms);
        a.volume = from + (to - from) * t;
        if (t < 1) setTimeout(step, 16);
        else resolve(true);
      };
      step();
    });
  }

  /** 对外暴露的通用音量过渡 */
  fadeTo(target, ms = 600) { return this._fade(target, ms); }

  /** 用户点击后调用：0 音量起播，约 1s 淡入到目标音量 */
  play(userInitiated = true) {
    if (this.isPlaying) return Promise.resolve();
    if (this._pendingPlay) return this._pendingPlay; // 快速连点保护
    const a = this._ensureAudio();
    const p = (async () => {
      try {
        if (a.paused) await a.play(); // 暂停位置继续（loop 播完自动回头）
        this.isPlaying = true;
        this.userHasEnabledAudio = true;
        this.playbackError = null;
        if (userInitiated) localStorage.setItem(LS_ENABLED, 'true');
        this._emit();
        this._fade(this._duckCount > 0 ? DUCK_VOLUME : this.currentVolume, FADE_IN_MS);
      } catch (err) {
        // 浏览器自动播放限制等：不崩溃、不重试，按钮保持"开启音乐"
        this.playbackError = err;
        this.isPlaying = false;
        console.warn('[观·藏 BGM] play() 被拒绝（浏览器自动播放限制或用户未交互）：', err?.message || err);
        this._emit();
      }
    })();
    // 不在 async 体内用 finally 清理：无 await 路径（淡出中续播）会同步跑完，
    // 导致"先清空后赋值"把已完成的 Promise 永久留在 _pendingPlay 里，后续 play 全被误拦截。
    // .finally 回调必定在微任务中执行，一定晚于下面的赋值。
    this._pendingPlay = p;
    p.finally(() => { if (this._pendingPlay === p) this._pendingPlay = null; });
    return p;
  }

  /** 先淡出再 pause，保留播放位置 */
  async pause(userInitiated = true) {
    if (!this.audio || !this.isPlaying) return;
    this.isPlaying = false;
    if (userInitiated) localStorage.setItem(LS_ENABLED, 'false');
    this._emit();
    const done = await this._fade(0, FADE_OUT_MS);
    // 淡出期间若用户又点了播放（isPlaying 变回 true / 动画被取代），不执行 pause
    if (done && !this.isPlaying) this.audio.pause();
  }

  toggle() { return this.isPlaying ? this.pause() : this.play(); }

  setVolume(v) {
    this.currentVolume = clamp01(v);
    localStorage.setItem(LS_VOLUME, String(this.currentVolume));
    if (this.isPlaying && this._duckCount === 0) this._fade(this.currentVolume, 300);
    this._emit();
  }

  /** 录音/回放/讲解开始：压低到 0.06（不改变播放状态；未播放时只计数） */
  duck() {
    this._duckCount++;
    if (this.isPlaying) this._fade(DUCK_VOLUME, 300);
  }

  /** 对应结束（含失败中断）：计数归零后恢复用户音量；用户已关闭则不自动开启 */
  restore() {
    this._duckCount = Math.max(0, this._duckCount - 1);
    if (this._duckCount === 0 && this.isPlaying) this._fade(this.currentVolume, RESTORE_MS);
  }

  /** 页面卸载清理（单页应用中仅 beforeunload 时机） */
  dispose() {
    this._fadeToken++;
    if (this.audio) { this.audio.pause(); this.audio.src = ''; this.audio = null; }
    this.isPlaying = false;
  }
}

// ─── 模块级单例（Vite HMR 下也复用同一实例，避免双声道） ───
export const bgm = (() => {
  if (import.meta.hot && import.meta.hot.data.bgm) return import.meta.hot.data.bgm;
  const inst = new BackgroundMusic();
  if (import.meta.hot) import.meta.hot.data.bgm = inst;
  return inst;
})();

/**
 * 挂载音乐按钮 UI + M 快捷键 + 录音/讲解联动。
 * 只在 boot() 中调用一次；页面组件不直接触碰底层 audio。
 */
export function mountMusicToggle(doc = document) {
  const btn = doc.querySelector('#musicToggle');
  if (!btn) return;

  const render = () => {
    const state = bgm.playbackError ? 'error' : bgm.isPlaying ? 'on' : 'off';
    btn.dataset.state = state;
    btn.setAttribute('aria-pressed', String(bgm.isPlaying));
    const label = state === 'error'
      ? '背景音乐加载失败'
      : bgm.isPlaying
        ? '背景音乐播放中，点击暂停 (M)'
        : bgm.preferredOn
          ? '恢复背景音乐 (M)'
          : '开启音乐 (M)';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  };
  render();
  bgm.onChange(render);

  btn.addEventListener('click', () => bgm.toggle());

  // M 键开关（输入框 / contenteditable 聚焦时不响应）
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'm' && e.key !== 'M') return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    bgm.toggle();
  });

  // 戒指录音 / 用户录音回放 / 文物语音讲解 → 自动降音量与恢复
  [AudioEvent.RECORDING_STARTED, AudioEvent.PLAYBACK_STARTED, AudioEvent.NARRATION_STARTED]
    .forEach((t) => EventBus.on(t, () => bgm.duck()));
  [AudioEvent.RECORDING_ENDED, AudioEvent.RECORDING_FAILED, AudioEvent.PLAYBACK_ENDED, AudioEvent.NARRATION_ENDED]
    .forEach((t) => EventBus.on(t, () => bgm.restore()));

  window.addEventListener('beforeunload', () => bgm.dispose());
}
