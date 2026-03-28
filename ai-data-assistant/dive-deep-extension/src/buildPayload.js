(function (g) {
  'use strict';

  function pickPageContext(doc, loc) {
    return {
      pageTitle: doc.title,
      url: loc.href,
      pathname: loc.pathname,
      hostname: loc.hostname,
      hash: loc.hash || '',
      search: loc.search || '',
      language: doc.documentElement.lang || navigator.language || '',
      referrer: doc.referrer || ''
    };
  }

  function extractRowFromSelection(sel) {
    if (!sel || !sel.anchorNode) return null;
    var n = sel.anchorNode;
    var el = n.nodeType === 1 ? n : n.parentElement;
    if (!el || !el.closest) return null;
    var tr = el.closest('tr');
    if (!tr || !tr.closest('table')) return null;
    var table = tr.closest('table');
    var headers = Array.from(table.querySelectorAll('thead th')).map(function (th) {
      return th.textContent.trim();
    });
    var cells = Array.from(tr.querySelectorAll('td')).map(function (td) {
      return td.innerText.replace(/\s+/g, ' ').trim();
    });
    if (headers.length && headers.length === cells.length) {
      return headers.map(function (h, i) {
        return { label: h, value: cells[i] };
      });
    }
    return { cells: cells };
  }

  var DEFAULT_QUESTION = '请分析划选内容背后的数据原因';

  function buildDivePayload(p) {
    var page = p.page || pickPageContext(document, window.location);
    var q = (p.question && String(p.question).trim()) || DEFAULT_QUESTION;
    return {
      schema: 'dive-deep/v1',
      selection: String(p.selection || '').trim(),
      question: q,
      page: page,
      rowContext: p.rowContext != null ? p.rowContext : null,
      client: Object.assign(
        { capturedAt: new Date().toISOString(), source: 'chrome-extension:dive-deep' },
        p.client || {}
      )
    };
  }

  g.DiveDeep = {
    pickPageContext: pickPageContext,
    extractRowFromSelection: extractRowFromSelection,
    buildDivePayload: buildDivePayload,
    DEFAULT_QUESTION: DEFAULT_QUESTION
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
