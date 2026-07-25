// 故事模式 HUD：蟠螭对话气泡 + 逆锈进度条 + 蟠螭凝实虚影 + 螭鳞计数。DOM 层。
// 传入一个容器元素（#storyHud），mount 时注入内部结构。
export class StoryHud {
  constructor(root) {
    this.root = root;
    this.el = null;
    this.feathers = 0;
    this._recorder = null;
  }

  mount() {
    const wrap = document.createElement('div');
    wrap.className = 'story-hud';
    wrap.innerHTML = `
      <div class="hud-phoenix" id="hudPhoenix" style="opacity:.25">🐉</div>
      <div class="hud-bubble" id="hudBubble"></div>
      <div class="hud-wave-hint" id="hudWaveHint" aria-hidden="true">👋</div>
      <div class="hud-ripple" id="hudRipple" aria-hidden="true"></div>
      <div class="hud-celebrate" id="hudCelebrate" aria-hidden="true"></div>
      <div class="hud-meters">
        <div class="hud-progress"><span id="hudProgressFill"></span></div>
        <div class="hud-feathers" id="hudFeathers"></div>
        <div class="hud-beats" id="hudBeats"></div>
      </div>`;
    this.root.appendChild(wrap);
    this._wrap = wrap;
    this.el = {
      phoenix: wrap.querySelector('#hudPhoenix'),
      bubble: wrap.querySelector('#hudBubble'),
      fill: wrap.querySelector('#hudProgressFill'),
      feathers: wrap.querySelector('#hudFeathers'),
      beats: wrap.querySelector('#hudBeats'),
      waveHint: wrap.querySelector('#hudWaveHint'),
      ripple: wrap.querySelector('#hudRipple'),
      celebrate: wrap.querySelector('#hudCelebrate'),
    };
  }

  say(text) {
    if (!this.el) return;
    this.el.bubble.classList.remove('knowledge');
    this.el.bubble.textContent = text;
  }

  // 文物小知识：卷轴样式气泡（复用气泡位置，加 📜 与 .knowledge 皮肤）
  sayKnowledge(text) {
    if (!this.el) return;
    this.el.bubble.classList.add('knowledge');
    this.el.bubble.textContent = `📜 ${text}`;
  }
  setProgress(p) { if (this.el) this.el.fill.style.width = `${Math.round(p * 100)}%`; }

  // 蟠螭随节奏轻舞：短暂摆动一次（可快速重复触发）
  dancePhoenix() {
    const p = this.el?.phoenix;
    if (!p) return;
    p.classList.remove('dance');
    void p.offsetWidth; // 强制重排以重启动画
    p.classList.add('dance');
  }

  // 声波涟漪：在爵中心附近扩散一圈（祭礼之音每拍）
  ripple() {
    if (!this.el) return;
    const wave = document.createElement('span');
    wave.className = 'ripple-wave';
    this.el.ripple.appendChild(wave);
    setTimeout(() => wave.remove(), 700);
  }

  // 满版撞色庆祝：复原成功即时短闪（与挥手过场幕布区分）
  celebrate(color = '#f5a623') {
    const c = this.el?.celebrate;
    if (!c) return;
    c.style.background = color;
    c.classList.remove('show');
    void c.offsetWidth;
    c.classList.add('show');
    setTimeout(() => c.classList.remove('show'), 620);
  }

  // 挥手过场提示：显示/隐藏挥动的 👋
  setWaveHint(on) {
    if (this.el) this.el.waveHint.classList.toggle('show', !!on);
  }

  // 凝实度 0→1：虚影(opacity .25, 去饱和) → 实体(opacity 1, 满饱和)
  setSolidity(s) {
    if (!this.el) return;
    this.el.phoenix.style.opacity = (0.25 + 0.75 * s).toFixed(2);
    this.el.phoenix.style.filter = `saturate(${Math.round(30 + s * 70)}%)`;
  }

