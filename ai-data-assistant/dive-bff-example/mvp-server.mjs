/**
 * 本地一键 MVP：静态页 + POST /dive → 本机 Moltbot（clawdbot）· 不直连大模型 API
 *
 * 推荐（同步拿到模型回复）：
 *   1) 另开终端启动 Gateway（未设 gateway.mode 时需 --allow-unconfigured；auth=token 时需令牌）：
 *      任选其一：在配置中写 gateway.auth.token；或仅在本终端 export CLAWDBOT_GATEWAY_TOKEN=你的令牌 再启动 Gateway。
 *      勿在运行 npm run mvp 的终端随便 export 与配置不同的令牌（CLI 会优先用环境变量）。
 *      cd <moltbot-main> && CLAWDBOT_SKIP_CHANNELS=1 node scripts/run-node.mjs --dev gateway --allow-unconfigured
 *      长期可：moltbot config set gateway.mode local
 *   2) export MOLTBOT_ROOT="$HOME/Desktop/clawbot/moltbot-main"
 *   3) cd ai-data-assistant && npm run mvp
 *   未设置 PORT 时若 8787 被占用会自动尝试 8788…（上限 8810）；也可手动 export PORT=8788
 *
 * 原理：执行 `node scripts/run-node.mjs agent --message ... --agent main --json`（与官方 CLI 相同，经 Gateway WebSocket 等待完整回复）。
 *
 * 可选（HTTP Webhook，仅异步）：
 *   export CLAWBOT_URL='http://127.0.0.1:18789/hooks/agent'
 *   并启用配置 hooks.enabled + hooks.token；该接口固定返回 202，BFF 只能提示 runId，无法在一条 HTTP 里取正文。
 *   鉴权：Authorization: Bearer <token> 或 x-moltbot-token
 *
 * 一键脚本：npm run mvp:moltbot（Gateway 子进程内默认令牌 a2ui-mvp-local；若 ~/.clawdbot/moltbot.json 已有 gateway.auth.token 则 CLI 不注入 env，与 Moltbot 行为一致）
 *
 * 浏览器：http://127.0.0.1:8787/prototype/prototype_v1.0.html?mvp=1
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSISTANT_ROOT = path.resolve(__dirname, '..');

const MOLTBOT_ROOT = (process.env.MOLTBOT_ROOT || '').trim();
const MOLTBOT_AGENT_ID = (process.env.MOLTBOT_AGENT_ID || 'main').trim();
const MOLTBOT_CLI_TIMEOUT_MS = Number(process.env.MOLTBOT_CLI_TIMEOUT_MS || process.env.CLAWBOT_TIMEOUT_MS || 180000);

const CLAWBOT_URL = (process.env.CLAWBOT_URL || '').trim();
const CLAWBOT_TOKEN = (process.env.CLAWBOT_TOKEN || '').trim();
const CLAWBOT_HOOK_TOKEN = (process.env.CLAWBOT_HOOK_TOKEN || '').trim();
const CLAWBOT_SESSION_KEY = (process.env.CLAWBOT_SESSION_KEY || 't:dev:u:local:c:mvp').trim();
const CLAWBOT_BODY_STYLE = (process.env.CLAWBOT_BODY_STYLE || 'moltbot_hooks_agent').trim();
const CLAWBOT_TIMEOUT_MS = Number(process.env.CLAWBOT_TIMEOUT_MS || 120000);

const PORT_RAW = (process.env.PORT || '').trim();
const PORT_EXPLICIT = PORT_RAW !== '';
const PORT_START = PORT_EXPLICIT ? Number(PORT_RAW) : 8787;
const PORT_MAX_TRY = 8810;
if (PORT_EXPLICIT && (!Number.isInteger(PORT_START) || PORT_START < 1 || PORT_START > 65535)) {
  console.error('Invalid PORT:', PORT_RAW);
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJson(res, code, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body);
}

function safeFileForUrl(urlPath) {
  const clean = urlPath.split('?')[0];
  if (!clean.startsWith('/prototype/') && !clean.startsWith('/prd/')) return null;
  const rel = clean.replace(/^\/(prototype|prd)\//, '$1/');
  const full = path.normalize(path.join(ASSISTANT_ROOT, rel));
  const root = ASSISTANT_ROOT + path.sep;
  if (!full.startsWith(root)) return null;
  if (
    !full.startsWith(path.join(ASSISTANT_ROOT, 'prototype') + path.sep) &&
    !full.startsWith(path.join(ASSISTANT_ROOT, 'prd') + path.sep)
  ) {
    return null;
  }
  return full;
}

function serveStatic(req, res, filePath) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(filePath).pipe(res);
  });
}

function mockCostSummary(from, to) {
  return {
    tool: 'get_cost_summary',
    currency: 'CNY',
    total: 75920,
    previous_total: 63073,
    change_abs: 12847,
    change_pct: 20.38,
    period: { from, to }
  };
}

function mockCostByProduct(from, to) {
  return {
    tool: 'get_cost_by_product',
    period: { from, to },
    lines: [
      { product_line: '计算', amount: 31200, share_pct: 41.1 },
      { product_line: '存储', amount: 22100, share_pct: 29.1 },
      { product_line: 'CDN', amount: 18620, share_pct: 24.5 },
      { product_line: '其他', amount: 4000, share_pct: 5.3 }
    ]
  };
}

function mockAnomalyEvents(from, to) {
  return {
    tool: 'get_anomaly_events',
    period: { from, to },
    events: [
      { type: 'usage_spike', tenant: '天云科技', detail: '计算实例规格升级', date: '2025-03-26' },
      { type: 'new_resource', detail: '华东区域新增对象存储桶', date: '2025-03-25' }
    ]
  };
}

function parseQuery(u) {
  const q = {};
  const i = u.indexOf('?');
  if (i === -1) return q;
  new URLSearchParams(u.slice(i)).forEach((v, k) => {
    q[k] = v;
  });
  return q;
}

function buildDiveMessageText(payload, toolBundle) {
  return (
    '【云运营助手 · BFF 转发】\n\n' +
    '以下为用户端 dive-deep/v1 请求体：\n' +
    JSON.stringify(payload, null, 2) +
    '\n\n以下为 BFF 侧「模拟只读工具」已拉取的 JSON（MVP 内联；生产可由你在 clawbot 内改为真实 HTTP 工具）：\n' +
    JSON.stringify(toolBundle, null, 2) +
    '\n\n请结合用户追问用中文给出分析；事实以工具 JSON 为准，推断请标明「推测」。'
  );
}

function buildOfflineReply(payload, ctx) {
  const s = ctx.summary;
  const top = ctx.byProduct.lines[0];
  return (
    '【MVP · 离线】未配置 MOLTBOT_ROOT，且未配置 CLAWBOT_URL。以下为 BFF 内置**模拟工具**摘要：\n\n' +
    `· 成本汇总：本期 ¥${s.total.toLocaleString('zh-CN')}，较前一期 ¥${s.previous_total.toLocaleString('zh-CN')} 变化约 +${s.change_pct}%。\n` +
    `· 产品线占比最高：**${top.product_line}**（约 ${top.share_pct}%）。\n` +
    `· 异常事件样例：${ctx.events.events.map((e) => e.detail).join('；')}。\n\n` +
    `——\n用户划词：「${payload.selection || ''}」\n追问：${payload.question || ''}\n\n` +
    '要接桌面 Moltbot：\n' +
    '  1) 先启动 Gateway（见本文件头注释）\n' +
    '  2) export MOLTBOT_ROOT="$HOME/Desktop/clawbot/moltbot-main"\n' +
    '  3) 重启 npm run mvp\n' +
    '（可选）仅异步触发钩子：CLAWBOT_URL=http://127.0.0.1:18789/hooks/agent + hooks.token'
  );
}

function extractReplyFromClawbotResponse(rawText, contentType) {
  const t = (rawText || '').trim();
  if (!t) return '';
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('application/json')) {
    try {
      const data = JSON.parse(t);
      if (typeof data.reply === 'string') return data.reply;
      if (typeof data.text === 'string') return data.text;
      if (typeof data.message === 'string') return data.message;
      if (typeof data.answer === 'string') return data.answer;
      if (data.result && typeof data.result.reply === 'string') return data.result.reply;
      if (data.data && typeof data.data.reply === 'string') return data.data.reply;
      return JSON.stringify(data, null, 2);
    } catch {
      return t;
    }
  }
  return t;
}

/** 与 start-mvp-with-moltbot.sh 里 Gateway 子 shell 默认一致 */
const MVP_DEFAULT_GATEWAY_TOKEN = 'a2ui-mvp-local';

