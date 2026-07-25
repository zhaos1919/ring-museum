// 2.5D 展台渲染：文物切换、视差运镜、信息面板、指示点。
import { gsap } from 'gsap';
import { renderFigure } from './figures.js';

export class Stage {
  constructor(root, artifacts, meta) {
    this.root = root;
    this.all = artifacts;
    this.meta = meta;
    this.scene = 'music-hall';
    this.index = 0;

    this.el = {
      stage: root.querySelector('#stage'),
      figure: root.querySelector('#artifactFigure'),
      memphis: root.querySelector('.memphis-layer'),
      showcase: root.querySelector('#showcase'),
      disc: root.querySelector('.m-disc'),
      shadow: root.querySelector('.artifact-shadow'),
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
    this.orbitAngle = 0; // 「转动即环游」累计环绕角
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

  setScene(scene, { animate = true } = {}) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.el.stage.dataset.scene = scene;
    this.el.tabs.forEach((t) => t.classList.toggle('is-active', t.dataset.scene === scene));
    this.index = 0;
    this._buildDots();
    if (animate) gsap.fromTo(this.el.stage, { opacity: 0.4 }, { opacity: 1, duration: 0.5 });
    this._render(this.list[0], 'none');
  }

  // 章节（场景）循环切换，返回目标场景 meta，供幕布转场显示章名。
  cycleScene(dir = 1) {
    const scenes = this.meta?.scenes || [];
    if (scenes.length < 2) return null;
    const cur = Math.max(0, scenes.findIndex((s) => s.id === this.scene));
    const target = scenes[(cur + dir + scenes.length) % scenes.length];
    return target;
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

  // 「转动即环游」：delta 为连续转动角增量（度），1:1 映射文物 360° 环绕运镜。
  // 文物本体绕 Y 轴旋转，背后孟菲斯橙黄圆盘作为「光晕转盘」同步转，硬投影随角度实时偏移。
  applyOrbit(delta) {
    if (!delta) return;
    this.orbitAngle = (this.orbitAngle + delta) % 360;
    const a = this.orbitAngle;
    const rad = (a * Math.PI) / 180;

    // 文物本体：旋转 figure 内的 svg/img 节点（避开 .artifact-figure 的切换动画与 CSS transition）
    const inner = this.el.figure.firstElementChild;
    if (inner) {
      gsap.to(inner, {
        rotationY: a,
        transformPerspective: 900,
        transformOrigin: 'center center',
        duration: 0.12,
        ease: 'power1.out',
      });
    }
    // 背后光晕转盘同步转（保留 translate(-50%,-54%) 居中偏移）
    if (this.el.disc) {
      gsap.to(this.el.disc, {
        rotation: a * 0.5,
        xPercent: -50,
        yPercent: -54,
        transformOrigin: 'center center',
        duration: 0.3,
        ease: 'power2.out',
      });
    }
    // 硬投影随角度左右偏移 + 横向压缩，模拟侧向光照
    if (this.el.shadow) {
      gsap.to(this.el.shadow, {
        xPercent: -50 + Math.sin(rad) * 28,
        scaleX: 0.7 + Math.abs(Math.cos(rad)) * 0.3,
        duration: 0.12,
        ease: 'power1.out',
      });
    }
  }

  // 切换文物时重置环绕角与转盘/投影姿态。
  _resetOrbit() {
    this.orbitAngle = 0;
    if (this.el.disc) gsap.set(this.el.disc, { rotation: 0, xPercent: -50, yPercent: -54 });
    if (this.el.shadow) gsap.set(this.el.shadow, { xPercent: -50, scaleX: 1 });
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

  _render(a, dir) {
    if (!a) return;
    const fig = this.el.figure;

    const paint = () => {
      // 优先高清图/3D 模型（策展替换后），否则占位矢量图形
      if (a.image) {
        fig.innerHTML = `<img src="${a.image}" alt="${a.name}" style="max-width:100%;max-height:100%" />`;
      } else {
        fig.innerHTML = renderFigure(a);
      }
      this.el.index.textContent = `${String(this.index + 1).padStart(2, '0')} / ${String(this.list.length).padStart(2, '0')}`;
      this.el.name.textContent = a.name;
      this.el.sub.textContent = `${a.dynasty} · ${a.category}`;
      this.el.desc.textContent = a.desc;
      this.el.tags.innerHTML = (a.tags || []).map((t) => `<span class="tag">${t}</span>`).join('');
      this.el.playHint.innerHTML = this._playHint(a);
      this._syncDots();
      this._resetOrbit();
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
      const notes = p.scales.map((s) => `${s.note}(${s.gesture})`).join(' · ');
      return `<b>编钟演奏 · 听觉映射</b><br>${p.prompt}<br>音阶手势：${notes}`;
    }
    if (p.type === 'summon') {
      const parts = p.parts.map((x) => x.name).join(' / ');
      return `<b>文物召唤 · 结构记忆</b><br>${p.prompt}<br>可拼装部件：${parts}`;
    }
    return '';
  }
}
