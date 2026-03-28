/**
 * fetch(url) 要求 URL 为 ByteString：任何 U+2018 等弯引号都会触发
 * "Cannot convert argument to a ByteString... 8216"。
 * 策略：BFF 地址只保留 ASCII（≤127）；正文用 TextEncoder 发 Uint8Array。
 */
function normalizeBffUrl(raw) {
  if (raw == null) return '';
  var s = String(raw).trim();
  try {
    s = s.normalize('NFKC');
  } catch (e) {}
  s = s.replace(/[\u200B-\u200D\uFEFF]/g, '');
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i);
    if (code <= 127) out += s.charAt(i);
  }
  return out.trim();
}

/** 仅用 URL 部件手工拼接；并校验每段均为 ASCII，避免 u.href 极少数环境仍触发 ByteString */
function hrefAsciiOnly(u) {
  var href =
    u.protocol +
    '//' +
    u.hostname +
    (u.port ? ':' + u.port : '') +
    (u.pathname || '/') +
    (u.search || '') +
    (u.hash || '');
  for (var p = 0; p < href.length; p++) {
    if (href.charCodeAt(p) > 127) {
      throw new Error('URL 含非 ASCII，第 ' + p + ' 位');
    }
  }
  return href;
}

function finishError(err, sendResponse) {
  chrome.storage.local.set(
    {
      lastDiveReply: '',
      lastDiveError: String(err && err.message ? err.message : err),
      lastAnalysisAt: Date.now()
    },
    function () {
      sendResponse({ ok: true, analyzed: true });
    }
  );
}

chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
  if (!msg || msg.type !== 'DIVE_DEEP_PAYLOAD') return false;

  var jsonStr = typeof msg.json === 'string' ? msg.json : JSON.stringify(msg.json);

  chrome.storage.local.set(
    {
      lastDiveJson: jsonStr,
      lastDiveAt: Date.now(),
      lastDiveReply: '',
      lastDiveError: ''
    },
    function () {
      chrome.storage.local.get(['bffUrl'], function (cfg) {
        var url = normalizeBffUrl(cfg.bffUrl);
        if (!url) {
          sendResponse({ ok: true, analyzed: false });
          return;
        }

        var u;
        try {
          u = new URL(url);
          if (u.protocol !== 'http:' && u.protocol !== 'https:') {
            throw new Error('仅支持 http/https');
          }
        } catch (e) {
          finishError(
            'BFF 无效：请只手打英文 URL，例如 http://127.0.0.1:8787/dive。' + (e.message || e),
            sendResponse
          );
          return;
        }

        var safeHref;
        try {
          safeHref = hrefAsciiOnly(u);
        } catch (e1) {
          finishError(e1, sendResponse);
          return;
        }

        var bodyBytes = new TextEncoder().encode(jsonStr);
        var resPromise;
        try {
          resPromise = fetch(safeHref, {
            method: 'POST',
            headers: new Headers({ 'Content-Type': 'application/json' }),
            body: bodyBytes
          });
        } catch (syncErr) {
          finishError(
            'ByteString/URL 错误（多为 BFF 含弯引号）。请到选项清空后仅手打 http://127.0.0.1:8787/dive 并保存；仍不行则在 chrome://extensions 移除扩展后重新「加载已解压」再试。详情: ' +
              (syncErr.message || syncErr),
            sendResponse
          );
          return;
        }

        resPromise
          .then(function (res) {
            return res.text().then(function (text) {
              var j = null;
              try {
                j = text ? JSON.parse(text) : {};
              } catch (e2) {
                j = { error: 'Invalid JSON: ' + text.slice(0, 200) };
              }
              return { res: res, j: j };
            });
          })
          .then(function (x) {
            if (!x.res.ok) {
              throw new Error(x.j.error || x.res.status + ' ' + x.res.statusText);
            }
            var reply = x.j.reply;
            if (reply == null) reply = JSON.stringify(x.j, null, 2);
            if (typeof reply !== 'string') reply = JSON.stringify(reply, null, 2);
            return chrome.storage.local.set({
              lastDiveReply: reply,
              lastDiveError: '',
              lastAnalysisAt: Date.now()
            });
          })
          .catch(function (e) {
            return chrome.storage.local.set({
              lastDiveReply: '',
              lastDiveError: String(e.message || e),
              lastAnalysisAt: Date.now()
            });
          })
          .then(function () {
            sendResponse({ ok: true, analyzed: true });
          });
      });
    }
  );
  return true;
});