function resolveMoltbotConfigPathForMvp() {
  const envPath = (process.env.CLAWDBOT_CONFIG_PATH || process.env.MOLTBOT_CONFIG_PATH || '').trim();
  if (envPath && fs.existsSync(envPath)) return envPath;
  const stateDir = (process.env.CLAWDBOT_STATE_DIR || process.env.MOLTBOT_STATE_DIR || '').trim();
  if (stateDir) {
    const p = path.join(stateDir, 'moltbot.json');
    if (fs.existsSync(p)) return p;
  }
  const home = process.env.HOME || '';
  for (const base of ['.clawdbot', '.moltbot']) {
    const p = path.join(home, base, 'moltbot.json');
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function readGatewayAuthTokenFromMoltbotConfig() {
  const configPath = resolveMoltbotConfigPathForMvp();
  if (!configPath) return null;
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const j = JSON.parse(raw);
    const t = j?.gateway?.auth?.token;
    return typeof t === 'string' && t.trim() ? t.trim() : null;
  } catch {
    return null;
  }
}

/** 本地 CLI：env 优先于配置文件；无 env 且有配置 token 时不注入，避免覆盖 */
function envForMoltbotAgentChild() {
  const env = { ...process.env };
  if ((env.CLAWDBOT_GATEWAY_TOKEN || '').trim()) return env;
  if (readGatewayAuthTokenFromMoltbotConfig()) return env;
  env.CLAWDBOT_GATEWAY_TOKEN = MVP_DEFAULT_GATEWAY_TOKEN;
  return env;
}

function buildClawbotRequestBody(messageText, sessionKey, divePayload, toolBundle, bffRequestId) {
  if (CLAWBOT_BODY_STYLE === 'moltbot_hooks_agent') {
    return {
      message: messageText,
      name: 'A2UI-MVP',
      sessionKey,
      deliver: false,
      wakeMode: 'now',
      timeoutSeconds: Math.ceil(CLAWBOT_TIMEOUT_MS / 1000)
    };
  }
  return {
    message: messageText,
    sessionKey,
    divePayload,
    toolContext: toolBundle,
    bff_request_id: bffRequestId,
    schema: 'bff-to-clawbot/v1'
  };
}

/** moltbot agent --json 仍可能把插件彩色日志打到 stdout，需剥离 ANSI 并抽出 JSON 对象 */
function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
}

