// 局部探索编排：光标 → 射线 → 状态机 → 高亮/预览/详情面板/进度。
// 手势（CURSOR_MOVE/CONFIRM）与鼠标（移动/点击）共用同一套状态机与面板逻辑。
//
// 性能约定：
//   - 高频光标数据只存在实例字段（lastNdc），不触发任何 DOM 重排
//   - rAF tick 中仅做一次低面数 hit proxy 射线检测
//   - 详情打开时状态机暂停（controller 内部直接 return）
import { EventBus, GestureEvent } from '../input/event-bus.js';
import { HotspotController, ExploreState } from './hotspot-controller.js';
import { PartViewer } from './part-viewer.js';
import { createThrottledSave, loadContentDepth, loadExploreProgress, saveExploreProgress } from '../utils/progress-store.js';

const STATUS_LABEL = {
  none: '未发现',
  previewed: '已预览',
  viewed: '已查看',
  collected: '已加入发现',
};

export class Explore {
  constructor(doc) {
    this.doc = doc;
    this.viewer = null;      // 主模型 ModelViewer
    this.active = false;
    this.lastNdc = null;     // 最近一次光标 NDC（手势/鼠标共用）
    this._lastCursorAt = 0;  // 最近手势光标时间（控制光标可见性）
    this._cursorSource = 'pointer';
    this.partViewer = null;  // 懒创建的部件查看器
    this.previewPartViewer = null;
    this.config = null;
    this.mainIds = [];
    this.hitNodeMap = {};
    this.onProgress = null;
    this._progressByArtifact = new Map();
    this._artifactId = null;
    this.contentDepth = loadContentDepth();
    this._progressWriter = createThrottledSave(({ artifactId, entries }) => {
      saveExploreProgress(artifactId, new Map(entries));
    });

    // 探索进度：id → none | previewed | viewed | collected
    this.progress = new Map();

    this._grabDom();
    this._buildProgressList();

    this.controller = new HotspotController({
      onHoverStart: (h) => this._onHoverStart(h),
      onHoverEnd: () => this._onHoverEnd(),
      onPreview: (h) => this._onPreview(h),
      onPreviewEnd: () => this._hidePreview(),
      onDetailOpen: (h) => this._onDetailOpen(h),
      onDetailClose: () => this._onDetailClose(),
    });

    this._bindEvents();
    this._tick = this._tick.bind(this);
  }

  _grabDom() {
    const $ = (s) => this.doc.querySelector(s);
    this.el = {
      block: $('#exploreBlock'),
      hint: $('#exploreHint'),
      count: $('#exploreCount'),
      total: $('#exploreTotal'),
      track: $('#exploreTrack'),
      list: $('#exploreList'),
      structureBtn: $('#structureBtn'),
      cursor: $('#exploreCursor'),
      cursorRing: $('#cursorRing'),
      preview: $('#hotspotPreview'),
      previewModel: $('#hpModel'),
      previewName: $('#hpName'),
      previewHint: $('#hpHint'),
      panel: $('#partDetail'),
      pdChildTitle: $('#pdChildTitle'),
      pdLabel: $('#pdLabel'),
      pdViewer: $('#pdViewer'),
      pdPosition: $('#pdPosition'),
      pdTerms: $('#pdTerms'),
      pdKnowledge: $('#pdKnowledge'),
      pdStory: $('#pdStory'),
      pdCollect: $('#pdCollect'),
      pdClose: $('#pdClose'),
      modal: $('#structureModal'),
      smClose: $('#smClose'),
      smBackdrop: $('#smBackdrop'),
      smActivePart: $('#smActivePart'),
      smTitle: $('#smTitle'),
      smImgWrap: $('#smImgWrap'),
      smImg: $('#smImg'),
    };
  }

