const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8765';
const FALLBACK_BRIDGE_URL = 'http://localhost:8765';
let recordingSequence = 0;
let eventPollStarted = false;

function base64ToBlob(base64, mime) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function recordingFromPayload(payload) {
  const blob = base64ToBlob(payload.audioBase64, payload.mime || 'audio/wav');
  return {
    pitch: payload.pitch,
    volume: payload.volume,
    rhythm: payload.rhythm,
    pitchNorm: payload.pitchNorm,
    audioUrl: URL.createObjectURL(blob),
    fileIndex: payload.fileIndex,
    sequence: payload.sequence,
    source: 'ring',
  };
}

function startEventPolling(baseUrl) {
  if (eventPollStarted) return;
  eventPollStarted = true;
  const poll = async () => {
    while (eventPollStarted) {
      try {
        const response = await fetch(
          `${baseUrl}/api/ring/events?after=${recordingSequence}&timeout=20`,
        );
        if (response.status === 204) continue;
        if (!response.ok) throw new Error('戒指事件通道暂不可用');
        const payload = await response.json();
        recordingSequence = Math.max(recordingSequence, payload.sequence || 0);
        window.dispatchEvent(new CustomEvent('interactimuse:ring-recording', {
          detail: recordingFromPayload(payload),
        }));
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  };
  poll();
}

export async function initRingAudioBridge({
  baseUrl,
  timeoutMs = 5000,
} = {}) {
  const candidates = baseUrl
    ? [baseUrl]
    : [DEFAULT_BRIDGE_URL, FALLBACK_BRIDGE_URL];
  let lastStatus = null;

  for (const candidate of candidates) {
    const status = await probeBridge(candidate, timeoutMs);
    lastStatus = status;
    if (status.connected) return status;
    // 服务已响应但戒指仍在连接时，不再对同一服务换主机名重复探测。
    if (status.bridge) return status;
  }
  return lastStatus || {
    connected: false,
    reason: 'bridge_unreachable',
    remotePage: location.protocol === 'https:',
  };
}

async function probeBridge(baseUrl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}/api/ring/status`, {
      signal: controller.signal,
    });
    if (!response.ok) return { connected: false, reason: 'bridge_error', baseUrl };
    const status = await response.json();
    if (!status.connected) {
      delete window.interactiMuseRing;
      return { ...status, baseUrl };
    }
    recordingSequence = Math.max(recordingSequence, status.recordingSequence || 0);
    startEventPolling(baseUrl);

    window.interactiMuseRing = {
      address: status.address,
      async record({ onLevel } = {}) {
        onLevel?.(0.12);
        const response = await fetch(`${baseUrl}/api/ring/record`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ timeout: 90, after: recordingSequence }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || '戒指录音接收失败');
        onLevel?.(1);
        recordingSequence = Math.max(recordingSequence, payload.sequence || 0);
        return recordingFromPayload(payload);
      },
    };
    window.dispatchEvent(new CustomEvent('interactimuse:ring-ready', {
      detail: status,
    }));
    return { ...status, baseUrl };
  } catch {
    delete window.interactiMuseRing;
    return {
      connected: false,
      reason: 'bridge_unreachable',
      remotePage: location.protocol === 'https:',
      baseUrl,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function mountRingStatusIndicator(element, initialStatus) {
  if (!element) return;

  const render = (status) => {
    const connected = Boolean(status?.connected);
    const connecting = Boolean(status?.connecting);
    const unreachable = status?.reason === 'bridge_unreachable';
    element.dataset.state = connected ? 'connected' : connecting ? 'checking' : 'fallback';
    element.querySelector('.ring-status-label').textContent = connected
      ? '戒指已连接'
      : connecting ? '发现戒指中' : unreachable ? '启动本机桥接' : '本机麦克风';
    const description = connected
      ? `智能戒指已连接${status.address ? ` · ${status.address}` : ''}`
      : connecting
        ? '正在自动发现智能戒指；点击可刷新状态'
        : unreachable
          ? '网页无法访问本机指环桥接。请先运行 start_ring_bridge.command，再点击重试；未连接时使用浏览器麦克风'
          : '戒指未连接，当前使用本机麦克风；点击重试';
    element.setAttribute('aria-label', description);
    element.title = description;
  };

  render(initialStatus);
  element.addEventListener('click', async () => {
    element.dataset.state = 'checking';
    element.setAttribute('aria-expanded', 'true');
    element.querySelector('.ring-status-label').textContent = '正在重试…';
    element.setAttribute('aria-label', '正在重新检查智能戒指连接');
    const status = await initRingAudioBridge({ timeoutMs: 7000 });
    render(status);
    setTimeout(() => element.removeAttribute('aria-expanded'), 1400);
  });
}