function extractFirstBalancedJsonObject(s) {
  const start = s.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (inString) {
      if (c === '\\') escape = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

function parseMoltbotAgentJsonOutput(stdout, stderr) {
  const cleaned = stripAnsi((stdout || '').trim());
  try {
    return JSON.parse(cleaned);
  } catch {
    const blob = extractFirstBalancedJsonObject(cleaned);
    if (blob) {
      try {
        return JSON.parse(blob);
      } catch (e2) {
        throw new Error(
          'moltbot --json 输出含非 JSON 前缀，提取对象后仍无法解析：' +
            String(e2?.message || e2) +
            '\n---\n' +
            blob.slice(0, 800)
        );
      }
    }
    const tail = stripAnsi((stderr || '').trim());
    throw new Error(
      '无法解析 moltbot --json 输出（请确认 Gateway 已启动且已 onboard）。stdout 前 800 字：\n' +
        cleaned.slice(0, 800) +
        (tail ? '\n--- stderr ---\n' + tail.slice(0, 500) : '')
    );
  }
}

function runMoltbotCli(messageText) {
  const runner = path.join(MOLTBOT_ROOT, 'scripts/run-node.mjs');
  if (!fs.existsSync(runner)) {
    return Promise.reject(new Error('找不到 ' + runner + '，请检查 MOLTBOT_ROOT'));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [runner, 'agent', '--message', messageText, '--agent', MOLTBOT_AGENT_ID, '--json'], {
      cwd: MOLTBOT_ROOT,
      env: envForMoltbotAgentChild(),
      timeout: MOLTBOT_CLI_TIMEOUT_MS
    });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      out += d;
    });
    child.stderr.on('data', (d) => {
      err += d;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0 && code !== null) {
        reject(new Error((stripAnsi(err.trim() || out.trim()) || 'moltbot agent 退出码 ' + code).slice(0, 1200)));
        return;
      }
      let data;
      try {
        data = parseMoltbotAgentJsonOutput(out, err);
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      const payloads = data?.result?.payloads ?? [];
      const texts = payloads.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean);
      const reply =
        texts.join('\n\n').trim() ||
        (typeof data?.summary === 'string' && data.summary.trim() ? data.summary.trim() : '') ||
        '（Moltbot 未返回文本 payloads，完整 JSON 见服务端日志）';
      resolve(reply);
    });
  });
}

