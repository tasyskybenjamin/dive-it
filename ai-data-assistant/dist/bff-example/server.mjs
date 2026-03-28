/**
 * export OPENAI_API_KEY=sk-...
 * node server.mjs
 * 扩展填: http://127.0.0.1:8787/dive （手打，勿从 Word 粘贴）
 */
import http from 'http';

const KEY = process.env.OPENAI_API_KEY;
const PORT = Number(process.env.PORT || 8787);
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

async function callOpenAI(userContent) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content:
            '你是数据分析助手。用户发来含网页划词与 URL 的 JSON。用中文简洁回答；若无明细数据请说明为推测。'
        },
        { role: 'user', content: userContent }
      ],
      temperature: 0.35
    })
  });
  const raw = await r.text();
  if (!r.ok) throw new Error('OpenAI ' + r.status + ': ' + raw.slice(0, 400));
  const data = JSON.parse(raw);
  return data.choices[0].message.content;
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS' && req.url === '/dive') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }
  if (req.method !== 'POST' || req.url !== '/dive') {
    res.writeHead(404);
    res.end();
    return;
  }
  if (!KEY) {
    sendJson(res, 500, { error: 'OPENAI_API_KEY not set' });
    return;
  }
  let buf = '';
  for await (const chunk of req) buf += chunk;
  try {
    const payload = JSON.parse(buf || '{}');
    const userContent = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    const reply = await callOpenAI(userContent);
    sendJson(res, 200, { reply, model: MODEL });
  } catch (e) {
    sendJson(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('http://127.0.0.1:' + PORT + '/dive');
});
