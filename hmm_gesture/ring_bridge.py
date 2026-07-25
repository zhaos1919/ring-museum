"""Local HTTP bridge between the Ring Sound BLE SDK and the museum website."""

from __future__ import annotations

import argparse
import asyncio
import base64
import io
import sys
import wave
import re
from pathlib import Path
from typing import Any

import numpy as np
from aiohttp import web
from bleak import BleakScanner

SDK_DIR = Path(__file__).resolve().parent / "ring_sdk"
WEB_DIST_DIR = Path(__file__).resolve().parent.parent / "web" / "dist"
BRIDGE_VERSION = 2
sys.path.insert(0, str(SDK_DIR))
import ring_sound as sdk  # noqa: E402


class RingBridge:
    def __init__(self, address: str | None, command_timeout_s: float = 10.0) -> None:
        self.requested_address = address
        self.address: str | None = None if address in (None, "", "auto") else address
        self.discovered_device: Any | None = None
        self.command_timeout_s = command_timeout_s
        self.client: sdk.RingSoundClient | None = None
        self.connect_lock = asyncio.Lock()
        self.record_lock = asyncio.Lock()
        self.connection_task: asyncio.Task[None] | None = None
        self.receiver_task: asyncio.Task[None] | None = None
        self.recording_condition = asyncio.Condition()
        self.recording_sequence = 0
        self.latest_recording: dict[str, Any] | None = None
        self.last_error: str | None = None

    @property
    def connected(self) -> bool:
        return bool(self.client and self.client.is_connected)

    async def connect(self) -> None:
        async with self.connect_lock:
            if self.connected:
                return
            await self.disconnect()
            try:
                if not self.address:
                    self.discovered_device = await discover_ring()
                    self.address = str(self.discovered_device.address)
                transport = sdk.NusClient(
                    address=self.address,
                    discovered_device=self.discovered_device,
                )
                self.client = sdk.RingSoundClient(
                    transport=transport,
                    command_timeout_s=self.command_timeout_s,
                )
                await self.client.connect()
                sdk.enable_time_sync(self.client)
                self.last_error = None
            except Exception as exc:
                self.client = None
                if self.requested_address in (None, "", "auto"):
                    self.address = None
                    self.discovered_device = None
                self.last_error = str(exc)
                raise

    async def disconnect(self) -> None:
        client, self.client = self.client, None
        if client:
            try:
                await client.disconnect()
            except Exception:
                pass

    def ensure_receiver(self) -> None:
        if self.connected and (self.receiver_task is None or self.receiver_task.done()):
            self.receiver_task = asyncio.create_task(self._receive_loop())

    async def _receive_loop(self) -> None:
        """Continuously receive recordings pushed after the ring button is released."""
        while self.connected:
            assert self.client is not None
            try:
                file_index, raw_audio = await sdk.receive_auto_audio_file(
                    self.client,
                    timeout_s=3600.0,
                )
                wav_bytes = sdk.decode_audio_to_wav(raw_audio)
                payload = {
                    "fileIndex": file_index,
                    "audioBase64": base64.b64encode(wav_bytes).decode("ascii"),
                    "mime": "audio/wav",
                    **analyze_wav(wav_bytes),
                }
                async with self.recording_condition:
                    self.recording_sequence += 1
                    payload["sequence"] = self.recording_sequence
                    self.latest_recording = payload
                    self.recording_condition.notify_all()
                print(f"已收到戒指录音 #{file_index}，网页事件序号 {self.recording_sequence}")
            except asyncio.CancelledError:
                raise
            except sdk.TimeoutError:
                continue
            except Exception as exc:
                self.last_error = str(exc)
                print(f"戒指录音接收失败：{exc}")
                if not self.connected:
                    break
                await asyncio.sleep(0.5)

    async def wait_for_recording(
        self,
        *,
        after: int,
        timeout_s: float,
    ) -> dict[str, Any] | None:
        if self.latest_recording and self.recording_sequence > after:
            return self.latest_recording
        try:
            async with self.recording_condition:
                await asyncio.wait_for(
                    self.recording_condition.wait_for(
                        lambda: self.recording_sequence > after
                    ),
                    timeout=timeout_s,
                )
        except asyncio.TimeoutError:
            return None
        return self.latest_recording