async function forwardToClawbotHttp(messageText, sessionKey, divePayload, toolBundle, bffRequestId) {
  const bodyObj = buildClawbotRequestBody(messageText, sessionKey, divePayload, toolBundle, bffRequestId);
  const bodyStr = JSON.stringify(bodyObj);

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
    'X-Request-Id': bffRequestId,
    'User-Agent': 'ai-data-assistant-mvp-bff/1.0'
  };
  if (CLAWBOT_TOKEN) headers['Authorization'] = 'Bearer ' + CLAWBOT_TOKEN;
  if (CLAWBOT_HOOK_TOKEN) {
    headers['x-moltbot-token'] = CLAWBOT_HOOK_TOKEN;
    headers['x-openclaw-token'] = CLAWBOT_HOOK_TOKEN;
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), CLAWBOT_TIMEOUT_MS);

  let r;
  try {
    r = await fetch(CLAWBOT_URL, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal: ac.signal
    });
  } catch (e) {
    clearTimeout(timer);
    if (e.name === 'AbortError') throw new Error('clawbot 请求超时（' + CLAWBOT_TIMEOUT_MS + 'ms）');
    throw new Error('clawbot 不可达: ' + (e.message || e));
  }
  clearTimeout(timer);

  const raw = await r.text();

  if (r.status === 202) {
    let data = {};
    try {
      data = JSON.parse(raw);
    } catch {
      /* ignore */
    }
    const runId = data.runId != null ? String(data.runId) : '';
    return (
      '【Moltbot】HTTP 钩子已接受异步任务（202）。runId: ' +
      (runId || '（无）') +
      '\n\n该接口不会在响应里返回模型正文。要在网页里直接看到回复，请使用 MOLTBOT_ROOT + Gateway + CLI 模式；或到 Moltbot 主会话 / 日志中查看结果。'
    );
  }

  if (!r.ok) {
    const reply = extractReplyFromClawbotResponse(raw, r.headers.get('content-type'));
    throw new Error('clawbot HTTP ' + r.status + ': ' + (reply || raw).slice(0, 500));
  }

  const reply = extractReplyFromClawbotResponse(raw, r.headers.get('content-type'));
  if (!reply) throw new Error('clawbot 返回空内容');
  return reply;
}

async function handleDive(bodyStr) {
  const requestId = randomUUID();
  let payload = {};
  try {
    payload = JSON.parse(bodyStr || '{}');
  } catch {
    return { code: 400, body: { error: 'Invalid JSON', request_id: requestId } };
  }

  const from = '2025-03-01';
  const to = '2025-03-27';
  const summary = mockCostSummary(from, to);
  const byProduct = mockCostByProduct(from, to);
  const events = mockAnomalyEvents(from, to);
  const toolBundle = { get_cost_summary: summary, get_cost_by_product: byProduct, get_anomaly_events: events };

  const messageText = buildDiveMessageText(payload, toolBundle);

  let reply;
  let via = 'offline';

  if (MOLTBOT_ROOT) {
    try {
      reply = await runMoltbotCli(messageText);
      via = 'moltbot-cli';
    } catch (e) {
      return { code: 502, body: { error: String(e.message || e), request_id: requestId } };
    }
  } else if (CLAWBOT_URL) {
    try {
      reply = await forwardToClawbotHttp(messageText, CLAWBOT_SESSION_KEY, payload, toolBundle, requestId);
      via = 'moltbot-http';
    } catch (e) {
      return { code: 502, body: { error: String(e.message || e), request_id: requestId } };
    }
  } else {
    reply = buildOfflineReply(payload, { summary, byProduct, events });
  }

  return {
    code: 200,
    body: {
      reply,
      request_id: requestId,
      via,
      moltbot_root: MOLTBOT_ROOT || undefined,
      clawbot_url_configured: !!CLAWBOT_URL,
      body_style: CLAWBOT_BODY_STYLE,
      sources: [
        { tool: 'get_cost_summary', mock: true },
        { tool: 'get_cost_by_product', mock: true },
        { tool: 'get_anomaly_events', mock: true }
      ]
    }
  };
}

