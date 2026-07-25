// 统一事件总线：三种输入源（戒指 / 摄像头 / 指针）都把动作归一化后派发到这里，
// 展示层只订阅归一化事件，不感知输入来源。
//
// 归一化事件类型：
//   rotate_front / rotate_back  切换文物（下一件 / 上一件）
//   wave                        收藏 / 触发
//   click                       确认 / 看铭文
//   double_click                详情 / 生成
//   tilt {x,y}                  视差运镜
//   game_gesture {gestureId,label}  玩法手势（宫商角徵羽 / 抓取）
//   beat {t,strength}           食指向下叩击形成的节奏拍点
//
// 事件对象统一形如 { type, source, payload }

const listeners = new Map();

export const EventBus = {
  on(type, handler) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(handler);
    return () => this.off(type, handler);
  },
  off(type, handler) {
    listeners.get(type)?.delete(handler);
  },
  emit(type, payload = {}, source = 'unknown') {
    const evt = { type, source, payload, at: performance.now() };
    listeners.get(type)?.forEach((h) => h(evt));
    listeners.get('*')?.forEach((h) => h(evt));
  },
};

// 归一化事件常量，供各输入源与展示层引用，避免拼写漂移。
export const GestureEvent = {
  ROTATE_FRONT: 'rotate_front',
  ROTATE_BACK: 'rotate_back',
  WAVE: 'wave',
  CLICK: 'click',
  DOUBLE_CLICK: 'double_click',
  TILT: 'tilt',
  GAME_GESTURE: 'game_gesture',
  BEAT: 'beat',
  // 单手掌心位移增量（驱动模型旋转）
  HAND_MOVE: 'hand_move',
  // 单手掌心绝对位置（NDC 坐标，驱动 Raycaster 拾取）
  HAND_POSITION: 'hand_position',
  // 双手旋转
  TWO_HAND_ROTATE: 'two_hand_rotate',
  // 统一模型旋转（键盘/鼠标共用）{dy, dp}
  MODEL_ROTATE: 'model_rotate',
  // 缩放（鼠标滚轮 / 双手开合）{delta}
  ZOOM: 'zoom',
  // 回正视角
  RESET_VIEW: 'reset_view',
  // 探索光标（食指指尖 / 鼠标移动）{ndcX, ndcY}
  CURSOR_MOVE: 'cursor_move',
  // 确认当前热点（握拳 / 点击）
  CONFIRM: 'confirm',
  // 调试面板开关
  TOGGLE_DEBUG: 'toggle_debug',
};

// 音频协调事件：戒指录音 / 录音回放 / 文物语音讲解模块发出，
// 背景音乐模块订阅后自动降低 / 恢复音量（duck / restore）。
export const AudioEvent = {
  RECORDING_STARTED: 'recording_started',
  RECORDING_ENDED: 'recording_ended',
  RECORDING_FAILED: 'recording_failed',
  PLAYBACK_STARTED: 'playback_started',   // 正在播放用户录音
  PLAYBACK_ENDED: 'playback_ended',
  NARRATION_STARTED: 'narration_started', // 正在播放文物语音讲解
  NARRATION_ENDED: 'narration_ended',
};
