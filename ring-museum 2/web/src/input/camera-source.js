// 摄像头输入源（保底主路线）：MediaPipe HandLandmarker 浏览器本地推理，
// 21 点手部关键点 → 静态手势分类 + 挥动检测 → 归一化事件。
//
// 静态手势（用于点数训练 / 文物召唤）：
//   fist         握拳
//   one_finger   食指
//   two_fingers  剪刀手
//   three_fingers 三指
//   open_palm    张开五指
//   grab         抓取（张开→握拳的快速过渡）→ 召唤部件
//
// 节奏敲击（弹指鸣钟）：
//   beat {t, strength}  食指尖(lm[8]) 竖向速度过零：下探够快→待命，击底速度回落→触发一拍
//
// 双手复合手势（numHands: 2）：
//   clap         拍手（双手张开→快速靠拢）→ 复合手势
//
// 同时输出：
//   game_gesture {gestureId,label}  稳定手势（边沿触发，变化时派发；仅在手静止时判定）
//   dual_gesture {gestureId,label}  双手复合手势（拍手等）
//   tilt {x,y}                      掌心位置 → 视差运镜
//   wave {dir,amplitude}            掌心横向快速挥动 → 「挥袖过场」章节翻页
//                                   （幅度/速度 → amplitude，实时驱动幕布拂动强度）
//   orbit {delta}                   手在画面内转动（方向盘式：腕→中指根向量夹角逐帧求差）
//                                   → 「转动即环游」，与戒指 IMU 走同一条 ORBIT 链路
//
// 冲突处理：挥手时手掌通常张开，若同时判定 open_palm 会与挥手冲突。
// 因此「手在移动」时一律不做静态手势分类：静止张开=张开五指，移动张开=挥手。
// 同理「手在转动」时也抑制静态手势：原地转手=环游，不误判为握姿。
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { EventBus, GestureEvent } from './event-bus.js';

const SOURCE = 'camera';
const WASM_BASE = '/mediapipe/wasm';
const MODEL_URL = '/models/hand_landmarker.task';

// 关键点索引
const WRIST = 0;
const FINGERS = [
  { name: 'index', tip: 8, pip: 6 },
  { name: 'middle', tip: 12, pip: 10 },
  { name: 'ring', tip: 16, pip: 14 },
  { name: 'pinky', tip: 20, pip: 18 },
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
  fist: '握拳',
  one_finger: '食指',
  two_fingers: '剪刀手',
  three_fingers: '三指',
  open_palm: '张开五指',
  grab: '抓取 · 召唤',
  other: '未识别',
};

// 双手复合手势标签（可扩展：pray 双手合十 / spread 双手外展）
const DUAL_LABELS = {
  clap: '拍手',
};