const server = http.createServer(async (req, res) => {
  const u = req.url || '/';

  if (req.method === 'OPTIONS' && (u === '/dive' || u.startsWith('/mock/'))) {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && (u === '/' || u === '/index.html')) {
    res.writeHead(302, { Location: '/prototype/prototype_antx_mvp.html?mvp=1' });
    res.end();
    return;
  }

  if (req.method === 'GET' && u.startsWith('/mock/internal/v1/cost/summary')) {
    const q = parseQuery(u);
    sendJson(res, 200, mockCostSummary(q.from || '2025-03-01', q.to || '2025-03-27'));
    return;
  }
  if (req.method === 'GET' && u.startsWith('/mock/internal/v1/cost/by-product')) {
    const q = parseQuery(u);
    sendJson(res, 200, mockCostByProduct(q.from || '2025-03-01', q.to || '2025-03-27'));
    return;
  }
  if (req.method === 'GET' && u.startsWith('/mock/internal/v1/events/cost-related')) {
    const q = parseQuery(u);
    sendJson(res, 200, mockAnomalyEvents(q.from || '2025-03-01', q.to || '2025-03-27'));
    return;
  }

  if (req.method === 'POST' && u === '/dive') {
    const buf = await readBody(req);
    const { code, body } = await handleDive(buf);
    sendJson(res, code, body);
    return;
  }

  if (req.method === 'GET') {
    const fp = safeFileForUrl(u);
    if (fp) {
      serveStatic(req, res, fp);
      return;
    }
  }

  res.writeHead(404);
  res.end('Not found');
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

let listenPort = PORT_START;

function bindMvpServer() {
  server.removeAllListeners('error');
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && !PORT_EXPLICIT && listenPort < PORT_MAX_TRY) {
      listenPort += 1;
      console.log('==> 端口 ' + (listenPort - 1) + ' 已被占用，尝试 ' + listenPort + ' …');
      bindMvpServer();
      return;
    }
    console.error(err);
    process.exit(1);
  });
  server.listen(listenPort, '127.0.0.1', () => {
    server.removeAllListeners('error');
    const addr = server.address();
    const boundPort = addr && typeof addr === 'object' ? addr.port : listenPort;
    console.log('');
    console.log('  AI 数据分析助手 · 本地 MVP（BFF → Moltbot）');
    console.log('  ─────────────────────────────');
    console.log('  原型(AntX): http://127.0.0.1:' + boundPort + '/prototype/prototype_antx_mvp.html?mvp=1');
    console.log('  原型(旧):   http://127.0.0.1:' + boundPort + '/prototype/prototype_v1.0.html?mvp=1');
    console.log('  PRD:    http://127.0.0.1:' + boundPort + '/prd/prd_v1.0.html');
    console.log('  /dive:  http://127.0.0.1:' + boundPort + '/dive');
    if (MOLTBOT_ROOT) {
      console.log('  Moltbot: CLI 模式，MOLTBOT_ROOT=' + MOLTBOT_ROOT + '，agent=' + MOLTBOT_AGENT_ID);
      console.log('           请确保已单独启动 Gateway（如 pnpm gateway:dev）');
    } else if (CLAWBOT_URL) {
      console.log('  Moltbot: HTTP ' + CLAWBOT_URL + ' （' + CLAWBOT_BODY_STYLE + '，多为 202 异步）');
    } else {
      console.log('  Moltbot: 未配置 → 仅离线摘要（设 MOLTBOT_ROOT 或 CLAWBOT_URL）');
    }
    console.log('');
  });
}

bindMvpServer();