  _bindEvents() {
    // 手势光标 / 握拳确认
    EventBus.on(GestureEvent.CURSOR_MOVE, (e) => {
      if (!this.active) return;
      this.lastNdc = { x: e.payload.ndcX, y: e.payload.ndcY };
      this._lastCursorAt = performance.now();
      this._cursorSource = 'gesture';
    });
    EventBus.on(GestureEvent.CONFIRM, () => {
      if (!this.active) return;
      this.controller.confirm();
    });

    // 面板按钮
    this.el.pdClose?.addEventListener('click', () => this.controller.closeDetail());
    this.el.pdCollect?.addEventListener('click', () => {
      const h = this.controller.hotspot;
      if (h && this.progress.has(h.id)) {
        this.progress.set(h.id, 'collected');
        this._renderProgress();
        this.el.pdCollect.textContent = '已加入我的发现 ✓';
        this.el.pdCollect.disabled = true;
      }
    });
    // 预览浮层点击 → 直接打开详情
    this.el.preview?.addEventListener('click', () => this.controller.confirm());

    // 结构图弹层
    this.el.structureBtn?.addEventListener('click', () => this._openStructure());
    this.el.smClose?.addEventListener('click', () => this._closeStructure());
    this.el.smBackdrop?.addEventListener('click', () => this._closeStructure());
    this._initStructurePanZoom();

    // Escape：先关结构图，再关详情
    this.doc.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.el.modal && !this.el.modal.hidden) { this._closeStructure(); return; }
      if (this.controller.state === ExploreState.PART_DETAIL) this.controller.closeDetail();
    });
  }

  // ─── 激活 / 停用（由文物热点配置驱动）───
  activate(viewer, config) {
    if (!viewer || !config) return;
    if (this.active) this.deactivate();
    this.viewer = viewer;
    this.config = config;
    this.mainIds = config.hotspots.filter((h) => h.enabled !== false).map((h) => h.id);
    this.hitNodeMap = Object.fromEntries(config.hotspots.flatMap((hotspot) =>
      (hotspot.hitNodes || []).map((name) => [name, hotspot])));
    const artifactId = config.artifactId || config.model;
    if (!this._progressByArtifact.has(artifactId)) {
      this._progressByArtifact.set(artifactId, loadExploreProgress(artifactId, this.mainIds));
    }
    this._artifactId = artifactId;
    this.progress = this._progressByArtifact.get(artifactId);
    this.setContentDepth(this.contentDepth, false);
    this._buildProgressList();
    viewer.configureHotspots?.(config);
    this.active = true;
    viewer.setIdleAutoRotate(false); // 探索模式关闭空闲自旋，避免热点随模型转走
    if (this.el.block) this.el.block.hidden = false;
    if (this.el.total) this.el.total.textContent = String(this.mainIds.length);
    if (this.el.structureBtn) this.el.structureBtn.hidden = !config.referenceImage;
    if (this.el.smTitle) this.el.smTitle.textContent = `${config.title} · 完整结构图`;
    if (this.el.smImg && config.referenceImage) {
      this.el.smImg.src = config.referenceImage;
      this.el.smImg.alt = `${config.title}完整结构图`;
    }
    this._setHint('指向文物，发现结构线索');
    this._renderProgress();
    this._rafId = requestAnimationFrame(this._tick);
  }

  deactivate() {
    this._progressWriter.flush();
    this.active = false;
    this.controller.reset();
    if (this._rafId) cancelAnimationFrame(this._rafId);
    if (this.el.block) this.el.block.hidden = true;
    if (this.el.cursor) this.el.cursor.style.opacity = '0';
    this._hidePreview();
    this._closeStructure();
    this.partViewer?.hide();
    this.lastNdc = null;
    this.viewer = null;
    this.config = null;
    this.mainIds = [];
    this.hitNodeMap = {};
    this._artifactId = null;
  }

  suspend() {
    if (!this.active) return;
    this.active = false;
    this.controller.reset();
    if (this._rafId) cancelAnimationFrame(this._rafId);
    if (this.el.block) this.el.block.hidden = true;
    if (this.el.cursor) this.el.cursor.style.opacity = '0';
    this._hidePreview();
    this._closeStructure();
    this.partViewer?.hide();
    this.lastNdc = null;
  }

  resume() {
    if (this.active || !this.viewer || !this.config) return;
    this.active = true;
    if (this.el.block) this.el.block.hidden = false;
    this._renderProgress();
    this._rafId = requestAnimationFrame(this._tick);
  }

  // ─── 鼠标接入（由 main.js 调用）───
  // 鼠标移动：更新光标 NDC（悬停检测走同一 tick）
  pointerMove(ndcX, ndcY) {
    if (!this.active) return;
    this.lastNdc = { x: ndcX, y: ndcY };
    this._cursorSource = 'pointer';
  }

  // 鼠标点击 / 触摸点按：命中热点则直接打开详情
  pointerConfirm(ndcX, ndcY) {
    if (!this.active || !this.viewer) return false;
    if (this.controller.state === ExploreState.PART_DETAIL) return false;
    const hitName = this.viewer.raycastHotspot({ x: ndcX, y: ndcY });
    const hotspot = hitName ? this.hitNodeMap[hitName] : null;
    if (!hotspot) return false;
    this.lastNdc = { x: ndcX, y: ndcY };
    // 保证状态机持有该热点后确认打开
    this.controller.update(hotspot, performance.now());
    if (this.controller.hotspot?.id === hotspot.id) {
      this.controller.confirm();
    } else {
      // 冷却等原因未进入 HOVER：强制打开
      this.controller.hotspot = hotspot;
      this.controller.state = ExploreState.HOTSPOT_HOVER;
      this.controller.confirm();
    }
    return true;
  }

  // ─── 每帧：射线检测 + 状态机 + 光标 DOM ───
  _tick() {
    if (!this.active) return;
    this._rafId = requestAnimationFrame(this._tick);
    if (!this.viewer) return;
    const now = performance.now();

    if (this.controller.state !== ExploreState.PART_DETAIL && this.lastNdc) {
      const hitName = this.viewer.raycastHotspot(this.lastNdc);
      this.controller.update(hitName ? this.hitNodeMap[hitName] || null : null, now);
    }
    this._updateCursorDom(now);
  }

  _updateCursorDom(now) {
    const cursor = this.el.cursor;
    if (!cursor || !this.lastNdc) return;

    const progress = this.controller.progress(now);
    const gestureFresh = this._cursorSource === 'gesture' && now - this._lastCursorAt < 400;
    // 手势模式常显光标；鼠标模式仅在停留计时时显示进度环
    const visible = gestureFresh || (this._cursorSource === 'pointer' && progress > 0 && progress < 1);
    cursor.style.opacity = visible ? '1' : '0';
    if (!visible) return;

    const rect = this._canvasRect();
    if (!rect) return;
    const px = rect.left + ((this.lastNdc.x + 1) / 2) * rect.width;
    const py = rect.top + ((1 - this.lastNdc.y) / 2) * rect.height;
    cursor.style.transform = `translate(${px}px, ${py}px)`;

    // 圆形停留进度（SVG 环 stroke-dashoffset）
    if (this.el.cursorRing) {
      const C = 100.5; // 2πr, r=16
      this.el.cursorRing.style.strokeDashoffset = String(C * (1 - progress));
    }

    // 预览浮层跟随光标
    if (this.el.preview?.classList.contains('is-visible')) {
      this.el.preview.style.transform = `translate(${px + 22}px, ${py - 10}px)`;
    }
  }

  _canvasRect() {
    const canvas = this.doc.querySelector('.model-canvas-wrap canvas');
    return canvas ? canvas.getBoundingClientRect() : null;
  }

  // ─── 状态机回调 ───
  _onHoverStart(h) {
    this.viewer?.showHotspotHighlight(h, 'hover');
    this._setHint(`正在观察：${h.label}`);
  }

  _onHoverEnd() {
    this.viewer?.clearHotspotHighlight();
    this._hidePreview();
    this._setHint('指向文物，发现结构线索');
  }

  _onPreview(h) {
    this.viewer?.showHotspotHighlight(h, 'active');
    if (this.el.preview) {
      this.el.previewName.textContent = h.label;
      this.el.previewHint.textContent = h.childTitle;
      this.el.preview.classList.add('is-visible');
    }
    this._showPreviewModel(h);
    if (this.progress.get(h.id) === 'none') {
      this.progress.set(h.id, 'previewed');
      this._renderProgress();
    }
    this._setHint('握拳或点击，查看详细介绍');
  }

  _hidePreview() {
    this.el.preview?.classList.remove('is-visible');
    if (this.el.previewModel) this.el.previewModel.hidden = true;
    this.previewPartViewer?.hide();
  }

  _showPreviewModel(h) {
    if (!this.el.previewModel || !h.partModel) return;
    this.el.previewModel.hidden = false;
    if (!this.previewPartViewer) this.previewPartViewer = new PartViewer(this.el.previewModel);
    this.previewPartViewer.show(h.partModel).catch((error) => {
      console.warn('[观·藏] 热点部件预览加载失败：', error);
      this.el.previewModel.hidden = true;
    });
  }

  _onDetailOpen(h) {
    this.viewer?.lockExplore(); // 锁定主模型旋转，保持当前角度
    this._hidePreview();
    this._fillPanel(h);
    this.el.panel?.classList.add('is-open');
    this.el.panel?.setAttribute('aria-hidden', 'false');
    if (this.progress.get(h.id) === 'previewed' || this.progress.get(h.id) === 'none') {
      this.progress.set(h.id, 'viewed');
      this._renderProgress();
    }
    if (this.el.smActivePart) this.el.smActivePart.textContent = `当前部位：${h.label}`;
    this._setHint('关闭详情后继续探索');
  }

  _onDetailClose() {
    this.el.panel?.classList.remove('is-open');
    this.el.panel?.setAttribute('aria-hidden', 'true');
    this.partViewer?.hide();
    this.viewer?.clearHotspotHighlight();
    this.viewer?.unlockExplore(); // 恢复旋转，保持打开面板前的角度（不回正）
    if (this.el.smActivePart) this.el.smActivePart.textContent = '';
    this._setHint('指向文物，发现结构线索');
  }

  // ─── 详情面板内容（全部由配置驱动）───
  _fillPanel(h) {
    this.el.pdChildTitle.textContent = h.childTitle || '';
    this.el.pdLabel.textContent = h.label || '';
    this.el.pdPosition.textContent = h.positionHint || '';
    this.el.pdTerms.innerHTML = (h.terms || [])
      .map((t) => `<span class="pd-term">${t}</span>`).join('');
    this.el.pdKnowledge.textContent = h.knowledge || '结构说明待补充';
    this.el.pdStory.textContent = h.story || '故事内容待补充';
    this.el.pdCollect.textContent = '加入我的发现';
    this.el.pdCollect.disabled = this.progress.get(h.id) === 'collected';
    if (this.el.pdCollect.disabled) this.el.pdCollect.textContent = '已加入我的发现 ✓';

    // 部件模型优先，其次局部图片
    const wrap = this.el.pdViewer;
    wrap.querySelectorAll('img.pd-detail-img').forEach((n) => n.remove());
    if (h.partModel) {
      if (!this.partViewer) this.partViewer = new PartViewer(wrap);
      this.partViewer.renderer.domElement.style.display = '';
      wrap.classList.remove('is-image');
      this.partViewer.show(h.partModel).catch((err) => {
        console.warn('[观·藏] 部件模型加载失败：', err);
      });
    } else {
      this.partViewer?.hide();
      if (this.partViewer) this.partViewer.renderer.domElement.style.display = 'none';
      wrap.classList.add('is-image');
      const img = (h.detailImages || [])[0];
      if (img) {
        wrap.insertAdjacentHTML('beforeend',
          `<img class="pd-detail-img" src="${img}" alt="${h.label}" draggable="false" />`);
      }
    }
  }

  // ─── 左侧进度（铭牌网格 + 进度轨道）───
  _buildProgressList() {
    if (!this.el.list) return;
    const items = this.mainIds.map((id, i) => {
      const h = this.config?.hotspots.find((x) => x.id === id);
      const num = String(i + 1).padStart(2, '0');
      return `<li class="explore-item" data-id="${id}" data-status="none">
        <span class="ei-dot" aria-hidden="true"></span>
        <span class="ei-num">${num}</span>
        <span class="ei-name">${h?.label || id}</span>
        <span class="ei-status" data-status="none">未发现</span>
      </li>`;
    });
    this.el.list.innerHTML = items.join('');
    if (this.el.track) {
      this.el.track.innerHTML = this.mainIds
        .map((id) => `<span class="ebp-seg" data-id="${id}" data-status="none"></span>`)
        .join('');
    }
  }

  _renderProgress() {
    if (!this.el.list) return;
    let found = 0;
    this.el.list.querySelectorAll('.explore-item').forEach((li) => {
      const status = this.progress.get(li.dataset.id) || 'none';
      if (status !== 'none') found++;
      li.dataset.status = status;
      const badge = li.querySelector('.ei-status');
      badge.dataset.status = status;
      badge.textContent = STATUS_LABEL[status];
      li.classList.toggle('is-found', status !== 'none');
    });
    this.el.track?.querySelectorAll('.ebp-seg').forEach((seg) => {
      seg.dataset.status = this.progress.get(seg.dataset.id) || 'none';
    });
    if (this.el.count) this.el.count.textContent = String(found);
    if (this._artifactId) this._progressWriter.schedule({ artifactId: this._artifactId, entries: [...this.progress] });
    this.onProgress?.(this.progressSummary());
  }

  progressSummary() {
    const discovered = this.mainIds.filter((id) => (this.progress.get(id) || 'none') !== 'none');
    return { count: discovered.length, total: this.mainIds.length, discovered };
  }

  resetProgress() {
    if (!this._artifactId) return;
    this.progress = new Map(this.mainIds.map((id) => [id, 'none']));
    this._progressByArtifact.set(this._artifactId, this.progress);
    this.controller.reset();
    this._hidePreview();
    this._renderProgress();
    this._progressWriter.flush();
  }

  setContentDepth(depth, refreshPanel = true) {
    this.contentDepth = depth === 'research' ? 'research' : 'basic';
    if (!this.config?.hotspots) return;
    for (const hotspot of this.config.hotspots) {
      hotspot.knowledge = hotspot.knowledgeByDepth?.[this.contentDepth] || hotspot.knowledge;
      hotspot.story = hotspot.storyByDepth?.[this.contentDepth] || hotspot.story;
    }
    if (refreshPanel && this.el.panel?.classList.contains('is-open') && this.controller.hotspot) {
      this._fillPanel(this.controller.hotspot);
    }
  }

  _setHint(text) {
    if (this.el.hint) this.el.hint.textContent = text;
  }

  // ─── 完整结构图弹层（缩放 + 拖动）───
  _openStructure() {
    if (!this.el.modal || !this.config?.referenceImage) return;
    this.el.modal.hidden = false;
    this._smScale = 1; this._smX = 0; this._smY = 0;
    this._applySmTransform();
    const h = this.controller.hotspot;
    if (this.el.smActivePart) {
      this.el.smActivePart.textContent = h ? `当前部位：${h.label}` : '';
    }
  }

  _closeStructure() {
    if (this.el.modal) this.el.modal.hidden = true;
  }

  _initStructurePanZoom() {
    const wrap = this.el.smImgWrap;
    if (!wrap) return;
    this._smScale = 1; this._smX = 0; this._smY = 0;
    let dragging = false, lx = 0, ly = 0;

    wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      const dir = e.deltaY > 0 ? -1 : 1;
      this._smScale = Math.max(0.5, Math.min(4, this._smScale + dir * 0.2));
      this._applySmTransform();
    }, { passive: false });

    wrap.addEventListener('pointerdown', (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this._smX += e.clientX - lx;
      this._smY += e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      this._applySmTransform();
    });
    const end = () => { dragging = false; };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
  }

  _applySmTransform() {
    if (this.el.smImg) {
      this.el.smImg.style.transform =
        `translate(${this._smX}px, ${this._smY}px) scale(${this._smScale})`;
    }
  }
}
