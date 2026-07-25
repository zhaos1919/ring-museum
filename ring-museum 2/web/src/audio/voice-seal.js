// 「余音留声」个人声纹印章
// 录制孩子的一句话 → Web Audio 分析声纹 → 生成专属孟菲斯几何图腾。
// 映射规则：音高 → 形状；节奏（起音次数）→ 排布数量；音量 → 大小。
// 浏览器麦克风为兜底主链路；后续可由戒指录音上行替换 record() 的采集源。

const PALETTE_A = ['#e7402e', '#17a29b', '#f5a623', '#c9331f', '#0f7f79'];
const PALETTE_B = ['#f5a623', '#e7402e', '#17a29b', '#f5a623', '#e7402e'];
const KINDS = ['circle', 'triangle', 'diamond', 'star'];

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export class VoiceSeal {
  constructor() {
    this.recording = false;
  }

  // 采集一段声音并解算声纹特征。onLevel(0..1) 供 UI 实时电平反馈。
  async record({ ms = 2600, onLevel } = {}) {
    if (this.recording) return null;
    this.recording = true;

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      this.recording = false;
      throw err;
    }

    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);

    const freq = new Uint8Array(analyser.frequencyBinCount);
    const time = new Float32Array(analyser.fftSize);
    const pitches = [];
    let volSum = 0;
    let volPeak = 0;
    let frames = 0;
    let onsets = 0;
    let above = false;
    const ONSET_ON = 0.14;
    const ONSET_OFF = 0.06;

    const start = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        analyser.getByteFrequencyData(freq);
        analyser.getFloatTimeDomainData(time);

        // RMS 音量
        let sum = 0;
        for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
        const rms = Math.sqrt(sum / time.length);
        volSum += rms;
        volPeak = Math.max(volPeak, rms);
        frames++;

        // 起音检测（节奏）：电平穿越上阈值记一次起音
        if (!above && rms > ONSET_ON) { above = true; onsets++; }
        else if (above && rms < ONSET_OFF) { above = false; }

        // 主频（音高）：取能量最强的频点
        let maxV = 0;
        let maxI = 0;
        for (let i = 2; i < freq.length; i++) {
          if (freq[i] > maxV) { maxV = freq[i]; maxI = i; }
        }
        if (maxV > 40) {
          pitches.push((maxI * ctx.sampleRate) / analyser.fftSize);
        }

        if (onLevel) onLevel(Math.min(1, rms * 4));

        if (performance.now() - start < ms) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });

    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
    this.recording = false;

    const pitch = pitches.length ? median(pitches) : 180;
    const volume = frames ? Math.min(1, (volSum / frames) * 6) : 0.3;
    const rhythm = Math.max(2, Math.min(6, onsets || 2));
    return {
      pitch,
      volume,
      rhythm,
      pitchNorm: clamp01((pitch - 90) / (330 - 90)), // 童声大致 90~330Hz
    };
  }

  // 声纹特征 → 孟菲斯几何图腾 SVG（撞色、硬描边，唯一且可复现）。
  buildTotem(feat) {
    const { pitchNorm, volume, rhythm } = feat;
    const kind = KINDS[Math.min(KINDS.length - 1, Math.floor(pitchNorm * 4))];
    const baseR = 8 + volume * 9;
    const ringR = 26;
    const cx = 50;
    const cy = 50;
    const ci = Math.floor(pitchNorm * 5) % 5;
    const colA = PALETTE_A[ci];
    const colB = PALETTE_B[ci];

    let els = '';
    for (let i = 0; i < rhythm; i++) {
      const ang = (i / rhythm) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(ang) * ringR;
      const y = cy + Math.sin(ang) * ringR;
      els += shape(kind, x, y, baseR, i % 2 ? colB : colA);
    }
    // 中心几何：与外圈形状互补
    els += shape(kind === 'circle' ? 'diamond' : 'circle', cx, cy, baseR * 0.9, colB);

    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img">
      <rect x="4" y="4" width="92" height="92" rx="14" fill="#fbf6ec" stroke="#1a1a1a" stroke-width="4"/>
      ${els}
    </svg>`;
  }
}

function shape(kind, cx, cy, r, fill) {
  const s = `fill="${fill}" stroke="#1a1a1a" stroke-width="3" stroke-linejoin="round"`;
  if (kind === 'circle') return `<circle cx="${cx}" cy="${cy}" r="${r}" ${s}/>`;
  if (kind === 'triangle') {
    return `<polygon points="${cx},${cy - r} ${cx - r},${cy + r} ${cx + r},${cy + r}" ${s}/>`;
  }
  if (kind === 'diamond') {
    return `<polygon points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}" ${s}/>`;
  }
  // star：五角星
  let pts = '';
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    pts += `${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)} `;
  }
  return `<polygon points="${pts.trim()}" ${s}/>`;
}
