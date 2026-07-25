// 摄像头输入源（主路线）：MediaPipe HandLandmarker 浏览器本地推理。
//
// 控制数据流：
//   摄像头关键点 → 手势分类 → 手势稳定状态机 → 手掌 EMA 平滑
//   → 计算相对 anchor 位移 → EventBus HAND_MOVE → 模型控制器 LERP
//
// 手势设计：
//   单手 open_palm 稳定后 → 激活控制（记录 anchor），位移驱动旋转
//   单手 one_finger → 食指尖驱动探索光标（CURSOR_MOVE）
//   单手 fist 稳定后 → 确认当前热点（CONFIRM，单次）
//   单手 two_fingers 稳定后 → 重置视角
//   单手 one_finger 向下叩击 → 祭礼节奏 BEAT
//   双手开合 → 缩放模型
//   双手指向同侧 → 切换文物
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { EventBus, GestureEvent } from './event-bus.js';
import { GC } from './gesture-config.js';

const SOURCE = 'camera';
const WASM_BASE = '/mediapipe/wasm';
const MODEL_URL = '/models/hand_landmarker.task';

const WRIST = 0;
const FINGERS = [
  { name: 'index', tip: 8, pip: 6, mcp: 5 },
  { name: 'middle', tip: 12, pip: 10, mcp: 9 },
  { name: 'ring', tip: 16, pip: 14, mcp: 13 },
  { name: 'pinky', tip: 20, pip: 18, mcp: 17 },
];
const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const GESTURE_LABELS = {
  none: '无手',
  fist: '握拳 · 确认',
  one_finger: '食指 · 探索',
  two_fingers: '比耶 · 重置',
  three_fingers: '三指',
  open_palm: '张开五指',
  two_hands_rotate: '双手 · 旋转',
  two_hands_zoom: '双手 · 缩放',
  point_left: '👈 切换上一件',
  point_right: '👉 切换下一件',
  other: '未识别',
};

