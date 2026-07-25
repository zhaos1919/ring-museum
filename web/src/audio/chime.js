// 「祭礼之音」使用的轻量合成编钟声，不依赖额外音频素材。
let audioContext = null;

function getContext() {
  if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
  return audioContext;
}

export function unlockChime() {
  const ctx = getContext();
  if (ctx.state === 'suspended') ctx.resume();
}

export function playChime(freq = 660, duration = 0.32, gain = 0.18) {
  const ctx = getContext();
  if (ctx.state === 'suspended') ctx.resume();
  const startedAt = ctx.currentTime;

  [
    { ratio: 1, level: gain, decay: duration },
    { ratio: 2, level: gain * 0.32, decay: duration * 0.7 },
  ].forEach(({ ratio, level, decay }) => {
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = freq * ratio;
    envelope.gain.setValueAtTime(0.0001, startedAt);
    envelope.gain.exponentialRampToValueAtTime(level, startedAt + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startedAt + decay);
    oscillator.connect(envelope).connect(ctx.destination);
    oscillator.start(startedAt);
    oscillator.stop(startedAt + decay);
  });
}
