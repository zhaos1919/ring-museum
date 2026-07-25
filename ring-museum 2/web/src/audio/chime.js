// 极简合成音（Web Audio 振荡器 + 衰减包络），用于「祭礼之音」蟠螭低吟示范与敲击反馈。
// 无音频素材依赖，纯合成；金属编钟感由基频 + 八度泛音叠加得到。
let _ctx = null;

function ctx() {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  return _ctx;
}

// 解锁/唤醒音频上下文：浏览器自动播放策略要求首次发声前有用户手势。
// 在 keydown / pointerdown 等手势里调用一次即可。
export function unlockAudio() {
  const ac = ctx();
  if (ac.state === 'suspended') ac.resume();
  return ac.state;
}

// 播放一个带打击包络的音（编钟/铃感）。freq: 基频 Hz；dur: 秒。
export function playTone(freq = 660, dur = 0.35, { type = 'sine', gain = 0.28 } = {}) {
  const ac = ctx();
  if (ac.state === 'suspended') ac.resume();
  const t0 = ac.currentTime;

  // 基频：快起快落的打击包络
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur);

  // 八度泛音：增加金属编钟质感，衰减更快
  const osc2 = ac.createOscillator();
  const g2 = ac.createGain();
  osc2.type = 'sine';
  osc2.frequency.value = freq * 2;
  g2.gain.setValueAtTime(0.0001, t0);
  g2.gain.exponentialRampToValueAtTime(gain * 0.4, t0 + 0.008);
  g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.7);
  osc2.connect(g2).connect(ac.destination);
  osc2.start(t0);
  osc2.stop(t0 + dur * 0.7);
}