function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function dist2D(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function extendedFingers(lm) {
  const wrist = lm[WRIST];
  return FINGERS.map(({ tip, pip }) => dist(lm[tip], wrist) > dist(lm[pip], wrist) * 1.12);
}

function classifyStatic(lm) {
  const ext = extendedFingers(lm);
  const count = ext.filter(Boolean).length;
  if (count === 0) return 'fist';
  if (count === 4) return 'open_palm';
  if (count === 1 && ext[0]) return 'one_finger';
  if (count === 2 && ext[0] && ext[1]) return 'two_fingers';
  if (count === 3 && ext[0] && ext[1] && ext[2]) return 'three_fingers';
  return 'other';
}

function detectPointDirection(lm) {
  const ext = extendedFingers(lm);
  if (!ext[0]) return null;
  const tip = lm[8];
  const mcp = lm[5];
  const dx = tip.x - mcp.x;
  const HORIZONTAL_THRESHOLD = 0.03;
  if (dx < -HORIZONTAL_THRESHOLD) return 'right';
  if (dx > HORIZONTAL_THRESHOLD) return 'left';
  return null;
}

export async function startCameraSource({ video, canvas, badge, status }) {
  const ctx = canvas.getContext('2d');
  const setStatus = (t) => { if (status) status.textContent = t; };
  const badgeText = badge.querySelector('.badge-text') || badge;
  const setBadge = (t) => { badgeText.textContent = t; };

  // 1. 摄像头
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    });
  } catch (err) {
    setStatus('摄像头不可用（已回退到指针操作）');
    setBadge('无摄像头');
    return null;
  }
  video.srcObject = stream;
  await video.play();

  // 2. 模型
  setStatus('正在加载手势模型…');
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
  const landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  setStatus('手势 · 摄像头 已接入');

  // ═══════════════════════════════════════════════════════
  // 3. 手势稳定状态机
  // ═══════════════════════════════════════════════════════
  const STATE = {
    IDLE: 'idle',         // 无手
    PENDING: 'pending',   // 检测到手，等待稳定确认
    ACTIVE: 'active',     // 手势已确认，控制激活
    RELEASING: 'releasing', // 手消失，等待释放确认
  };

  let state = STATE.IDLE;
  let rawGesture = 'none';         // 当前帧原始分类
  let stableGesture = 'none';      // 已确认的稳定手势
  let candidateGesture = 'none';   // 候选手势
  let candidateFrames = 0;         // 候选手势持续帧数
  let releaseFrames = 0;           // 无手持续帧数（用于延迟释放）
  let lastVideoTime = -1;
  let lastDetectTime = 0;          // 上次推理时间（用于节流）

  // ═══════════════════════════════════════════════════════
  // 4. 手掌 EMA 平滑 + 锚点相对控制
  // ═══════════════════════════════════════════════════════
  let anchorX = 0, anchorY = 0;    // 控制激活时的手掌基准坐标
  let smoothX = 0, smoothY = 0;    // EMA 平滑后的手掌坐标
  let emaInitialized = false;

  // 双手状态（旋转 + 开合缩放）
  let lastTwoHandAngle = null;
  let lastTwoHandDist = null;     // 上次双手距离（用于开合缩放）
  let twoHandActive = false;
  let twoHandMode = null;

  // 双手指向切换文物
  let pointStableFrames = 0;
  let pointDirection = null;
  let pointCooldown = 0;
  const POINT_STABLE_REQUIRED = 6;
  const POINT_COOLDOWN_MS = 1200;

  // FPS 计数（供调试面板）
  let detectFps = 0;
  let detectFrameCount = 0;
  let detectFpsTimer = 0;

  // 食指探索光标 EMA 平滑
  let cursorX = 0, cursorY = 0;
  let cursorInit = false;
  let lastTipY = null;
  let lastTipAt = 0;
  let beatStartY = null;
  let beatArmed = false;
  let lastBeatAt = 0;
  const BEAT_ARM_SPEED = 0.38;
  const BEAT_ARM_DISTANCE = 0.026;
  const BEAT_FIRE_DISTANCE = 0.065;
  const BEAT_COOLDOWN = 160;

  function emitStable(id) {
    const prev = stableGesture;
    stableGesture = id;
    setBadge(GESTURE_LABELS[id] || id);
    badge.dataset.gesture = id;
    if (id !== 'none' && id !== 'other') {
      EventBus.emit(GestureEvent.GAME_GESTURE, { gestureId: id, label: GESTURE_LABELS[id] }, SOURCE);
    }
    // 握拳稳定确认 → 发一次 CONFIRM（探索流程用）
    if (id === 'fist' && prev !== 'fist') {
      EventBus.emit(GestureEvent.CONFIRM, {}, SOURCE);
    }
  }

  // 状态机：手势出现（lm 为完整 21 关键点，内部取掌心 lm[9] / 食指尖 lm[8]）
  function onGestureDetected(gesture, lm, now) {
    const palm = lm[9];
    releaseFrames = 0; // 重置释放计数

    // 食指先快速向下、再减速到最低点时触发一拍。只生成归一化事件，
    // 是否消费该事件由当前故事环节决定。
    if (gesture === 'one_finger') {
      const tipY = lm[8].y;
      if (beatStartY === null) beatStartY = tipY;
      beatStartY = Math.min(beatStartY, tipY);
      if (lastTipY !== null && lastTipAt > 0) {
        const dt = Math.max(0.008, (now - lastTipAt) / 1000);
        const velocityY = (tipY - lastTipY) / dt;
        const downwardDistance = tipY - beatStartY;
        if (velocityY > BEAT_ARM_SPEED || downwardDistance > BEAT_ARM_DISTANCE) beatArmed = true;
        const reachedBottom = velocityY < 0.28 && downwardDistance > 0.018;
        const movedFarEnough = downwardDistance > BEAT_FIRE_DISTANCE;
        if (beatArmed && (reachedBottom || movedFarEnough) && now - lastBeatAt > BEAT_COOLDOWN) {
          beatArmed = false;
          lastBeatAt = now;
          beatStartY = tipY;
          EventBus.emit(GestureEvent.BEAT, {
            t: now,
            strength: Math.min(1, Math.max(0.3, downwardDistance * 10)),
          }, SOURCE);
        }
      }
      lastTipY = tipY;
      lastTipAt = now;
    } else {
      lastTipY = null;
      lastTipAt = 0;
      beatStartY = null;
      beatArmed = false;
    }

    if (state === STATE.IDLE || state === STATE.RELEASING) {
      // 新手势进入
      if (gesture === candidateGesture) {
        candidateFrames++;
      } else {
        candidateGesture = gesture;
        candidateFrames = 1;
      }
      if (candidateFrames >= GC.gestureConfirmFrames) {
        // 稳定确认通过
        state = STATE.ACTIVE;
        rawGesture = gesture;
        emitStable(gesture);
        // 建立锚点
        anchorX = palm.x;
        anchorY = palm.y;
        smoothX = palm.x;
        smoothY = palm.y;
        emaInitialized = true;
        candidateFrames = 0;
      } else {
        state = STATE.PENDING;
      }
    } else if (state === STATE.PENDING) {
      if (gesture === candidateGesture) {
        candidateFrames++;
      } else {
        candidateGesture = gesture;
        candidateFrames = 1;
      }
      if (candidateFrames >= GC.gestureConfirmFrames) {
        state = STATE.ACTIVE;
        rawGesture = gesture;
        emitStable(gesture);
        anchorX = palm.x;
        anchorY = palm.y;
        smoothX = palm.x;
        smoothY = palm.y;
        emaInitialized = true;
        candidateFrames = 0;
      }
    } else if (state === STATE.ACTIVE) {
      // 手势切换（如 open_palm → fist）
      if (gesture !== rawGesture) {
        if (gesture === candidateGesture) {
          candidateFrames++;
        } else {
          candidateGesture = gesture;
          candidateFrames = 1;
        }
        if (candidateFrames >= GC.gestureConfirmFrames) {
          rawGesture = gesture;
          emitStable(gesture);
          // 重新建立锚点（手势变化时）
          anchorX = palm.x;
          anchorY = palm.y;
          candidateFrames = 0;
        }
      } else {
        candidateFrames = 0;
      }

      // 手掌 EMA 平滑
      if (emaInitialized) {
        // 限制单帧最大变化（过滤异常跳变）
        let dx = palm.x - smoothX;
        let dy = palm.y - smoothY;
        const mag = Math.sqrt(dx * dx + dy * dy);
        if (mag > GC.palmMaxDelta) {
          dx = (dx / mag) * GC.palmMaxDelta;
          dy = (dy / mag) * GC.palmMaxDelta;
        }
        smoothX += dx * GC.palmEmaFactor;
        smoothY += dy * GC.palmEmaFactor;
      } else {
        smoothX = palm.x;
        smoothY = palm.y;
        emaInitialized = true;
      }

      // ── 按稳定手势路由 ──
      if (rawGesture === 'open_palm') {
        // 张开手掌：相对 anchor 位移 → 旋转模型
        const relX = -(smoothX - anchorX); // 镜像修正：手向右 → 模型向左转
        const relY = smoothY - anchorY;

        // 死区过滤
        if (Math.abs(relX) > GC.palmDeadzone || Math.abs(relY) > GC.palmDeadzone) {
          EventBus.emit(GestureEvent.HAND_MOVE, {
            dx: relX * 0.6, // 缩放：手掌半屏位移 ≈ 60° 旋转
            dy: relY * 0.6,
          }, SOURCE);
        }

        // TILT（仅背景视差，不影响模型）
        EventBus.emit(GestureEvent.TILT, { x: -(palm.x * 2 - 1), y: palm.y * 2 - 1 }, SOURCE);
      } else if (rawGesture === 'one_finger') {
        // 食指指向：指尖 lm[8] 驱动探索光标
        const tip = lm[8];
        if (!cursorInit) {
          cursorX = tip.x; cursorY = tip.y;
          cursorInit = true;
        } else {
          cursorX += (tip.x - cursorX) * GC.cursorEmaFactor;
          cursorY += (tip.y - cursorY) * GC.cursorEmaFactor;
        }
        EventBus.emit(GestureEvent.CURSOR_MOVE, {
          ndcX: (1 - cursorX) * 2 - 1,
          ndcY: -(cursorY * 2 - 1),
        }, SOURCE);
      }
      if (rawGesture !== 'one_finger') cursorInit = false;

      // HAND_POSITION（调试面板/兼容用途）
      EventBus.emit(GestureEvent.HAND_POSITION, {
        ndcX: (1 - smoothX) * 2 - 1,
        ndcY: -(smoothY * 2 - 1),
        rawX: palm.x,
        rawY: palm.y,
        gesture: gesture,
        state: state,
      }, SOURCE);
    }
  }

  // 状态机：手势消失
  function onNoHand(now) {
    if (state === STATE.ACTIVE) {
      releaseFrames++;
      if (releaseFrames >= GC.gestureReleaseFrames) {
        // 确认无手 → 释放
        state = STATE.IDLE;
        emitStable('none');
        emaInitialized = false;
        candidateFrames = 0;
        candidateGesture = 'none';
      // 清除双手状态
      if (twoHandActive) {
          lastTwoHandAngle = null;
          lastTwoHandDist = null;
          twoHandActive = false;
          twoHandMode = null;
        }
        pointStableFrames = 0;
        pointDirection = null;
        lastTipY = null;
        lastTipAt = 0;
        beatStartY = null;
        beatArmed = false;
      } else {
        state = STATE.RELEASING;
        // 短暂丢失：保持当前状态，不发射任何事件
      }
    } else if (state === STATE.PENDING) {
      state = STATE.IDLE;
      candidateFrames = 0;
      candidateGesture = 'none';
    } else if (state === STATE.RELEASING) {
      releaseFrames++;
      if (releaseFrames >= GC.gestureReleaseFrames) {
        state = STATE.IDLE;
        emitStable('none');
        emaInitialized = false;
        candidateFrames = 0;
        candidateGesture = 'none';
      }
    }
    // IDLE → 保持
  }

  // ─── 双手处理（仅保留指向切换和旋转，缩放已关闭）───
  function onTwoHands(lm0, lm1, now) {
    const palm0 = lm0[9];
    const palm1 = lm1[9];

    // 双手时重置单手控制（避免冲突）
    if (state === STATE.ACTIVE) {
      state = STATE.RELEASING;
      releaseFrames = 0;
    }

    // 双手指向检测（切换文物）
    const dir0 = detectPointDirection(lm0);
    const dir1 = detectPointDirection(lm1);

    if (dir0 && dir1 && dir0 === dir1 && now > pointCooldown) {
      if (dir0 === pointDirection) {
        pointStableFrames++;
      } else {
        pointDirection = dir0;
        pointStableFrames = 1;
      }

      if (pointStableFrames >= POINT_STABLE_REQUIRED) {
        if (pointDirection === 'right') {
          EventBus.emit(GestureEvent.ROTATE_FRONT, {}, SOURCE);
        } else {
          EventBus.emit(GestureEvent.ROTATE_BACK, {}, SOURCE);
        }
        pointCooldown = now + POINT_COOLDOWN_MS;
        pointStableFrames = 0;
        const triggeredDir = pointDirection;
        pointDirection = null;
        setBadge(triggeredDir === 'right'
          ? GESTURE_LABELS.point_right
          : GESTURE_LABELS.point_left);
        badge.dataset.gesture = triggeredDir === 'right' ? 'point_right' : 'point_left';
      } else {
        const remaining = POINT_STABLE_REQUIRED - pointStableFrames;
        setBadge(dir0 === 'right' ? `👉 切换中…(${remaining})` : `👈 切换中…(${remaining})`);
        badge.dataset.gesture = dir0 === 'right' ? 'point_right' : 'point_left';
      }
      lastTwoHandAngle = Math.atan2(palm1.y - palm0.y, palm1.x - palm0.x);
      lastTwoHandDist = Math.sqrt(
        (palm1.x - palm0.x) ** 2 + (palm1.y - palm0.y) ** 2
      );
      twoHandActive = true;
      return;
    } else {
      pointStableFrames = 0;
      pointDirection = null;
    }

    // 双手旋转（方向盘）
    const currentAngle = Math.atan2(palm1.y - palm0.y, palm1.x - palm0.x);
    if (lastTwoHandAngle !== null) {
      let angleDelta = currentAngle - lastTwoHandAngle;
      if (angleDelta > Math.PI) angleDelta -= 2 * Math.PI;
      if (angleDelta < -Math.PI) angleDelta += 2 * Math.PI;

      if (Math.abs(angleDelta) > 0.03) {
        EventBus.emit(GestureEvent.TWO_HAND_ROTATE, { delta: angleDelta * 1.5 }, SOURCE);
        setBadge(GESTURE_LABELS.two_hands_rotate);
        badge.dataset.gesture = 'two_hands_rotate';
        twoHandMode = 'rotate';
      }
    }
    lastTwoHandAngle = currentAngle;
    twoHandActive = true;

    // 双手开合缩放
    const currentDist = Math.sqrt(
      (palm1.x - palm0.x) ** 2 + (palm1.y - palm0.y) ** 2
    );
    if (lastTwoHandDist !== null) {
      const distDelta = currentDist - lastTwoHandDist;
      if (Math.abs(distDelta) > GC.pinchDeadzone) {
        // distDelta > 0 张开，< 0 合拢
        EventBus.emit(GestureEvent.ZOOM, {
          delta: distDelta * GC.pinchZoomSensitivity,
        }, SOURCE);
        setBadge(GESTURE_LABELS.two_hands_zoom);
        badge.dataset.gesture = 'two_hands_zoom';
        twoHandMode = 'zoom';
      }
    }
    lastTwoHandDist = currentDist;
  }

  // ─── 绘制覆盖层 ───
  function drawOverlay(lmList) {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!lmList || !lmList.length) return;

    const colors = ['#f5a623', '#17a29b'];
    lmList.forEach((lm, handIdx) => {
      ctx.strokeStyle = colors[handIdx % 2];
      ctx.lineWidth = 2;
      for (const [a, b] of CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo((1 - lm[a].x) * w, lm[a].y * h);
        ctx.lineTo((1 - lm[b].x) * w, lm[b].y * h);
        ctx.stroke();
      }
      ctx.fillStyle = colors[handIdx % 2];
      for (const p of lm) {
        ctx.beginPath();
        ctx.arc((1 - p.x) * w, p.y * h, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 双手指向箭头
    if (lmList.length >= 2 && pointDirection && pointStableFrames > 0) {
      const p0 = lmList[0][9];
      const p1 = lmList[1][9];
      ctx.strokeStyle = '#ff6b35';
      ctx.lineWidth = 4;
      ctx.setLineDash([]);
      const y = (p0.y + p1.y) / 2 * h;
      const startX = pointDirection === 'right' ? w * 0.7 : w * 0.3;
      const endX = pointDirection === 'right' ? w * 0.2 : w * 0.8;
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
      ctx.stroke();
      const arrowDir = pointDirection === 'right' ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(endX, y);
      ctx.lineTo(endX - arrowDir * 15, y - 10);
      ctx.lineTo(endX - arrowDir * 15, y + 10);
      ctx.closePath();
      ctx.fillStyle = '#ff6b35';
      ctx.fill();
    }

    // 双手旋转连线
    if (lmList.length >= 2 && twoHandMode === 'rotate') {
      const p0 = lmList[0][9];
      const p1 = lmList[1][9];
      ctx.strokeStyle = '#17a29b';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo((1 - p0.x) * w, p0.y * h);
      ctx.lineTo((1 - p1.x) * w, p1.y * h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ═══════════════════════════════════════════════════════
  // 5. 主循环（性能节流：~25fps 推理，rAF 渲染）
  // ═══════════════════════════════════════════════════════
  let rafId;
  function loop() {
    rafId = requestAnimationFrame(loop);

    if (video.readyState < 2 || video.currentTime === lastVideoTime) return;

    const now = performance.now();
    // MediaPipe 推理节流
    if (now - lastDetectTime < GC.mediaPipeInterval) return;
    lastDetectTime = now;
    lastVideoTime = video.currentTime;

    // FPS 计数
    detectFrameCount++;
    if (now - detectFpsTimer >= 1000) {
      detectFps = detectFrameCount;
      detectFrameCount = 0;
      detectFpsTimer = now;
    }

    const result = landmarker.detectForVideo(video, now);
    const lmList = result.landmarks;
    const handCount = lmList ? lmList.length : 0;

    if (handCount >= 2) {
      onTwoHands(lmList[0], lmList[1], now);
    } else if (handCount === 1) {
      if (twoHandActive) {
        lastTwoHandAngle = null;
        lastTwoHandDist = null;
        twoHandActive = false;
        twoHandMode = null;
      }
      pointStableFrames = 0;
      pointDirection = null;
      const gesture = classifyStatic(lmList[0]);
      onGestureDetected(gesture, lmList[0], now);
    } else {
      onNoHand(now);
    }

    drawOverlay(lmList);
  }

  canvas.width = 130;
  canvas.height = 172;
  rafId = requestAnimationFrame(loop);

  // 暴露调试数据
  window.__gestureDebug = {
    get state() { return state; },
    get rawGesture() { return rawGesture || stableGesture; },
    get stableGesture() { return stableGesture; },
    get smoothX() { return smoothX; },
    get smoothY() { return smoothY; },
    get anchorX() { return anchorX; },
    get anchorY() { return anchorY; },
    get detectFps() { return detectFps; },
  };

  return { stream, landmarker, stop() { cancelAnimationFrame(rafId); } };
}
