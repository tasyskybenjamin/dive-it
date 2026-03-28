#!/usr/bin/env bash
# 后台启动 Moltbot Gateway，再以前台启动 A2UI MVP BFF。
# 用法：在 ai-data-assistant 目录执行  npm run mvp:moltbot
# 可通过环境变量覆盖：MOLTBOT_ROOT、CLAWDBOT_SKIP_CHANNELS

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ASSISTANT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
MOLTBOT_ROOT="${MOLTBOT_ROOT:-$HOME/Desktop/clawbot/moltbot-main}"
export MOLTBOT_ROOT
export MOLTBOT_AGENT_ID="${MOLTBOT_AGENT_ID:-main}"
# 勿在父进程默认 export CLAWDBOT_GATEWAY_TOKEN：CLI 连接时 env 优先于配置文件，会与「仅写在 gateway.auth.token」的 Gateway 不一致。

if [[ ! -f "$MOLTBOT_ROOT/package.json" ]]; then
  echo "错误: MOLTBOT_ROOT 无效: $MOLTBOT_ROOT"
  echo "请 export MOLTBOT_ROOT=/你的路径/moltbot-main"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "错误: 需要 node"
  exit 1
fi

GW_PID=""
cleanup() {
  if [[ -n "${GW_PID}" ]] && kill -0 "${GW_PID}" 2>/dev/null; then
    echo ""
    echo "==> 停止 Gateway (pid ${GW_PID})…"
    kill "${GW_PID}" 2>/dev/null || true
    wait "${GW_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "==> 启动 Moltbot Gateway（后台）: $MOLTBOT_ROOT"
echo "    CLAWDBOT_SKIP_CHANNELS=${CLAWDBOT_SKIP_CHANNELS:-1}"
echo "    若配置里无 gateway.auth.token：子进程内默认 CLAWDBOT_GATEWAY_TOKEN=a2ui-mvp-local（与手动说明一致）"
echo "    使用 --allow-unconfigured"
(
  cd "$MOLTBOT_ROOT"
  export CLAWDBOT_SKIP_CHANNELS="${CLAWDBOT_SKIP_CHANNELS:-1}"
  # 仅在本 shell 内默认令牌，不 export 给后面的 npm run mvp，避免覆盖「配置文件里的 token」
  export CLAWDBOT_GATEWAY_TOKEN="${CLAWDBOT_GATEWAY_TOKEN:-a2ui-mvp-local}"
  node scripts/run-node.mjs --dev gateway --allow-unconfigured
) &
GW_PID=$!

echo "==> 等待 Gateway 就绪（约 5s）…"
sleep 5

# 未手动指定 PORT 时，若 8787 已被占用则顺延，避免 EADDRINUSE
if [[ -z "${PORT:-}" ]]; then
  PORT=8787
  if command -v lsof >/dev/null 2>&1; then
    while lsof -iTCP:"$PORT" -sTCP:LISTEN -P >/dev/null 2>&1; do
      echo "==> 端口 $PORT 已被占用，尝试 $((PORT + 1)) …"
      PORT=$((PORT + 1))
      if [[ "$PORT" -gt 8810 ]]; then
        echo "错误: 8787–8810 均无空闲端口，请手动: export PORT=… 或结束占用进程"
        echo "    查看占用: lsof -iTCP:8787 -sTCP:LISTEN"
        exit 1
      fi
    done
  fi
  export PORT
fi

echo "==> 启动 MVP BFF（前台） PORT=$PORT MOLTBOT_ROOT=$MOLTBOT_ROOT"
cd "$ASSISTANT_ROOT"
exec npm run mvp
