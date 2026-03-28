function normalizeBffUrl(raw) {
  if (raw == null) return '';
  var s = String(raw).trim();
  try {
    s = s.normalize('NFKC');
  } catch (e) {}
  s = s.replace(/[\u200B-\u200D\uFEFF]/g, '');
  var out = '';
  for (var i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) <= 127) out += s.charAt(i);
  }
  return out.trim();
}

document.addEventListener('DOMContentLoaded', function () {
  var input = document.getElementById('bffUrl');
  var status = document.getElementById('status');

  chrome.storage.local.get(['bffUrl'], function (r) {
    if (r.bffUrl) input.value = r.bffUrl;
  });

  document.getElementById('save').addEventListener('click', function () {
    var v = normalizeBffUrl(input.value);
    input.value = v;
    chrome.storage.local.set({ bffUrl: v }, function () {
      status.textContent = v
        ? '已保存（仅 ASCII）。请到扩展页重新加载扩展后再试。'
        : '已清空：不调 BFF。';
      setTimeout(function () {
        status.textContent = '';
      }, 4000);
    });
  });
});
