// 2.5D 展台渲染：文物切换、视差运镜、信息面板、指示点。
import { gsap } from 'gsap';
import { renderFigure } from './figures.js';
import { ModelViewer } from './model-viewer.js';

export class Stage {
  constructor(root, artifacts, meta) {
    this.root = root;
    this.all = artifacts;
    this.meta = meta;
    this.scene = 'bronze-workshop';
    this.index = 0;

    this.el = {
      stage: root.querySelector('#stage'),
      figure: root.querySelector('#artifactFigure'),
      memphis: root.querySelector('.memphis-layer'),
      showcase: root.querySelector('#showcase'),
      index: root.querySelector('#infoIndex'),
      name: root.querySelector('#infoName'),
      sub: root.querySelector('#infoSub'),
      desc: root.querySelector('#infoDesc'),
      tags: root.querySelector('#infoTags'),
      playHint: root.querySelector('#playHint'),
      dots: root.querySelector('#dots'),
      tabs: root.querySelectorAll('.scene-tab'),
    };
    this.parallaxLayers = [this.el.memphis, this.el.showcase];
  }

  get list() {
    return this.all.filter((a) => a.scene === this.scene);
  }

  mount() {
    this.el.stage.dataset.scene = this.scene;
    this.index = 0;
    this._buildDots();
    this._render(this.list[0], 'none');
  }

