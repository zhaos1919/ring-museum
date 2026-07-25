// 《逆锈者》游戏页入口：实例化 StoryMode + 输入源。
// 无摄像头时可用数字键 1/2/3 模拟手指点数（映射到 game_gesture），空格键模拟节奏敲击（beat）；
// 序章教学：Q/E 模拟转动环游（orbit）、F 模拟握拳凝定（fist）、T 模拟倾掌托举（tilt）。便于无摄像头测试。
import { StoryMode } from './src/story/story-mode.js';
import { startPointerSource } from './src/input/pointer-source.js';
import { startCameraSource } from './src/input/camera-source.js';
import { EventBus, GestureEvent } from './src/input/event-bus.js';
import { unlockAudio } from './src/audio/chime.js';

const story = new StoryMode(document);
story.start();
window.story = story;

startPointerSource(document.querySelector('#storyStage'));
startCameraSource({
  video: document.querySelector('#camVideo'),
  canvas: document.querySelector('#camCanvas'),
  badge: document.querySelector('#gestureBadge'),
  status: document.querySelector('#modeHint'),
}).catch((err) => {
  console.warn('[逆锈者] 手势启动失败，可用数字键 1/2/3 测试：', err);
  document.querySelector('#modeHint').textContent = '手势不可用 · 键盘 1/2/3';
});

// 调试：数字键模拟点数手势
const KEY_GESTURE = { '1': 'one_finger', '2': 'two_fingers', '3': 'three_fingers' };
window.addEventListener('keydown', (e) => {
  unlockAudio();
  const g = KEY_GESTURE[e.key];
  if (g) EventBus.emit(GestureEvent.GAME_GESTURE, { gestureId: g, label: g }, 'debug-key');
  const k = e.key.toLowerCase();
  if (k === 'f') EventBus.emit(GestureEvent.GAME_GESTURE, { gestureId: 'fist', label: 'fist' }, 'debug-key');
  if (k === 't') EventBus.emit(GestureEvent.TILT, { x: 0, y: 0.3 }, 'debug-key');
  if (k === 'q' || k === 'e') EventBus.emit(GestureEvent.ORBIT, { delta: k === 'q' ? -0.3 : 0.3 }, 'debug-key');
  if (e.code === 'Space') {
    e.preventDefault();
    EventBus.emit(GestureEvent.BEAT, { t: performance.now(), strength: 0.8 }, 'debug-key');
  }
});

// 首个指针手势即解锁音频上下文（满足浏览器自动播放策略）。
window.addEventListener('pointerdown', () => unlockAudio(), { once: true });
