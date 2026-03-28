/* global DiveDeep */
(function () {
  'use strict';

  if (window !== window.top) return;

  function pageHasEmbeddedDiveUI() {
    var root = document.documentElement;
    if (root && root.getAttribute('data-dive-deep-embedded') === '1') return true;
    if (document.getElementById('dive-bar')) return true;
    return false;
  }

  // 页面已内嵌划词（prototype / 平台）：不注入第二层
  if (pageHasEmbeddedDiveUI()) return;

  // 同一标签页只保留一份扩展逻辑（两个 unpacked 副本会先后执行；host 是懒创建的，不能单靠 host 判断）
  var CLAIM = 'data-dive-deep-ext-active';
  if (document.documentElement.getAttribute(CLAIM) === '1') return;
  document.documentElement.setAttribute(CLAIM, '1');

  var HOST_ID = 'dive-deep-ext-host';
  var MAX_SEL = 2000;

  function fromOurUI(e) {
    return e.composedPath().some(function (n) {
      return n && n.id === HOST_ID;
    });
  }

  function getTrimmedSelection() {
    var s = window.getSelection();
    return s ? s.toString().trim() : '';
  }

  var lastCapture = null;
  var shadow;
  var elBar;
  var elPreview;
  var elInput;
  var visible = false;

  function ensureHost() {
    if (document.getElementById(HOST_ID)) return;
    var host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('data-dive-deep', '1');
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>' +
      ':host { all: initial; }' +
      '#wrap { position: fixed; z-index: 2147483646; bottom: 28px; left: 50%; transform: translateX(-50%);' +
      ' width: min(92vw, 400px); padding: 12px 14px; background: #1f2937; color: #fff; border-radius: 14px;' +
      ' box-shadow: 0 12px 40px rgba(0,0,0,.28); font: 13px/1.4 system-ui, sans-serif;' +
      ' border: 1px solid rgba(255,255,255,.12); box-sizing: border-box; }' +
      '#head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }' +
      '#preview { flex: 1; min-width: 0; font-size: 12px; color: rgba(255,255,255,.88);' +
      ' white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '#x { flex-shrink: 0; width: 36px; height: 36px; border-radius: 10px; border: none; cursor: pointer;' +
      ' background: rgba(255,255,255,.1); color: #fff; font-size: 16px; }' +
      '#q { width: 100%; margin-bottom: 10px; padding: 10px 12px; border-radius: 10px;' +
      ' border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.08); color: #fff;' +
      ' font-size: 13px; outline: none; box-sizing: border-box; font-family: inherit; }' +
      '#q::placeholder { color: rgba(255,255,255,.4); }' +
      '#actions { display: flex; gap: 8px; align-items: stretch; }' +
      '#copy-plain { flex-shrink: 0; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,.28);' +
      ' cursor: pointer; font-size: 12px; font-weight: 600; background: rgba(255,255,255,.06); color: rgba(255,255,255,.92); }' +
      '#copy-plain:hover { background: rgba(255,255,255,.12); }' +
      '#go { flex: 1; min-width: 0; padding: 10px 14px; border-radius: 10px; border: none; cursor: pointer;' +
      ' font-size: 13px; font-weight: 700; background: linear-gradient(135deg, #4f6ef7, #7c3aed); color: #fff; }' +
      '</style>' +
      '<div id="wrap" hidden>' +
      '  <div id="head"><span id="preview"></span><button id="x" type="button">✕</button></div>' +
      '  <input id="q" type="text" placeholder="要分析时再输入问题；仅复制可点左侧按钮" autocomplete="off" />' +
      '  <div id="actions">' +
      '    <button id="copy-plain" type="button" title="只复制划选文字，不发起分析">复制原文</button>' +
      '    <button id="go" type="button">Dive it</button></div></div>';

    elBar = shadow.getElementById('wrap');
    elPreview = shadow.getElementById('preview');
    elInput = shadow.getElementById('q');
    shadow.getElementById('x').addEventListener('click', hideBar);
    elInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        submitDive();
      }
    });
    shadow.getElementById('go').addEventListener('click', submitDive);
    shadow.getElementById('copy-plain').addEventListener('click', copyPlainOnly);
  }

  function hideBar() {
    if (elBar) elBar.hidden = true;
    visible = false;
  }

  function showBar(text) {
    ensureHost();
    elPreview.textContent = '已选：' + (text.length > 42 ? text.slice(0, 42) + '…' : text);
    elInput.value = '';
    elBar.hidden = false;
    visible = true;
    requestAnimationFrame(function () {
      elInput.focus();
    });
  }

  function focusInsideBar() {
    if (!visible) return false;
    var ae = document.activeElement;
    if (!ae) return false;
    if (ae.id === HOST_ID) return true;
    if (!ae.getRootNode) return false;
    var r = ae.getRootNode();
    return r instanceof ShadowRoot && r.host && r.host.id === HOST_ID;
  }

  function copyPlainOnly() {
    if (!lastCapture || !lastCapture.selection) return;
    var text = lastCapture.selection;
    hideBar();
    try {
      window.getSelection().removeAllRanges();
    } catch (e) {}
    navigator.clipboard.writeText(text).catch(function () {});
  }

  function submitDive() {
    if (!lastCapture || !lastCapture.selection) return;
    var question = (elInput.value.trim() || DiveDeep.DEFAULT_QUESTION);
    var payload = DiveDeep.buildDivePayload({
      selection: lastCapture.selection,
      question: question,
      page: DiveDeep.pickPageContext(document, window.location),
      rowContext: lastCapture.rowContext,
      client: { tabIdHint: 'content-script' }
    });
    hideBar();
    try {
      window.getSelection().removeAllRanges();
    } catch (e) {}

    var json = JSON.stringify(payload, null, 2);
    navigator.clipboard.writeText(json).catch(function () {});
    chrome.runtime.sendMessage({
      type: 'DIVE_DEEP_PAYLOAD',
      payload: payload,
      json: json
    });
    window.dispatchEvent(new CustomEvent('dive-deep:submit', { detail: { payload: payload } }));
  }

  document.addEventListener(
    'mouseup',
    function (e) {
      if (fromOurUI(e)) return;
      if (pageHasEmbeddedDiveUI()) {
        if (!focusInsideBar()) hideBar();
        return;
      }
      var sel = window.getSelection();
      var txt = getTrimmedSelection();
      if (!txt || txt.length > MAX_SEL) {
        if (!focusInsideBar()) hideBar();
        return;
      }
      var anchor = sel.anchorNode;
      var el = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
      if (!el || !el.closest) {
        if (!focusInsideBar()) hideBar();
        return;
      }
      lastCapture = {
        selection: txt,
        rowContext: DiveDeep.extractRowFromSelection(sel)
      };
      showBar(txt);
    },
    true
  );

  document.addEventListener('selectionchange', function () {
    if (getTrimmedSelection()) return;
    if (visible) return;
    if (focusInsideBar()) return;
    hideBar();
  });
})();
