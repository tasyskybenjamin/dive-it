#!/usr/bin/env bash
# 将 A2UI 项目下「除本输出目录外的全部文件」同步到 A2UI/dist，
# 供推送到 https://github.com/tasyskybenjamin/dive-it.git（仓库根目录即为 dist 内容）。
#
# 用法：
#   cd /path/to/A2UI
#   bash scripts/pack-dive-it-dist.sh          # 仅打包
#   bash scripts/pack-dive-it-dist.sh --git    # 打包后在 dist 内 git init / commit（不 push）
# 首次 push 在本机执行：
#   cd dist && git remote add origin https://github.com/tasyskybenjamin/dive-it.git && git push -u origin main
# 可覆盖打包提交作者（可选）：
#   GIT_AUTHOR_NAME="你的名字" GIT_AUTHOR_EMAIL="你的邮箱" bash scripts/pack-dive-it-dist.sh --git
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${ROOT}/dist"
REMOTE="${DIVE_IT_REMOTE:-https://github.com/tasyskybenjamin/dive-it.git}"
DO_GIT=false
if [[ "${1:-}" == "--git" ]]; then
  DO_GIT=true
fi

echo "==> 打包源目录: $ROOT"
echo "==> 输出目录:   $OUT"
rm -rf "$OUT"
mkdir -p "$OUT"

# 仅排除「仓库根的 dist」，不排除 ai-data-assistant/dist 等子目录（rsync 锚定在传输根）
rsync -a \
  --delete \
  --exclude='.git/' \
  --exclude='/dist/' \
  --exclude='.DS_Store' \
  --exclude='node_modules/' \
  --exclude='.cursor/' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='*.pem' \
  --exclude='npm-debug.log*' \
  "${ROOT}/" "${OUT}/"

# 去掉误拷贝的嵌套 .git
find "$OUT" -name '.git' -type d -print 2>/dev/null | while read -r g; do
  rm -rf "$g"
done

# 分发说明（GitHub 上可见）
cat > "${OUT}/PACKAGING.txt" << EOF
本目录为 A2UI 项目的完整快照（由 A2UI/scripts/pack-dive-it-dist.sh 生成）。
已排除: .git, 顶层 dist/, node_modules, .env, .cursor 等。
开发与 PRD 主路径见 ai-data-assistant/。
远程约定: ${REMOTE}
EOF

echo "==> 完成。文件数（约）: $(find "$OUT" -type f | wc -l | tr -d ' ')"

if [[ "$DO_GIT" == true ]]; then
  if ! command -v git >/dev/null 2>&1; then
    echo "错误: 未找到 git"
    exit 1
  fi
  cd "$OUT"
  git init
  git branch -M main
  # 仅写入本仓库，避免未配置全局 user 时 commit 失败
  git config user.email "${GIT_AUTHOR_EMAIL:-tasyskybenjamin@users.noreply.github.com}"
  git config user.name "${GIT_AUTHOR_NAME:-tasyskybenjamin}"
  git add -A
  git status
  if git diff --cached --quiet; then
    echo "无变更可提交"
    exit 0
  fi
  git commit -m "chore: packaged snapshot from A2UI (pack-dive-it-dist.sh)"
  echo ""
  echo "==> 请在 dist 目录添加远程并推送，例如："
  echo "    cd \"$OUT\""
  echo "    git remote add origin \"$REMOTE\""
  echo "    git push -u origin main"
  echo "    # 若远端历史不一致: git push -u origin main --force"
fi
