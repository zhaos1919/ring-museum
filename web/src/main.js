// 入口：加载文物数据 → 实例化展台 → 统一输入管线 → 局部探索 → 调试面板。
// 所有输入源（手势/鼠标/键盘）通过 EventBus 汇入同一个模型控制器。
import { Stage } from './stage/stage.js';
import { startPointerSource } from './input/pointer-source.js';
import { startCameraSource } from './input/camera-source.js';
import { EventBus, GestureEvent } from './input/event-bus.js';
import { GC } from './input/gesture-config.js';
import { Explore } from './explore/explore.js';
import { loadArtifactExploration } from './data/artifactExplorations.js';
import { bgm, mountMusicToggle } from './audio/background-music.js';
import { InteractiMuseStory } from './story/interactimuse.js';
import { HoumuwuStory } from './story/houmuwu-story.js';
import { initRingAudioBridge, mountRingStatusIndicator } from './input/ring-audio-bridge.js';

async function boot() {
  const ringStatus = await initRingAudioBridge();
  mountRingStatusIndicator(document.querySelector('#ringStatus'), ringStatus);
  const res = await fetch('/artifacts.json');
  const data = await res.json();

  const stage = new Stage(document, data.artifacts, data.meta);
  stage.mount();
  window.__interactiMuseBooted = true;
  // 尽早暴露展台，摄像头权限等待期间也可进行模型诊断与降级交互。
  if (import.meta.env.DEV) window.stage = stage;

  // ─── 场景切换 & 导航按钮 ───
  document.querySelectorAll('.scene-tab').forEach((tab) => {
    tab.addEventListener('click', () => stage.setScene(tab.dataset.scene));
  });
  document.querySelector('#navPrev').addEventListener('click', () => stage.prev());
  document.querySelector('#navNext').addEventListener('click', () => stage.next());

  // ─── 背景音乐（全局单例，仅用户点击后播放）───
  mountMusicToggle(document);
  if (import.meta.env.DEV) window.__bgm = bgm; // 仅开发环境调试钩子

  // ─── 兜底指针输入源 ───
  startPointerSource(stage.el.stage);

  // ─── 摄像头手势输入源 ───
  const modeHint = document.querySelector('#modeHint');
  startCameraSource({
    video: document.querySelector('#camVideo'),
    canvas: document.querySelector('#camCanvas'),
    badge: document.querySelector('#gestureBadge'),
    status: modeHint,
  }).catch((err) => {
    console.warn('[观·藏] 手势识别启动失败，回退指针操作：', err);
    modeHint.textContent = '手势不可用 · 指针操作';
  });

  // ═══════════════════════════════════════════════════════
  // 局部探索（由文物配置启用，完整模型始终在中央）
  // ═══════════════════════════════════════════════════════
  const explore = new Explore(document);
  const muse = new InteractiMuseStory(document, { stage, explore });
  const houmuwuStory = new HoumuwuStory(document, { explore });
  const activeStory = () => muse.active ? muse : (houmuwuStory.active ? houmuwuStory : null);
  stage.onViewerReady = async (viewer, artifact) => {
    muse.clearViewer();
    houmuwuStory.clearViewer();
    const config = await loadArtifactExploration(artifact).catch((error) => {
      console.warn('[观·藏] 热点配置加载失败：', error);
      return null;
    });
    if (!config || stage.viewer !== viewer) {
      explore.deactivate();
      return;
    }
    explore.activate(viewer, config);
    if (artifact.id === 'bronze-wine-cup') muse.setViewer(viewer, config);
    if (artifact.id === 'houmuwu-ding') houmuwuStory.setViewer(viewer, config);
  };
  stage.onViewerHidden = () => {
    explore.deactivate();
    muse.clearViewer();
    houmuwuStory.clearViewer();
  };
  if (import.meta.env.DEV) window.__explore = explore; // 仅开发环境调试钩子

  // ═══════════════════════════════════════════════════════
  // 统一事件订阅 → 驱动模型控制器
  // ═══════════════════════════════════════════════════════

  // 文物切换（导航按钮/双手指向 → 已保留）
  EventBus.on(GestureEvent.ROTATE_FRONT, () => stage.next());
  EventBus.on(GestureEvent.ROTATE_BACK, () => stage.prev());

  // TILT → 仅背景视差
  EventBus.on(GestureEvent.TILT, (e) => stage.applyTilt(e.payload));

  // ─── 手势 HAND_MOVE（仅 open_palm 发出）→ 模型旋转 ───
  EventBus.on(GestureEvent.HAND_MOVE, (e) => {
    if (!stage.viewer) return;
    const story = activeStory();
    if (story && !story.allowsModelMotion?.()) return;
    const { dx, dy } = e.payload;
    stage.viewer.rotateBy(
      dx * GC.yawSensitivity,
      dy * GC.pitchSensitivity
    );
  });

  // ─── 双手旋转 → 模型旋转 ───
  EventBus.on(GestureEvent.TWO_HAND_ROTATE, (e) => {
    if (!stage.viewer) return;
    const story = activeStory();
    if (story && !story.allowsModelMotion?.()) return;
    stage.viewer.rotateBy(e.payload.delta, 0);
  });

  // ─── 键盘 MODEL_ROTATE → 模型旋转 ───
  EventBus.on(GestureEvent.MODEL_ROTATE, (e) => {
    if (!stage.viewer) return;
    stage.viewer.rotateBy(e.payload.dy, e.payload.dp);
  });

  // ─── 缩放（鼠标滚轮 / 双手开合）───
  EventBus.on(GestureEvent.ZOOM, (e) => {
    if (!stage.viewer) return;
    stage.viewer.zoomStep(e.payload.delta);
  });

  // ─── 回正（R 键 / 按钮 / 比耶手势）───
  EventBus.on(GestureEvent.RESET_VIEW, () => {
    if (!stage.viewer) return;
    stage.viewer.resetView();
  });

  // 比耶手势 → 也触发回正
  EventBus.on(GestureEvent.GAME_GESTURE, (e) => {
    if (!stage.viewer) return;
    if (activeStory()) return;
    if (e.payload.gestureId === 'two_fingers') {
      stage.viewer.resetView();
    }
  });

  // ─── 手势探索光标/确认由 explore 模块订阅 CURSOR_MOVE / CONFIRM 处理 ───

  // ═══════════════════════════════════════════════════════
  // 鼠标交互（拖拽旋转 + 悬停探索 + 点击确认）
  // ═══════════════════════════════════════════════════════
  const stageEl = document.querySelector('#stage');
  let isDragging = false;
  let dragStartX = 0, dragStartY = 0;
  let lastX = 0, lastY = 0;
  const DRAG_THRESHOLD = 4;

  function getCanvasRect() {
    const canvas = stageEl.querySelector('.model-canvas-wrap canvas');
    return canvas ? canvas.getBoundingClientRect() : null;
  }
  function screenToNDC(clientX, clientY, rect) {
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  stageEl.addEventListener('mousedown', (e) => {
    if (!stage.viewer) return;
    isDragging = false;
    dragStartX = e.clientX; dragStartY = e.clientY;
    lastX = e.clientX; lastY = e.clientY;
    e.preventDefault();
  });

  stageEl.addEventListener('mousemove', (e) => {
    if (!stage.viewer) return;
    if (e.buttons === 1) {
      const totalMove = Math.abs(e.clientX - dragStartX) + Math.abs(e.clientY - dragStartY);
      if (totalMove > DRAG_THRESHOLD) isDragging = true;
      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        stage.viewer.rotateBy(dx * 0.015, dy * 0.008);
        lastX = e.clientX; lastY = e.clientY;
      }
      return;
    }
    // 非拖拽：鼠标移动 → 探索悬停检测（与食指光标同一条链路）
    if (explore.active) {
      const rect = getCanvasRect();
      if (rect) {
        const ndc = screenToNDC(e.clientX, e.clientY, rect);
        explore.pointerMove(ndc.x, ndc.y);
      }
    }
  });

  stageEl.addEventListener('mouseup', (e) => {
    if (!stage.viewer) return;
    if (!isDragging) {
      const rect = getCanvasRect();
      if (rect) {
        const ndc = screenToNDC(e.clientX, e.clientY, rect);
        if (!(muse.active && muse.handlePick(ndc))) {
          explore.pointerConfirm(ndc.x, ndc.y); // 点击命中热点 → 直接打开详情
        }
      }
    }
    isDragging = false;
  });

  stageEl.addEventListener('mouseleave', () => { isDragging = false; });

  // ─── 触摸交互 ───
  let touchStartX = 0, touchStartY = 0;
  let touchStartTime = 0;

  stageEl.addEventListener('touchstart', (e) => {
    if (!stage.viewer || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX; touchStartY = e.touches[0].clientY;
    touchStartTime = Date.now();
    lastX = touchStartX; lastY = touchStartY;
  }, { passive: true });

  stageEl.addEventListener('touchmove', (e) => {
    if (!stage.viewer || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - lastX;
    const dy = e.touches[0].clientY - lastY;
    stage.viewer.rotateBy(dx * 0.015, dy * 0.008);
    lastX = e.touches[0].clientX; lastY = e.touches[0].clientY;
  }, { passive: true });

  stageEl.addEventListener('touchend', (e) => {
    if (!stage.viewer) return;
    const totalMove = Math.abs(lastX - touchStartX) + Math.abs(lastY - touchStartY);
    const elapsed = Date.now() - touchStartTime;
    if (elapsed < 300 && totalMove < 15) {
      const rect = getCanvasRect();
      if (rect) {
        const ndc = screenToNDC(touchStartX, touchStartY, rect);
        explore.pointerConfirm(ndc.x, ndc.y);
      }
    }
  }, { passive: true });

  // ═══════════════════════════════════════════════════════
  // 回正按钮
  // ═══════════════════════════════════════════════════════
  const resetBtn = document.querySelector('#resetBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (stage.viewer) {
        stage.viewer.resetView();
      }
    });
  }

  // ═══════════════════════════════════════════════════════
  // 调试面板（按 D 开关）
  // ═══════════════════════════════════════════════════════
  const debugPanel = document.querySelector('#debugPanel');
  let debugVisible = false;
  let threeFps = 0;
  let threeFrameCount = 0;
  let threeFpsTimer = performance.now();

  EventBus.on(GestureEvent.TOGGLE_DEBUG, () => {
    debugVisible = !debugVisible;
    if (debugPanel) {
      debugPanel.style.display = debugVisible ? 'block' : 'none';
    }
  });

  // 调试面板刷新（每 500ms 更新一次，避免频繁 DOM 操作）
  setInterval(() => {
    if (!debugVisible || !debugPanel) return;
    const v = stage.viewer;
    const g = window.__gestureDebug || {};

    // Three.js FPS
    const now = performance.now();
    threeFps = Math.round(threeFrameCount / ((now - threeFpsTimer) / 1000));
    threeFrameCount = 0;
    threeFpsTimer = now;

    const info = v ? v.debugInfo : {};
    const lines = [
      `手势状态: ${g.state || '-'}`,
      `原始手势: ${g.rawGesture || '-'}`,
      `稳定手势: ${g.stableGesture || '-'}`,
      `平滑掌心: ${g.smoothX?.toFixed(3) || '-'}, ${g.smoothY?.toFixed(3) || '-'}`,
      `锚点: ${g.anchorX?.toFixed(3) || '-'}, ${g.anchorY?.toFixed(3) || '-'}`,
      `targetYaw: ${(info.targetYaw || 0).toFixed(3)}`,
      `targetPitch: ${(info.targetPitch || 0).toFixed(3)}`,
      `currentYaw: ${(info.currentYaw || 0).toFixed(3)}`,
      `currentPitch: ${(info.currentPitch || 0).toFixed(3)}`,
      `zoom: ${(info.zoom || 1).toFixed(3)}`,
      `自动旋转: ${info.autoRotate ? 'ON' : 'OFF'}`,
      `回正中: ${info.resetting ? 'YES' : 'NO'}`,
      `手势FPS: ${g.detectFps || 0}`,
      `Three.js FPS: ${threeFps}`,
    ];
    debugPanel.textContent = lines.join('\n');
  }, 500);

  // Three.js FPS 计数钩子（在 rAF 中计数）
  function countThreeFrame() {
    threeFrameCount++;
    requestAnimationFrame(countThreeFrame);
  }
  requestAnimationFrame(countThreeFrame);

  // 调试：控制台可用 window.stage 手动切换
  window.stage = stage;
}

boot().catch((err) => {
  console.error('[观·藏] 启动失败：', err);
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div style="position:fixed;bottom:16px;left:16px;background:#e7402e;color:#fff;padding:12px 16px;font-weight:bold">启动失败：${err.message}</div>`
  );
});
