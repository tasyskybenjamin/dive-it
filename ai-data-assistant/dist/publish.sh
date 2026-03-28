#!/usr/bin/env bash
# Run from this directory (needs a *real* git, not the Xcode stub).
set -euo pipefail
cd "$(dirname "$0")"

REMOTE="${1:-https://github.com/tasyskybenjamin/dive-it.git}"

# /usr/bin/git on macOS often triggers "install developer tools" until CLT or Homebrew git exists.
find_git() {
  local g
  for g in /opt/homebrew/bin/git /usr/local/bin/git git; do
    if command -v "$g" >/dev/null 2>&1 && "$g" --version >/dev/null 2>&1; then
      command -v "$g"
      return 0
    fi
  done
  return 1
}

if ! GIT="$(find_git)"; then
  echo "未检测到可用的 git（你看到的 xcode-select 说明系统还在用「占位」git）。"
  echo ""
  echo "任选一种方式装好 Git 后再执行本脚本："
  echo "  A) Apple 命令行工具: 在终端执行  xcode-select --install  按提示安装"
  echo "  B) Homebrew:          brew install git"
  echo ""
  echo "装好后可验证:  git --version  应直接输出版本号，而不是 xcode-select 提示。"
  exit 1
fi

echo "Using: $GIT ($("$GIT" --version))"

if [[ ! -d .git ]]; then
  "$GIT" init
  "$GIT" branch -M main
  "$GIT" remote add origin "$REMOTE"
fi

"$GIT" add -A
"$GIT" status
read -r -p "Commit and push to origin main? [y/N] " ok
[[ "$ok" =~ ^[yY]$ ]] || exit 0

"$GIT" commit -m "Release: Dive it Chrome extension + BFF example" || true
"$GIT" push -u origin main

echo "Done. Repo: $REMOTE"
