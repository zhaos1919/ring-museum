// 统一事件总线：三种输入源（戒指 / 摄像头 / 指针）都把动作归一化后派发到这里，
// 展示层只订阅归一化事件，不感知输入来源。
//
// 归一化事件类型：
//   rotate_front / rotate_back  切换文物（下一件 / 上一件）
//   wave                        收藏 / 触发
//   click                       确认 / 看铭文
//   double_click                详情 / 生成
//   tilt {x,y}                  视差运镜
//   orbit {delta}               连续转动角增量 → 文物 360° 环绕运镜
//   seal                        余音留声：录制声纹 → 生成个人几何图腾印章
//   game_gesture {gestureId,label}  玩法手势（点数手指 / 抓取）
//   dual_gesture {gestureId,label}  双手复合手势（拍手等）
//   beat {t, strength}          节奏敲击：空中弹指鸣钟（节奏窗口判定）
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
  ORBIT: 'orbit',
  SEAL: 'seal',
  GAME_GESTURE: 'game_gesture',
  DUAL_GESTURE: 'dual_gesture',
  BEAT: 'beat',
};
