#!/bin/zsh
set -e

script_dir=${0:A:h}
venv_dir="$script_dir/.venv-ring-bridge"
python_bin="/opt/homebrew/bin/python3.11"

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

echo "正在启动戒指桥接。macOS 首次使用时请允许终端访问蓝牙。"
exec "$venv_dir/bin/python" "$script_dir/hmm_gesture/ring_bridge.py"