function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// 双手间距只用 x/y（两手的 z 各自相对自身腕部，不可比）
function dist2d(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// 判定四指伸展：指尖到腕部距离明显大于指根关节到腕部距离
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

// 画面内手朝向角（腕0 → 中指根9 向量）→ 方向盘式旋转解算用；返回弧度
function handAngle(lm) {
  return Math.atan2(lm[9].y - lm[WRIST].y, lm[9].x - lm[WRIST].x);
}

export async function startCameraSource({ video, canvas, badge, status }) {
  const ctx = canvas.getContext('2d');
  const setStatus = (t) => { if (status) status.textContent = t; };

  // 1. 摄像头
  let stream;
  // 非安全上下文（非 localhost 的 http / LAN IP）下 navigator.mediaDevices 为 undefined，
  // getUserMedia 会直接 TypeError。这里先行判断，给出可执行的提示。
  if (!navigator.mediaDevices?.getUserMedia) {
    const insecure = !window.isSecureContext;
    const msg = insecure
      ? '摄像头需 localhost 或 https 访问（当前非安全上下文，已回退到键盘）'
      : '此浏览器不支持摄像头（已回退到键盘）';
    console.warn('[逆锈者] 摄像头不可用：', { isSecureContext: window.isSecureContext, host: location.host });
    setStatus(msg);
    badge.textContent = '无摄像头';
    return null;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    });
  } catch (err) {
    // 按 err.name 给出具体原因，便于自查（权限 / 占用 / 无设备）。
    const REASON = {
      NotAllowedError: '摄像头权限被拒绝（请在地址栏摄像头图标处允许后刷新）',
      NotFoundError: '未检测到摄像头设备',
      NotReadableError: '摄像头被其他程序占用（请关闭其它占用摄像头的应用/标签页后刷新）',
      OverconstrainedError: '摄像头不满足所需分辨率',
      SecurityError: '安全策略阻止了摄像头（需 localhost 或 https）',
    };
    const reason = REASON[err?.name] || `摄像头启动失败（${err?.name || '未知'}）`;
    console.warn('[逆锈者] 摄像头不可用：', err?.name, err?.message, err);
    setStatus(`${reason} · 已回退到键盘`);
    badge.textContent = '无摄像头';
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

  // 3. 识别循环
  let stable = 'none';       // 已确认的稳定手势
  let candidate = 'none';    // 候选手势（需连续多帧才确认）
  let candidateFrames = 0;
  let grabArmed = false;     // 见到张开五指后待命，握拳则触发 grab
  let grabArmAt = 0;
  let lastVideoTime = -1;
  const swipeTrail = [];     // {x, t} 掌心轨迹，用于挥手检测

  const STABLE_FRAMES = 4;   // 稳定帧数阈值（约 130ms）
  const GRAB_WINDOW = 900;   // 抓取：张开→握拳的最大间隔 ms
  const SWIPE_WINDOW = 450;  // 挥手时间窗 ms
  const WAVE_DIST = 0.28;    // 挥袖过场：掌心横向净位移阈值（归一化）
  const STILL_GATE = 0.06;   // 静止判定：净位移超此值视为「手在移动」，抑制静态手势
  const WAVE_COOLDOWN = 1200;// 挥手去抖冷却 ms
  let lastWaveAt = 0;

  // 「转动即环游」方向盘式：腕→中指根向量在画面内的转角逐帧求差 → ORBIT
  let lastHandAngle = null;   // 上一帧朝向角(rad)；手消失/换双手时置 null 防跳变
  const ROT_DEADZONE = 1.4;   // 单帧转角小于此(°)视为抖动，不触发环游
  const ROT_MAX_STEP = 40;    // 单帧转角大于此(°)视为跟踪跳变，丢弃
  const ROT_GAIN = 1.35;      // 手转角 → 运镜角 增益（>1 更过瘾；设 1 为真 1:1）

  // 弹指鸣钟：食指尖竖向速度过零 → BEAT
  let lastTipY = null;        // 上一帧食指尖 y（归一化）
  let lastTipT = 0;
  let tipVy = 0;              // 最近一帧竖向速度（归一化/s，向下为正）
  let beatArmed = false;      // 下探够快后待命
  let lastBeatAt = 0;
  const BEAT_ARM_SPEED = 0.9; // 下探速度阈值（归一化/s）
  const BEAT_COOLDOWN = 220;  // ms 去抖

  // 双手：拍手检测（张开分离 → 快速靠拢）
  let clapArmed = false;      // 双手张开且分开后待命
  let lastDualAt = 0;
  const CLAP_COOLDOWN = 700;   // 拍手去抖冷却 ms
  const CLAP_OPEN_DIST = 0.30; // 双手掌心「分开」阈值（归一化）
  const CLAP_CLOSE_DIST = 0.16;// 双手掌心「靠拢」阈值（归一化）

  function paintBadge(id, label) {
    badge.textContent = label;
    badge.dataset.gesture = id;
  }

  function emitStable(id) {
    stable = id;
    paintBadge(id, GESTURE_LABELS[id] || id);
    if (id !== 'none' && id !== 'other') {
      EventBus.emit(GestureEvent.GAME_GESTURE, { gestureId: id, label: GESTURE_LABELS[id] }, SOURCE);
    }
  }

  function onHand(lm, now) {
    // 掌心（中指根）→ tilt 视差
    const palm = lm[9];
    EventBus.emit(GestureEvent.TILT, { x: -(palm.x * 2 - 1), y: palm.y * 2 - 1 }, SOURCE);

    // 弹指鸣钟：食指尖竖向速度过零 → beat（与静态/挥手/环游并行，不 return）
    const tip = lm[8];
    if (lastTipY !== null) {
      const dtb = Math.max(1, now - lastTipT);
      const vy = (tip.y - lastTipY) / dtb * 1000;   // 归一化/s，向下为正
      if (vy > BEAT_ARM_SPEED) beatArmed = true;     // 快速下探 → 待命
      if (beatArmed && vy < 0.15 && now - lastBeatAt > BEAT_COOLDOWN) {
        beatArmed = false;
        lastBeatAt = now;
        const strength = Math.max(0.2, Math.min(1, Math.abs(tipVy) / 2.5));
        EventBus.emit(GestureEvent.BEAT, { t: now, strength }, SOURCE);
      }
      tipVy = vy;
    }
    lastTipY = tip.y;
    lastTipT = now;

    // 掌心轨迹（净位移用于挥手/静止判定）
    swipeTrail.push({ x: palm.x, t: now });
    while (swipeTrail.length && now - swipeTrail[0].t > SWIPE_WINDOW) swipeTrail.shift();
    const dx = palm.x - swipeTrail[0].x;
    const dt = Math.max(1, now - swipeTrail[0].t);
    const moving = Math.abs(dx) > STILL_GATE;

    // 「挥袖过场」：掌心横向快速挥动 → WAVE（章节翻页）。幅度/速度 → amplitude 驱动幕布。
    if (Math.abs(dx) > WAVE_DIST && now - lastWaveAt > WAVE_COOLDOWN) {
      lastWaveAt = now;
      const speed = Math.abs(dx) / dt;                 // 归一化位移每 ms
      const amp = Math.max(0.35, Math.min(1, Math.abs(dx) / 0.55 + speed * 60));
      // 镜像视图：掌心向左挥(dx<0) → 下一章(dir 1)
      EventBus.emit(GestureEvent.WAVE, { dir: dx < 0 ? 1 : -1, amplitude: amp }, SOURCE);
      swipeTrail.length = 0;
      candidate = 'none';
      candidateFrames = 0;
      grabArmed = false;
      return;
    }

    // 「转动即环游」方向盘式：手在画面内转动 → ORBIT（与戒指 IMU 同链路）
    const ang = handAngle(lm);
    if (lastHandAngle !== null) {
      let d = ang - lastHandAngle;
      if (d > Math.PI) d -= 2 * Math.PI;          // 角度环绕归一到 (-π, π]
      else if (d < -Math.PI) d += 2 * Math.PI;
      const deg = d * 180 / Math.PI;
      lastHandAngle = ang;
      if (Math.abs(deg) > ROT_DEADZONE && Math.abs(deg) < ROT_MAX_STEP) {
        // 镜像视图下取负，使「用户视角顺时针拨手」对应正向环游（体感不符可翻符号）
        EventBus.emit(GestureEvent.ORBIT, { delta: -deg * ROT_GAIN }, SOURCE);
        candidate = 'none';       // 转动中抑制静态手势，避免与握姿冲突
        candidateFrames = 0;
        return;
      }
    } else {
      lastHandAngle = ang;
    }

    // 手在移动时一律不做静态手势分类，解决 张开五指(open_palm) 与 挥手 的冲突
    if (moving) {
      candidate = 'none';
      candidateFrames = 0;
      return;
    }

    const raw = classifyStatic(lm);

    // 抓取检测：张开五指待命 → 时间窗内握拳 = 抓取
    if (raw === 'open_palm') { grabArmed = true; grabArmAt = now; }
    if (raw === 'fist' && grabArmed && now - grabArmAt < GRAB_WINDOW) {
      grabArmed = false;
      emitStable('grab');
      candidate = 'grab';
      candidateFrames = 0;
      return;
    }
    if (now - grabArmAt > GRAB_WINDOW) grabArmed = false;

    // 稳定化：连续 N 帧相同才切换
    if (raw === candidate) {
      candidateFrames++;
    } else {
      candidate = raw;
      candidateFrames = 1;
    }
    if (candidateFrames >= STABLE_FRAMES && candidate !== stable) {
      emitStable(candidate);
    }
  }

  // 双手复合手势：目前实现「拍手」。双手张开且分开时待命，
  // 随后双手掌心快速靠拢即判定一次拍手（带去抖冷却）。
  function onHands(lmList, now) {
    const a = lmList[0], b = lmList[1];
    const pa = a[9], pb = b[9];               // 两手掌心（中指根）
    const gap = dist2d(pa, pb);

    // 双手中点 → tilt 视差（替代单手视差）
    EventBus.emit(GestureEvent.TILT, {
      x: -(((pa.x + pb.x) / 2) * 2 - 1),
      y: ((pa.y + pb.y) / 2) * 2 - 1,
    }, SOURCE);

    const openA = classifyStatic(a) === 'open_palm';
    const openB = classifyStatic(b) === 'open_palm';

    // 待命：双手张开且明显分开
    if (gap > CLAP_OPEN_DIST && openA && openB) clapArmed = true;

    // 触发：待命后双手快速靠拢
    if (clapArmed && gap < CLAP_CLOSE_DIST && now - lastDualAt > CLAP_COOLDOWN) {
      clapArmed = false;
      lastDualAt = now;
      paintBadge('clap', DUAL_LABELS.clap);
      EventBus.emit(GestureEvent.DUAL_GESTURE, { gestureId: 'clap', label: DUAL_LABELS.clap, hands: 2 }, SOURCE);
    }
  }

  function drawOverlay(lmList) {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!lmList || !lmList.length) return;
    for (const lm of lmList) {
      ctx.strokeStyle = '#f5a623';
      ctx.lineWidth = 2;
      for (const [a, b] of CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo((1 - lm[a].x) * w, lm[a].y * h);
        ctx.lineTo((1 - lm[b].x) * w, lm[b].y * h);
        ctx.stroke();
      }
      ctx.fillStyle = '#17a29b';
      for (const p of lm) {
        ctx.beginPath();
        ctx.arc((1 - p.x) * w, p.y * h, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function loop() {
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const now = performance.now();
      const result = landmarker.detectForVideo(video, now);
      const lmList = result.landmarks;
      const n = lmList ? lmList.length : 0;
      if (n >= 2) {
        // 双手模式：走复合手势检测，跳过单手挥手/静态分类避免冲突
        onHands(lmList, now);
        candidate = 'none';
        candidateFrames = 0;
        stable = 'none';
        lastHandAngle = null;   // 离开单手态，重置转动基准防跳变
        lastTipY = null; beatArmed = false;
      } else if (n === 1) {
        onHand(lmList[0], now);
      } else if (stable !== 'none') {
        emitStable('none');
        lastHandAngle = null;
        lastTipY = null; beatArmed = false;
      } else {
        lastHandAngle = null;   // 无手：清空转动基准
        lastTipY = null; beatArmed = false;
      }
      drawOverlay(lmList);
    }
    requestAnimationFrame(loop);
  }

  canvas.width = 200;
  canvas.height = 150;
  requestAnimationFrame(loop);
  return { stream, landmarker };
}