async def discover_ring(timeout_s: float = 15.0) -> Any:
    """Find a Ring Sound device by its advertised Nordic UART service.

    On macOS Bleak returns a CoreBluetooth UUID instead of the hardware MAC.
    Passing the discovered address back to BleakClient works on all supported
    platforms and avoids relying on a platform-specific address format.
    """
    nus_uuid = sdk.NUS_SERVICE_UUID.lower()

    def has_nus(_device: Any, advertisement: Any) -> bool:
        service_uuids = {
            str(value).lower()
            for value in (getattr(advertisement, "service_uuids", None) or ())
        }
        return nus_uuid in service_uuids

    device = await BleakScanner.find_device_by_filter(has_nus, timeout=timeout_s)
    if device is None:
        raise sdk.TransportError(
            "未发现广播 Nordic UART Service 的戒指。请确认戒指已开机、靠近电脑，"
            "且终端拥有蓝牙权限"
        )
    return device


def analyze_wav(wav_bytes: bytes) -> dict[str, float | int]:
    """Extract the same compact feature set consumed by VoiceSeal."""
    with wave.open(io.BytesIO(wav_bytes), "rb") as wav_file:
        sample_rate = wav_file.getframerate()
        channels = wav_file.getnchannels()
        sample_width = wav_file.getsampwidth()
        frames = wav_file.readframes(wav_file.getnframes())

    if sample_width != 2:
        raise ValueError(f"仅支持 16-bit WAV，当前 sample_width={sample_width}")
    samples = np.frombuffer(frames, dtype="<i2").astype(np.float32)
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    samples /= 32768.0

    if samples.size == 0:
        return {"pitch": 180.0, "volume": 0.0, "rhythm": 2, "pitchNorm": 0.375}

    rms = float(np.sqrt(np.mean(samples * samples)))
    volume = min(1.0, rms * 7.0)
    frame_size = 2048
    hop = 512
    pitches: list[float] = []
    energies: list[float] = []
    window = np.hanning(frame_size)

    for start in range(0, max(1, samples.size - frame_size + 1), hop):
        frame = samples[start : start + frame_size]
        if frame.size < frame_size:
            frame = np.pad(frame, (0, frame_size - frame.size))
        energy = float(np.sqrt(np.mean(frame * frame)))
        energies.append(energy)
        if energy < 0.01:
            continue
        spectrum = np.abs(np.fft.rfft(frame * window))
        min_bin = max(1, int(80 * frame_size / sample_rate))
        max_bin = min(len(spectrum), int(400 * frame_size / sample_rate) + 1)
        if max_bin > min_bin:
            peak_bin = min_bin + int(np.argmax(spectrum[min_bin:max_bin]))
            pitches.append(peak_bin * sample_rate / frame_size)

    pitch = float(np.median(pitches)) if pitches else 180.0
    threshold = max(0.035, float(np.median(energies)) * 1.7) if energies else 0.035
    onsets = 0
    above = False
    for energy in energies:
        if not above and energy > threshold:
            onsets += 1
            above = True
        elif above and energy < threshold * 0.55:
            above = False
    rhythm = max(2, min(6, onsets or 2))
    return {
        "pitch": round(pitch, 2),
        "volume": round(volume, 4),
        "rhythm": rhythm,
        "pitchNorm": round(max(0.0, min(1.0, (pitch - 90.0) / 240.0)), 4),
    }


def cors_headers(request: web.Request) -> dict[str, str]:
    origin = request.headers.get("Origin", "")
    is_local = origin.startswith(("http://localhost:", "http://127.0.0.1:"))
    is_netlify = bool(re.fullmatch(
        r"https://(?:[a-z0-9-]+--)?interactimuse\.netlify\.app",
        origin,
    ))
    allowed = origin if is_local or is_netlify else ""
    headers = {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Cache-Control": "no-store",
        "Vary": "Origin",
    }
    if request.headers.get("Access-Control-Request-Private-Network") == "true":
        headers["Access-Control-Allow-Private-Network"] = "true"
    return headers


async def options(request: web.Request) -> web.Response:
    return web.Response(status=204, headers=cors_headers(request))


async def status(request: web.Request) -> web.Response:
    bridge: RingBridge = request.app["bridge"]
    connection_task = bridge.connection_task
    if not bridge.connected and (connection_task is None or connection_task.done()):
        bridge.connection_task = asyncio.create_task(connect_in_background(request.app))
    bridge.ensure_receiver()
    return web.json_response(
        {
            "bridge": True,
            "bridgeVersion": BRIDGE_VERSION,
            "connected": bridge.connected,
            "connecting": not bridge.connected,
            "address": bridge.address,
            "error": bridge.last_error,
            "recordingSequence": bridge.recording_sequence,
        },
        headers=cors_headers(request),
    )


