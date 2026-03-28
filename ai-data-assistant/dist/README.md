# Dive it

Chrome extension: select text on any page, then either **copy plain text** (no analysis) or type a short question and submit **Dive it**. Dive builds a structured JSON payload and optionally POSTs it to your **BFF**, which holds the LLM API key and returns `{ "reply": "..." }`.

## Layout

| Path | Description |
|------|-------------|
| `chrome-extension/` | Manifest V3 extension (content script, options, popup, background) |
| `bff-example/` | Minimal Node 18+ HTTP server (`server.mjs`) calling OpenAI Chat Completions |

## Quick start (local)

1. **BFF**

   ```bash
   cd bff-example
   export OPENAI_API_KEY='your-key'   # never commit real keys
   node server.mjs
   ```

   Default: `http://127.0.0.1:8787/dive`

2. **Extension**

   - Open `chrome://extensions`, enable **Developer mode**
   - **Load unpacked** → choose the `chrome-extension` folder
   - **Options**: set BFF URL to `http://127.0.0.1:8787/dive` (type manually; avoid smart quotes from Word)

3. On any normal HTTPS page, select text → **复制原文** or enter prompt → **Dive it**. Open the extension popup to see JSON and model reply.

**Note:** If the page already embeds a dive bar with id `dive-bar` (e.g. this repo’s `prototype_v1.0.html`), the extension **does not** inject a second bar—use the page’s UI only on those URLs.

## BFF contract

- **Request**: `POST`, `Content-Type: application/json`, body = Dive JSON (`schema: dive-deep/v1`, `selection`, `question`, `page`, `rowContext`, …).
- **Response**: `200` + JSON with at least `{ "reply": "<string>" }`.

## Security

- Do **not** put LLM API keys in the extension or in this repo.
- Rotate any key that was ever pasted into a chat or committed by mistake.

## Publish this folder to GitHub

The `dist/` directory is meant to be the **root of** [github.com/tasyskybenjamin/dive-it](https://github.com/tasyskybenjamin/dive-it).

### macOS：先要有「真」Git

若运行 `git --version` 只提示 `xcode-select: ... No developer tools`，说明系统还没装好命令行工具。任选其一：

1. **推荐**：终端执行 `xcode-select --install`，在弹窗里完成「Command Line Tools」安装。  
2. 或已装 [Homebrew](https://brew.sh)：`brew install git`（脚本会优先用 `/opt/homebrew/bin/git`）。

装好后 `git --version` 应直接打印版本号，再执行：

```bash
cd path/to/ai-data-assistant/dist
chmod +x publish.sh
./publish.sh
```

推送前请在本机配置好 GitHub 鉴权（HTTPS 个人访问令牌，或 SSH key）。

**手动**（与脚本等价）：

```bash
cd dist
git init
git branch -M main
git remote add origin https://github.com/tasyskybenjamin/dive-it.git
git add -A
git commit -m "Initial release: Dive it"
git push -u origin main
```

If the remote already has commits, use `git pull origin main --rebase` first or create an empty repo on GitHub.

## License

Use at your own risk; no warranty.
