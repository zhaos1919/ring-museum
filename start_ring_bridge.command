#!/bin/zsh
set -e

script_dir=${0:A:h}
venv_dir="$script_dir/.venv-ring-bridge"
python_bin="/opt/homebrew/bin/python3.11"
bridge_port=8765
bridge_status_url="http://127.0.0.1:${bridge_port}/api/ring/status"
local_museum_url="http://127.0.0.1:${bridge_port}/"
production_origin="https://interactimuse.netlify.app"
required_bridge_version=2

if [[ ! -x "$python_bin" ]]; then
  python_bin=$(command -v python3.11 || true)
fi

if [[ -z "$python_bin" || ! -x "$python_bin" ]]; then
  echo "未找到 Python 3.11。请先安装 Python 3.11 或更新脚本中的 python_bin。"
  exit 1
fi

if [[ ! -x "$venv_dir/bin/python" ]]; then
  echo "首次运行：正在创建戒指桥接环境…"
  "$python_bin" -m venv "$venv_dir"
fi

if ! "$venv_dir/bin/python" -c "import aiohttp, bleak, numpy" 2>/dev/null; then
  echo "正在安装戒指桥接依赖…"
  "$venv_dir/bin/pip" install -r "$script_dir/hmm_gesture/ring_bridge_requirements.txt"
fi

# 重复双击时优先复用已经正常运行、且支持线上网页的桥接实例。
if bridge_headers=$(/usr/bin/curl -sS --max-time 2 \
  -D - -o /tmp/interactimuse-ring-status.json \
  -H "Origin: $production_origin" "$bridge_status_url" 2>/dev/null); then
  if [[ "$bridge_headers" == *"Access-Control-Allow-Origin: $production_origin"* ]]; then
    read -r bridge_version bridge_connected <<< "$("$venv_dir/bin/python" - <<'PY'
import json
try:
    with open("/tmp/interactimuse-ring-status.json", encoding="utf-8") as source:
        status = json.load(source)
        print(status.get("bridgeVersion", 0), "yes" if status.get("connected") else "no")
except Exception:
    print(0, "no")
PY
)"
    if (( bridge_version >= required_bridge_version )); then
      if [[ "$bridge_connected" == "yes" ]]; then
        echo "智能戒指桥接已经在运行，并且戒指已连接。"
      else
        echo "智能戒指桥接已经在运行，正在后台自动重试发现戒指。"
        echo "请让戒指保持唤醒并靠近电脑。"
      fi
      echo "正在打开不受浏览器本地网络限制的本机指环版：$local_museum_url"
      /usr/bin/open "$local_museum_url"
      exit 0
    fi
    echo "检测到旧版桥接，正在升级重启…"
  fi
fi

# 如果占用端口的是本项目旧版桥接，安全停止后启动当前版本。
port_pid=$(/usr/sbin/lsof -tiTCP:"$bridge_port" -sTCP:LISTEN 2>/dev/null | /usr/bin/head -1 || true)
if [[ -n "$port_pid" ]]; then
  port_command=$(/bin/ps -p "$port_pid" -o command= 2>/dev/null || true)
  if [[ "$port_command" == *"$script_dir/hmm_gesture/ring_bridge.py"* ]]; then
    echo "检测到旧版戒指桥接仍占用端口，正在重启…"
    /bin/kill "$port_pid"
    for _ in {1..30}; do
      /usr/sbin/lsof -tiTCP:"$bridge_port" -sTCP:LISTEN >/dev/null 2>&1 || break
      /bin/sleep 0.1
    done
  else
    echo "无法启动：端口 $bridge_port 正被其他程序占用。"
    echo "占用进程：${port_command:-PID $port_pid}"
    exit 1
  fi
fi

echo "正在启动戒指桥接。macOS 首次使用时请允许终端访问蓝牙。"
echo "戒指首次扫描失败时服务不会退出；请保持戒指唤醒，网页刷新会触发自动重试。"
(
  for _ in {1..50}; do
    if /usr/bin/curl -sS --max-time 1 "$bridge_status_url" >/dev/null 2>&1; then
      /usr/bin/open "$local_museum_url"
      exit 0
    fi
    /bin/sleep 0.1
  done
) &
exec "$venv_dir/bin/python" -u "$script_dir/hmm_gesture/ring_bridge.py"
