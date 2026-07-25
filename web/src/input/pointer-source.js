// 指针输入源（兜底）：键盘 / 滚轮 / 鼠标移动 → 归一化事件。
// 方向键：旋转模型（非切换文物）
// R：回正  D：调试面板  滚轮：缩放
import { EventBus, GestureEvent } from './event-bus.js';
import { GC, DEG } from './gesture-config.js';

const SOURCE = 'pointer';

export function startPointerSource(stageEl) {
  // 键盘
  window.addEventListener('keydown', (e) => {
    switch (e.key) {
      case 'ArrowLeft':
        EventBus.emit(GestureEvent.MODEL_ROTATE, { dy: -0.05, dp: 0 }, SOURCE);
        break;
      case 'ArrowRight':
        EventBus.emit(GestureEvent.MODEL_ROTATE, { dy: 0.05, dp: 0 }, SOURCE);
        break;
      case 'ArrowUp':
        EventBus.emit(GestureEvent.MODEL_ROTATE, { dy: 0, dp: -3 * DEG }, SOURCE);
        break;
      case 'ArrowDown':
        EventBus.emit(GestureEvent.MODEL_ROTATE, { dy: 0, dp: 3 * DEG }, SOURCE);
        break;
      case 'r': case 'R':
        EventBus.emit(GestureEvent.RESET_VIEW, {}, SOURCE);
        break;
      case 'd': case 'D':
        EventBus.emit(GestureEvent.TOGGLE_DEBUG, {}, SOURCE);
        break;
      case '1': case '2': case '3':
        EventBus.emit(GestureEvent.GAME_GESTURE, {
          gestureId: `${e.key === '1' ? 'one' : e.key === '2' ? 'two' : 'three'}_finger${e.key === '1' ? '' : 's'}`,
        }, SOURCE);
        break;
      case ' ':
        e.preventDefault();
        EventBus.emit(GestureEvent.BEAT, { t: performance.now(), strength: 0.8 }, SOURCE);
        break;
    }
  });

  // 滚轮 → 缩放（节流）
  let wheelLock = false;
  window.addEventListener('wheel', (e) => {
    if (wheelLock) return;
    wheelLock = true;
    setTimeout(() => (wheelLock = false), 120);
    const delta = e.deltaY > 0 ? -1 : 1;
    EventBus.emit(GestureEvent.ZOOM, { delta }, SOURCE);
  }, { passive: true });

  // 鼠标移动 → tilt（仅背景视差），归一化到 [-1,1]
  stageEl.addEventListener('mousemove', (e) => {
    const r = stageEl.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    EventBus.emit(GestureEvent.TILT, { x, y }, SOURCE);
  });
}
