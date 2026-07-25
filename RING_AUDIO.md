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

## 在 Netlify 网站上连接指环

线上网页不能直接连接电脑蓝牙，仍需由访问网页的同一台电脑运行本机桥接：

1. 双击项目根目录的 `start_ring_bridge.command`，保持终端窗口运行；
2. 使用同一台电脑打开 `https://interactimuse.netlify.app`；
3. 点击页面右上角的指环状态按钮重新检测；
4. 浏览器如提示允许访问本地网络，请选择允许。

为避免 Safari、Chrome 等浏览器阻止公网 HTTPS 页面访问本机服务，启动脚本
现在会自动打开 `http://127.0.0.1:8765`。这是由同一个桥接进程托管的本机
指环版网页，功能和线上版一致，但网页与戒指桥接同源，因此连接最稳定。线上
页面检测不到桥接时，也会显示“打开本机指环版”入口。

桥接服务只监听 `127.0.0.1:8765`，不会暴露到公网。服务现在允许正式
Netlify 域名和该项目的部署预览域名访问，并支持浏览器的 Private Network
Access 预检。手机或另一台电脑打开网站时，无法跨设备访问这台电脑上的本机
桥接；这种情况会继续使用浏览器麦克风。
