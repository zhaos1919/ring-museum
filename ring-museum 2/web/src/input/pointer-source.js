// 指针输入源（兜底）：键盘方向键 / 滚轮 / 点击 / 鼠标移动 → 归一化事件。
// 这是三源中最先可用的一条，保证任何环境下展厅都能操作。
import { EventBus, GestureEvent } from './event-bus.js';

const SOURCE = 'pointer';

export function startPointerSource(stageEl) {
  // 键盘方向键切换文物
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      EventBus.emit(GestureEvent.ROTATE_FRONT, {}, SOURCE);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      EventBus.emit(GestureEvent.ROTATE_BACK, {}, SOURCE);
    } else if (e.key === 'Enter' || e.key === ' ') {
      EventBus.emit(GestureEvent.CLICK, {}, SOURCE);
    } else if (e.key === 'w' || e.key === 'W') {
      // 挥袖过场（章节翻页）：Shift 反向；键盘用固定中高力度
      EventBus.emit(GestureEvent.WAVE, { dir: e.shiftKey ? -1 : 1, amplitude: 0.7 }, SOURCE);
    } else if (e.key === 'q' || e.key === 'Q') {
      // 转动即环游：逆时针微调
      EventBus.emit(GestureEvent.ORBIT, { delta: -12 }, SOURCE);
    } else if (e.key === 'e' || e.key === 'E') {
      // 转动即环游：顺时针微调
      EventBus.emit(GestureEvent.ORBIT, { delta: 12 }, SOURCE);
    } else if (e.key === 'r' || e.key === 'R') {
      // 余音留声：录制声纹 → 生成个人几何图腾印章
      EventBus.emit(GestureEvent.SEAL, {}, SOURCE);
    }
  });

  // 滚轮切换文物（节流，避免一次滚动连跳）
  let wheelLock = false;
  window.addEventListener('wheel', (e) => {
    if (wheelLock) return;
    wheelLock = true;
    setTimeout(() => (wheelLock = false), 420);
    if (e.deltaY > 0 || e.deltaX > 0) {
      EventBus.emit(GestureEvent.ROTATE_FRONT, {}, SOURCE);
    } else {
      EventBus.emit(GestureEvent.ROTATE_BACK, {}, SOURCE);
    }
  }, { passive: true });

  // 鼠标移动 → tilt（供视差运镜使用）；按住拖拽 → orbit（捻动文物）
  let dragging = false;
  let lastX = 0;
  stageEl.addEventListener('mousedown', (e) => {
    dragging = true;
    lastX = e.clientX;
    stageEl.style.cursor = 'grabbing';
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
    stageEl.style.cursor = '';
  });
  stageEl.addEventListener('mousemove', (e) => {
    if (dragging) {
      // 水平拖拽 1px ≈ 0.6° 环绕，连续流驱动 360° 运镜
      const delta = (e.clientX - lastX) * 0.6;
      lastX = e.clientX;
      if (delta) EventBus.emit(GestureEvent.ORBIT, { delta }, SOURCE);
      return;
    }
    const r = stageEl.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    EventBus.emit(GestureEvent.TILT, { x, y }, SOURCE);
  });
}
