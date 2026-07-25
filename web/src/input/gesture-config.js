// 手势控制集中配置：所有阈值、平滑参数、旋转限制统一在此调整。
// 修改本文件即可微调手感，无需翻找各模块代码。

export const GC = {
  // ─── 手势稳定状态机 ───
  // 同一手势需持续 N 帧后生效（3帧 ≈ 120ms，平衡响应速度与防误触）
  gestureConfirmFrames: 3,
  // 手势消失需持续 N 帧后才释放，短暂丢失保持当前状态
  gestureReleaseFrames: 5,
  // MediaPipe 置信度阈值（低于此值不触发控制）
  confidenceThreshold: 0.75,

  // ─── 手掌坐标平滑（EMA） ───
  palmEmaFactor: 0.3,
  // 移动死区（归一化坐标，约 5%）
  palmDeadzone: 0.05,
  // 单帧最大坐标变化量（过滤异常跳变）
  palmMaxDelta: 0.08,

  // ─── 旋转控制 ───
  // 灵敏度：手掌从画面左到右（位移=1.0）对应旋转的弧度
  yawSensitivity: 2.8,
  pitchSensitivity: 0.6,
  // 旋转范围限制（弧度）
  pitchMinDeg: -20,
  pitchMaxDeg: 20,
  pitchHardMinDeg: -30,
  pitchHardMaxDeg: 30,
  // 单帧最大角度变化（防止突然加速）
  maxDeltaPerFrame: 0.1,
  // LERP 插值因子（0~1，越大越快趋近目标）
  lerpFactor: 0.08,

  // ─── 缩放（鼠标滚轮 / 触摸 / 双手开合） ───
  zoomMin: 0.7,
  zoomMax: 1.5,
  zoomStep: 0.05,
  // 双手开合缩放灵敏度（距离变化率 → zoom 增量）
  pinchZoomSensitivity: 25,
  // 双手开合死区（距离变化小于此值不触发）
  pinchDeadzone: 0.01,

  // ─── 自动旋转 ───
  autoRotateSpeed: 0.003,

  // ─── 无手状态 ───
  // 无手后阻尼停止时间（ms）
  noHandDampMs: 300,

  // ─── 回正动画 ───
  resetDuration: 0.5,

  // ─── 性能 ───
  // MediaPipe 推理间隔（ms），约 25fps
  mediaPipeInterval: 40,
  // Three.js canvas DPR 上限
  maxDpr: 1.5,

  // ─── 局部探索（热点停留/切换） ───
  // 光标在热点内稳定停留多久触发预览（ms）
  hoverDwellMs: 850,
  // 预览状态下继续停留多久自动打开详情（ms）
  previewAutoOpenMs: 1600,
  // 光标离开热点后的宽限期（ms，期内回到热点不重置进度）
  hotspotLeaveGraceMs: 250,
  // 不同热点之间切换的冷却时间（ms）
  hotspotSwitchCooldownMs: 400,
  // 食指光标 EMA 平滑因子
  cursorEmaFactor: 0.35,
  // 高亮淡入淡出时长（s）
  highlightFadeDuration: 0.3,
  // hover 轻描边透明度 / 正式高亮透明度
  hoverOpacity: 0.15,
  activeOpacity: 0.35,
};

// 角度→弧度快捷转换
export const DEG = Math.PI / 180;
