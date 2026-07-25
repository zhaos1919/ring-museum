// 入口：加载文物数据 → 实例化 2.5D 展台 → 绑定导航与输入源。
// 展示层只订阅归一化事件（EventBus），不感知输入来源（戒指 / 摄像头 / 指针）。
import { Stage } from './stage/stage.js';
import { Curtain } from './stage/curtain.js';
import { VoiceSeal } from './audio/voice-seal.js';
import { startPointerSource } from './input/pointer-source.js';
import { startCameraSource } from './input/camera-source.js';
import { EventBus, GestureEvent } from './input/event-bus.js';

async function boot() {
  const res = await fetch('/artifacts.json');
  const data = await res.json();

  const stage = new Stage(document, data.artifacts, data.meta);
  stage.mount();

  const curtain = new Curtain(document.querySelector('#curtain'));
  const curtainTitle = document.querySelector('#curtainTitle');

  // 场景切换（顶栏 tab）
  document.querySelectorAll('.scene-tab').forEach((tab) => {
    tab.addEventListener('click', () => stage.setScene(tab.dataset.scene));
  });

  // 左右导航按钮
  document.querySelector('#navPrev').addEventListener('click', () => stage.prev());
  document.querySelector('#navNext').addEventListener('click', () => stage.next());

  // 兜底指针输入源（键盘 / 滚轮 / 鼠标移动）
  startPointerSource(stage.el.stage);

  // 摄像头手势输入源（保底主路线；失败时静默回退到指针）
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

  // 订阅归一化事件 → 驱动展台
  EventBus.on(GestureEvent.ROTATE_FRONT, () => stage.next());
  EventBus.on(GestureEvent.ROTATE_BACK, () => stage.prev());
  EventBus.on(GestureEvent.TILT, (e) => stage.applyTilt(e.payload));

  // 「转动即环游」：连续转动角增量 → 文物 360° 环绕运镜（戒指 IMU 100Hz / 鼠标拖拽 / Q E）
  EventBus.on(GestureEvent.ORBIT, (e) => stage.applyOrbit(e.payload?.delta ?? 0));

  // 「挥袖过场」：挥手 → 绸缎幕布甩开，切换展厅章节（场景）
  // amplitude 由输入源提供（戒指 IMU 幅度 / 摄像头挥速），缺省用中等力度。
  let curtainLock = false;
  EventBus.on(GestureEvent.WAVE, (e) => {
    if (curtainLock) return;
    const dir = e.payload?.dir ?? 1;
    const target = stage.cycleScene(dir);
    if (!target) return;
    curtainLock = true;
    curtainTitle.textContent = target.name;
    curtain.play({
      dir,
      amplitude: e.payload?.amplitude ?? 0.6,
      onReveal: () => stage.setScene(target.id, { animate: false }),
    });
    setTimeout(() => { curtainLock = false; }, 1600);
  });

  // 玩法手势：M1 测试期先打日志 + 徽章闪烁，后续接入编钟 / 召唤玩法
  EventBus.on(GestureEvent.GAME_GESTURE, (e) => {
    console.log(`[观·藏] 手势 ${e.payload.gestureId}（${e.payload.label}）来源 ${e.source}`);
  });

  // 双手复合手势（拍手等）：M1 测试期先打日志，后续接入编钟合奏玩法
  EventBus.on(GestureEvent.DUAL_GESTURE, (e) => {
    console.log(`[观·藏] 双手手势 ${e.payload.gestureId}（${e.payload.label}）来源 ${e.source}`);
  });

  // 「余音留声」：录制孩子一句话 → 声纹转孟菲斯几何图腾，贴在当前文物旁作签名。
  const seal = new VoiceSeal();
  const sealBtn = document.querySelector('#sealBtn');
  const sealShelf = document.querySelector('#sealShelf');
  async function runVoiceSeal() {
    if (seal.recording) return;
    sealBtn.classList.add('is-recording');
    sealBtn.textContent = '🔴 聆听中…';
    try {
      const feat = await seal.record({ ms: 2600 });
      const badge = document.createElement('div');
      badge.className = 'seal-badge pop';
      badge.title = `${stage.list[stage.index]?.name || '文物'} · 声纹签名`;
      badge.innerHTML = seal.buildTotem(feat);
      sealShelf.appendChild(badge);
      // 最多陈列 6 枚，超出移除最早的
      while (sealShelf.children.length > 6) sealShelf.removeChild(sealShelf.firstChild);
      console.log('[观·藏] 声纹印章生成', feat);
    } catch (err) {
      console.warn('[观·藏] 麦克风不可用，无法留声：', err);
      sealBtn.textContent = '🎤 麦克风不可用';
      setTimeout(() => { sealBtn.textContent = '🎤 余音留声'; }, 1800);
      sealBtn.classList.remove('is-recording');
      return;
    }
    sealBtn.classList.remove('is-recording');
    sealBtn.textContent = '🎤 余音留声';
  }
  sealBtn.addEventListener('click', runVoiceSeal);
  EventBus.on(GestureEvent.SEAL, runVoiceSeal);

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
