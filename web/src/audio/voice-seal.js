// InteractiMuse 录音与声纹图腾。
// 正式指环桥接只需实现 window.interactiMuseRing.record({ duration, onLevel })；
// 未连接指环时使用浏览器麦克风，保证演示流程可运行。
const PALETTE_A = ['#e7402e', '#17a29b', '#f5a623', '#c9331f', '#0f7f79'];
const PALETTE_B = ['#f5a623', '#e7402e', '#17a29b', '#f5a623', '#e7402e'];
const KINDS = ['circle', 'triangle', 'diamond', 'star'];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export class VoiceSeal {
  constructor() {
    this.recording = false;
  }

  get ringConnected() {
    return typeof window.interactiMuseRing?.record === 'function';
  }

  async record({ ms = 3600, onLevel } = {}) {
    if (this.recording) return null;
    this.recording = true;
    try {
      if (this.ringConnected) {
        const result = await window.interactiMuseRing.record({ duration: ms, onLevel });
        return { ...result, source: 'ring' };
      }
      return await this._recordMicrophone({ ms, onLevel });
    } finally {
      this.recording = false;
    }
  }

  async _recordMicrophone({ ms, onLevel }) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContextClass();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);

    const chunks = [];
    const recorder = typeof MediaRecorder !== 'undefined' ? new MediaRecorder(stream) : null;
    recorder?.addEventListener('dataavailable', (e) => { if (e.data.size) chunks.push(e.data); });
    recorder?.start();

    const frequencies = new Uint8Array(analyser.frequencyBinCount);
    const samples = new Float32Array(analyser.fftSize);
    const pitches = [];
    let volumeSum = 0;
    let frames = 0;
    let onsets = 0;
    let above = false;
    const startedAt = performance.now();

    await new Promise((resolve) => {
      const tick = () => {
        analyser.getByteFrequencyData(frequencies);
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const value of samples) sum += value * value;
        const rms = Math.sqrt(sum / samples.length);
        volumeSum += rms;
        frames++;
        if (!above && rms > 0.12) { above = true; onsets++; }
        else if (above && rms < 0.055) above = false;

        let peak = 0;
        let peakIndex = 0;
        for (let i = 2; i < frequencies.length; i++) {
          if (frequencies[i] > peak) { peak = frequencies[i]; peakIndex = i; }
        }
        if (peak > 40) pitches.push((peakIndex * context.sampleRate) / analyser.fftSize);
        onLevel?.(Math.min(1, rms * 5));
        if (performance.now() - startedAt < ms) requestAnimationFrame(tick);
        else resolve();
      };
      tick();
    });

    const stopped = recorder
      ? new Promise((resolve) => recorder.addEventListener('stop', resolve, { once: true }))
      : Promise.resolve();
    recorder?.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    await context.close();

    const pitch = pitches.length ? median(pitches) : 180;
    const volume = frames ? Math.min(1, (volumeSum / frames) * 7) : 0.3;
    const rhythm = Math.max(2, Math.min(6, onsets || 2));
    const blob = chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null;
    return {
      pitch,
      volume,
      rhythm,
      pitchNorm: clamp01((pitch - 90) / 240),
      audioUrl: blob ? URL.createObjectURL(blob) : null,
      source: 'microphone',
    };
  }

  buildTotem(feat) {
    const pitchNorm = clamp01(feat.pitchNorm ?? 0.4);
    const volume = clamp01(feat.volume ?? 0.4);
    const rhythm = Math.max(2, Math.min(6, feat.rhythm || 2));
    const kind = KINDS[Math.min(3, Math.floor(pitchNorm * 4))];
    const radius = 8 + volume * 9;
    const colorIndex = Math.floor(pitchNorm * 5) % 5;
    let shapes = '';
    for (let i = 0; i < rhythm; i++) {
      const angle = (i / rhythm) * Math.PI * 2 - Math.PI / 2;
      shapes += shape(
        kind,
        50 + Math.cos(angle) * 26,
        50 + Math.sin(angle) * 26,
        radius,
        i % 2 ? PALETTE_B[colorIndex] : PALETTE_A[colorIndex],
      );
    }
    shapes += shape(kind === 'circle' ? 'diamond' : 'circle', 50, 50, radius * 0.9, PALETTE_B[colorIndex]);
    return `<svg viewBox="0 0 100 100" role="img" aria-label="你的声音图腾">
      <rect x="4" y="4" width="92" height="92" rx="14" fill="#fbf6ec" stroke="#1a1a1a" stroke-width="4"/>
      ${shapes}
    </svg>`;
  }
}

function shape(kind, cx, cy, radius, fill) {
  const style = `fill="${fill}" stroke="#1a1a1a" stroke-width="3" stroke-linejoin="round"`;
  if (kind === 'circle') return `<circle cx="${cx}" cy="${cy}" r="${radius}" ${style}/>`;
  if (kind === 'triangle') return `<polygon points="${cx},${cy - radius} ${cx - radius},${cy + radius} ${cx + radius},${cy + radius}" ${style}/>`;
  if (kind === 'diamond') return `<polygon points="${cx},${cy - radius} ${cx + radius},${cy} ${cx},${cy + radius} ${cx - radius},${cy}" ${style}/>`;
  const points = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? radius * 0.45 : radius;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${points}" ${style}/>`;
}