  setScene(scene) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.el.stage.dataset.scene = scene;
    this.el.tabs.forEach((t) => t.classList.toggle('is-active', t.dataset.scene === scene));
    this.index = 0;
    this._buildDots();
    gsap.fromTo(this.el.stage, { opacity: 0.4 }, { opacity: 1, duration: 0.5 });
    this._render(this.list[0], 'none');
  }

  next() { this._move(1); }
  prev() { this._move(-1); }

  goTo(i) {
    const list = this.list;
    if (i < 0 || i >= list.length || i === this.index) return;
    const dir = i > this.index ? 1 : -1;
    this.index = i;
    this._render(list[i], dir > 0 ? 'next' : 'prev');
  }

  _move(dir) {
    const list = this.list;
    const n = list.length;
    this.index = (this.index + dir + n) % n;
    this._render(list[this.index], dir > 0 ? 'next' : 'prev');
  }

  // 视差：tilt {x,y} in [-1,1]
  applyTilt({ x, y }) {
    this.parallaxLayers.forEach((layer, i) => {
      const depth = parseFloat(layer.dataset.depth || '0.1') * (i + 1);
      gsap.to(layer, {
        x: -x * 40 * depth * 10,
        y: -y * 24 * depth * 10,
        duration: 0.6,
        ease: 'power2.out',
      });
    });
  }

  _buildDots() {
    const list = this.list;
    this.el.dots.innerHTML = list
      .map((_, i) => `<span class="dot-item ${i === this.index ? 'is-active' : ''}" data-i="${i}"></span>`)
      .join('');
    this.el.dots.querySelectorAll('.dot-item').forEach((d) => {
      d.addEventListener('click', () => this.goTo(parseInt(d.dataset.i, 10)));
    });
  }

  _syncDots() {
    this.el.dots.querySelectorAll('.dot-item').forEach((d, i) => {
      d.classList.toggle('is-active', i === this.index);
    });
  }

  // 3D 模型查看器实例（当文物有 model 字段时启用）
  get viewer() { return this._viewer; }

  _render(a, dir) {
    if (!a) return;
    const fig = this.el.figure;

    const paint = () => {
      // 优先 3D 模型 → 高清图 → 占位矢量图形
      if (a.model) {
        this._show3D(a);
      } else {
        this._hide3D();
        if (a.image) {
          fig.innerHTML = `<img src="${a.image}" alt="${a.name}" style="max-width:100%;max-height:100%" />`;
        } else {
          fig.innerHTML = renderFigure(a);
        }
      }
      this.el.index.textContent = `${String(this.index + 1).padStart(2, '0')} / ${String(this.list.length).padStart(2, '0')}`;
      this.el.name.textContent = a.name;
      this.el.sub.textContent = `${a.dynasty} · ${a.category}`;
      this.el.desc.textContent = a.desc;
      this.el.tags.innerHTML = (a.tags || []).map((t) => `<span class="tag">${t}</span>`).join('');
      this.el.playHint.innerHTML = this._playHint(a);
      this._syncDots();
    };

    if (dir === 'none') { paint(); this._enterAnim(); return; }

    // 切换动画：旧图离场 → 换内容 → 新图入场
    fig.classList.add(dir === 'next' ? 'leaving' : 'entering');
    setTimeout(() => {
      paint();
      fig.classList.remove('leaving', 'entering');
      fig.classList.add(dir === 'next' ? 'entering' : 'leaving');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => fig.classList.remove('leaving', 'entering'));
      });
    }, 260);
  }

  _enterAnim() {
    gsap.fromTo(this.el.figure, { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.6)' });
  }

  _playHint(a) {
    const p = a.play || {};
    if (p.type === 'chime') {
      const notes = p.scales.map((s) => `<span class="ph-part">${s.note} · ${s.gesture}</span>`).join('');
      return `<div class="ph-title">编钟演奏 · 听觉映射</div><p class="ph-text">${p.prompt}</p><div class="ph-parts"><span class="ph-parts-label">音阶手势</span>${notes}</div>`;
    }
    if (p.type === 'summon') {
      return `<div class="ph-title">文物召唤 · 结构记忆</div><p class="ph-text">${p.prompt}</p>`;
    }
    if (p.type === 'explore') {
      return `<div class="ph-title">器形探索 · 观察发现</div><p class="ph-text">${p.prompt}</p>`;
    }
    return '';
  }

  // 显示 3D 模型
  _show3D(a) {
    const fig = this.el.figure;
    fig.classList.add('has-3d');
    fig.innerHTML = '<div class="model-canvas-wrap" id="modelCanvasWrap"></div>';
    const wrap = fig.querySelector('#modelCanvasWrap');

    if (this._viewer) {
      this.onViewerHidden?.(); // 先通知外部（探索模块）再销毁
      this._viewer.dispose();
      this._viewer = null;
    }

    // 显示加载遮罩
    const overlay = this.root.querySelector('#loadingOverlay');
    if (overlay) overlay.style.display = 'flex';

    this._viewer = new ModelViewer(wrap);
    this._viewer.loadModel(a.model).then(() => {
      if (overlay) overlay.style.display = 'none';
      this.onViewerReady?.(this._viewer, a); // 通知外部：查看器就绪（探索模块接入）
    }).catch((err) => {
      console.warn('[观·藏] 3D 模型加载失败：', err);
      if (overlay) overlay.style.display = 'none';
      this._hide3D();
      fig.innerHTML = `<div style="color:#fff;text-align:center;padding:40px">3D 模型加载失败<br><small>${a.name}</small></div>`;
    });

    // 添加 3D 互动提示
    const existing = this.root.querySelector('#modelHint');
    if (!existing) {
      fig.insertAdjacentHTML('afterend',
        '<div class="model-hint" id="modelHint">手掌移动旋转 · 食指探索 · 握拳确认 · 双手开合缩放 · 拖拽旋转 · R回正</div>');
    }
  }

  // 隐藏 3D 查看器
  _hide3D() {
    if (this._viewer) {
      this.onViewerHidden?.();
      this._viewer.dispose();
      this._viewer = null;
    }
    const fig = this.el.figure;
    if (fig) fig.classList.remove('has-3d');
    const hint = this.root.querySelector('#modelHint');
    if (hint) hint.remove();
    const overlay = this.root.querySelector('#loadingOverlay');
    if (overlay) overlay.style.display = 'none';
  }
}