  addFeathers(n) {
    this.feathers += n;
    if (this.el) this.el.feathers.textContent = '🔶'.repeat(Math.min(this.feathers, 9));
  }

  // 渲染 count 个节奏点（初始暗）
  showBeats(count) {
    if (!this.el) return;
    this.el.beats.innerHTML = Array.from({ length: count }, () => '<span class="beat-dot"></span>').join('');
  }

  // 蟠螭低吟示范：第 i 个点闪一下（demo 色），短暂后复原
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

  // 余音留声：录音面板（提示语 + 录音按钮 + 实时电平表）。onStart 点击按钮时回调。
  showRecorder({ prompt = '', label = '🎤 说一句话', onStart } = {}) {
    if (!this._wrap || this._recorder) return;
    const box = document.createElement('div');
    box.className = 'hud-recorder';
    box.innerHTML = `
      <p class="rec-prompt">${prompt}</p>
      <button type="button" class="rec-btn" id="recBtn">${label}</button>
      <div class="rec-meter"><span class="rec-meter-fill" id="recMeterFill"></span></div>`;
    this._wrap.appendChild(box);
    this._recorder = { box, label, btn: box.querySelector('#recBtn'), fill: box.querySelector('#recMeterFill') };
    this._recorder.btn.addEventListener('click', () => { if (onStart) onStart(); });
    requestAnimationFrame(() => box.classList.add('show'));
  }

  // 实时电平（0..1）→ 电平表宽度
  setRecordLevel(v) {
    if (this._recorder) this._recorder.fill.style.width = `${Math.min(1, v) * 100}%`;
  }

  // 录音进行中：禁用按钮 + 切换聆听态文案
  setRecorderBusy(on) {
    const r = this._recorder;
    if (!r) return;
    r.btn.disabled = !!on;
    r.btn.classList.toggle('busy', !!on);
    r.btn.textContent = on ? '🔴 聆听中…' : r.label;
  }

  hideRecorder() {
    const r = this._recorder;
    if (!r) return;
    r.box.classList.remove('show');
    setTimeout(() => r.box.remove(), 300);
    this._recorder = null;
  }

  // 通关总结：全屏卡片，回顾三关 + 螭鳞总数（可交互，含「再逆锈/回展厅」）
  showSummary({ title = '', lead = '', items = [], feathers = 0, outro = '', sealSvg = null } = {}) {
    if (!this._wrap || this._summary) return;
    const scales = '🔶'.repeat(Math.max(1, Math.min(feathers, 9)));
    const steps = items
      .map((it, i) => `<li><span class="summary-step-no">${i + 1}</span><span class="summary-step-body"><b>${it.title}</b><span>${it.recap}</span></span></li>`)
      .join('');
    const box = document.createElement('div');
    box.className = 'story-summary';
    box.innerHTML = `
      <div class="summary-card" role="dialog" aria-label="通关总结">
        <div class="summary-crown">🐉</div>
        <h2 class="summary-title">${title}</h2>
        <p class="summary-lead">${lead}</p>
        <ol class="summary-steps">${steps}</ol>
        <div class="summary-reward"><span class="summary-scales">${scales}</span>共收集 <b>${feathers}</b> 枚螭鳞</div>
        ${sealSvg ? `<div class="summary-seal"><div class="summary-seal-totem">${sealSvg}</div><span class="summary-seal-cap">你的声纹签名</span></div>` : ''}
        <p class="summary-outro">${outro}</p>
        <div class="summary-actions">
          <button type="button" class="summary-btn primary" id="summaryReplay">🔄 再逆锈一次</button>
          <a class="summary-btn" href="/index.html">🏛️ 回展厅</a>
        </div>
      </div>`;
    this._wrap.appendChild(box);
    this._summary = box;
    box.querySelector('#summaryReplay')?.addEventListener('click', () => location.reload());
    requestAnimationFrame(() => box.classList.add('show'));
  }

  unmount() { this._wrap?.remove(); this.el = null; this._summary = null; this._recorder = null; }
}
