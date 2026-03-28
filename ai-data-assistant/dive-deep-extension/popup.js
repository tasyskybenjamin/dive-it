document.addEventListener('DOMContentLoaded', function () {
  var out = document.getElementById('out');
  var replyEl = document.getElementById('reply');
  var errEl = document.getElementById('err');
  var copyBtn = document.getElementById('copy');
  var copyReplyBtn = document.getElementById('copy-reply');
  var lastJson = '';
  var lastReply = '';

  document.getElementById('open-opts').addEventListener('click', function (e) {
    e.preventDefault();
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
  });

  function refresh() {
    chrome.storage.local.get(
      ['lastDiveJson', 'lastDiveAt', 'lastDiveReply', 'lastDiveError', 'bffUrl'],
      function (r) {
        if (r.lastDiveJson) {
          lastJson = r.lastDiveJson;
          out.textContent = r.lastDiveJson;
          out.classList.remove('empty');
          copyBtn.disabled = false;
        }
        if (r.lastDiveError) {
          errEl.hidden = false;
          errEl.textContent = '请求失败: ' + r.lastDiveError;
        } else {
          errEl.hidden = true;
        }
        if (r.lastDiveReply) {
          lastReply = r.lastDiveReply;
          replyEl.textContent = r.lastDiveReply;
          replyEl.classList.remove('empty');
          copyReplyBtn.disabled = false;
        } else if (r.lastDiveError) {
          replyEl.textContent = '（无回复）';
          replyEl.classList.add('empty');
          copyReplyBtn.disabled = true;
        } else if (!r.bffUrl) {
          replyEl.textContent = '未配置 BFF。';
          replyEl.classList.add('empty');
          copyReplyBtn.disabled = true;
        }
      }
    );
  }

  refresh();
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local') return;
    if (changes.lastDiveReply || changes.lastDiveError || changes.lastDiveJson) refresh();
  });

  copyBtn.addEventListener('click', function () {
    if (!lastJson) return;
    navigator.clipboard.writeText(lastJson);
    copyBtn.textContent = '已复制';
    setTimeout(function () {
      copyBtn.textContent = '复制 JSON';
    }, 1500);
  });

  copyReplyBtn.addEventListener('click', function () {
    if (!lastReply) return;
    navigator.clipboard.writeText(lastReply);
    copyReplyBtn.textContent = '已复制';
    setTimeout(function () {
      copyReplyBtn.textContent = '复制模型回复';
    }, 1500);
  });
});