async def local_web(request: web.Request) -> web.StreamResponse:
    """Serve the built museum locally so ring access never depends on PNA/CORS."""
    if not WEB_DIST_DIR.is_dir():
        return web.Response(
            text=(
                "本机网页尚未构建。请在项目 web 目录运行 npm install && npm run build，"
                "然后重新启动桥接。"
            ),
            status=503,
            content_type="text/plain",
            charset="utf-8",
        )

    requested = request.match_info.get("path", "").lstrip("/") or "index.html"
    candidate = (WEB_DIST_DIR / requested).resolve()
    try:
        candidate.relative_to(WEB_DIST_DIR.resolve())
    except ValueError:
        raise web.HTTPForbidden()

    if candidate.is_file():
        return web.FileResponse(candidate)
    # 当前项目没有 history 路由；回退首页仅用于本机入口及尾部斜杠。
    return web.FileResponse(WEB_DIST_DIR / "index.html")


async def record(request: web.Request) -> web.Response:
    bridge: RingBridge = request.app["bridge"]
    body = await request.json() if request.can_read_body else {}
    timeout_s = max(5.0, min(300.0, float(body.get("timeout", 90.0))))
    after = max(0, int(body.get("after", bridge.recording_sequence)))
    try:
        await bridge.connect()
        bridge.ensure_receiver()
        payload = await bridge.wait_for_recording(after=after, timeout_s=timeout_s)
        if payload is None:
            raise sdk.TimeoutError("未收到新的戒指录音")
        return web.json_response(payload, headers=cors_headers(request))
    except web.HTTPException:
        raise
    except sdk.TimeoutError as exc:
        return web.json_response(
            {"error": f"等待戒指录音超时：{exc}"},
            status=408,
            headers=cors_headers(request),
        )
    except Exception as exc:
        return web.json_response(
            {"error": str(exc)},
            status=503,
            headers=cors_headers(request),
        )


async def recording_events(request: web.Request) -> web.Response:
    bridge: RingBridge = request.app["bridge"]
    after = max(0, int(request.query.get("after", "0")))
    timeout_s = max(1.0, min(30.0, float(request.query.get("timeout", "20"))))
    bridge.ensure_receiver()
    payload = await bridge.wait_for_recording(after=after, timeout_s=timeout_s)
    if payload is None:
        return web.Response(status=204, headers=cors_headers(request))
    return web.json_response(payload, headers=cors_headers(request))


async def cleanup(app: web.Application) -> None:
    bridge: RingBridge = app["bridge"]
    connection_task = bridge.connection_task
    if connection_task and not connection_task.done():
        connection_task.cancel()
        await asyncio.gather(connection_task, return_exceptions=True)
    if bridge.receiver_task and not bridge.receiver_task.done():
        bridge.receiver_task.cancel()
        await asyncio.gather(bridge.receiver_task, return_exceptions=True)
    await app["bridge"].disconnect()


async def connect_in_background(app: web.Application) -> None:
    bridge: RingBridge = app["bridge"]
    target = bridge.address or "（自动发现）"
    print(f"正在连接戒指 {target} …")
    try:
        await bridge.connect()
        bridge.ensure_receiver()
        print("戒指已连接，网页录音桥接已就绪")
    except Exception as exc:
        print(f"戒指暂未连接：{exc}")
        print("服务将继续运行，网页探测时会再次尝试连接")


async def startup(app: web.Application) -> None:
    bridge: RingBridge = app["bridge"]
    bridge.connection_task = asyncio.create_task(connect_in_background(app))


def create_app(address: str | None = None) -> web.Application:
    app = web.Application(client_max_size=16 * 1024 * 1024)
    app["bridge"] = RingBridge(address)
    app.router.add_route("OPTIONS", "/{path:.*}", options)
    app.router.add_get("/api/ring/status", status)
    app.router.add_post("/api/ring/record", record)
    app.router.add_get("/api/ring/events", recording_events)
    app.router.add_get("/{path:.*}", local_web)
    app.on_startup.append(startup)
    app.on_cleanup.append(cleanup)
    return app


def main() -> None:
    parser = argparse.ArgumentParser(description="戒指录音本地网页桥接服务")
    parser.add_argument(
        "--address",
        default="auto",
        help="戒指 BLE 地址；默认 auto，macOS 推荐保持自动发现",
    )
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    web.run_app(create_app(args.address), host=args.host, port=args.port)


if __name__ == "__main__":
    main()
