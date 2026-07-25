# 戒指录音接入

网站现在会在启动时检测本机戒指桥接服务。检测到已连接的戒指后，声音图腾会自动使用戒指录音；未检测到时继续使用浏览器麦克风。

## 推荐启动方式（macOS）

双击项目根目录的 `start_ring_bridge.command`，或在终端执行：

```bash
./start_ring_bridge.command
```

脚本会使用 Python 3.11 创建独立环境、安装桥接所需的最小依赖，并自动发现广播 Nordic UART Service 的戒指。首次运行时，请允许终端访问蓝牙。

## 手动启动

如果不使用启动脚本：

```bash
python3.11 -m venv .venv-ring-bridge
.venv-ring-bridge/bin/pip install -r hmm_gesture/ring_bridge_requirements.txt
.venv-ring-bridge/bin/python hmm_gesture/ring_bridge.py
```

默认使用自动发现。Windows/Linux 也可以显式传入地址：

```bash
.venv-ring-bridge/bin/python hmm_gesture/ring_bridge.py --address F1:C1:8A:35:40:FB
```

还需要系统已安装 `ffmpeg`，用于把戒指的 Speex 录音转换为 WAV。

看到服务运行后，在另一个终端启动网站：

```bash
cd web
npm install
npm run dev
```

打开 `http://localhost:5273`。连接成功后，桥接服务会持续监听戒指：

- 可以直接长按戒指说话，松开后网页会自动收到 WAV、显示声音图腾并提供播放；
- 也可以先点击网页的“开始录音”，按照明确引导完成录音。

## 行为说明

- 当前戒指协议不能由网页命令开始或停止录音，录音动作仍由戒指实体按键控制。
- 网页点击录音后会等待最多 90 秒。
- 不点击网页按钮时，戒指完成录音也会通过后台事件通道自动进入网页。
- 同一时间只接收一段戒指录音。
- 桥接服务未运行、戒指未连接或页面不是从本机打开时，网站会自动使用浏览器麦克风。
- 如果录音结束后才启动桥接服务，主动上传可能已经错过；重新录制一次即可。
