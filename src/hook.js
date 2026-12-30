// Runs in the page's own context. It watches the judge site's submit/result
// calls and reads the code editor. It has no extension privileges and makes no requests.
(() => {
  const emit = (type, data) =>
    document.dispatchEvent(new CustomEvent('commitcode:page', { detail: JSON.stringify({ type, ...data }) }));

  const host = location.hostname;
  const isSubmit = (url, method) => method === 'POST' && (
    (host === 'leetcode.com' && /\/submit\/?$/.test(url.pathname)) ||
    (/geeksforgeeks/.test(host) && /\/submit\/compile\/?$/.test(url.pathname)) ||
    (host === 'www.codechef.com' && /\/api\/ide\/submit\/?$/.test(url.pathname)));
  const isResult = (url, method) =>
    (host === 'leetcode.com' && /\/submissions\/detail\/\d+\/(v2\/)?check\/?$/.test(url.pathname)) ||
    (/geeksforgeeks/.test(host) && /\/submit\/result\/?$/.test(url.pathname)) ||
    (host === 'www.codechef.com' && method === 'GET' && /\/api\/ide\/submit\/?$/.test(url.pathname));

  const toUrl = (u) => { try { return new URL(u, location.href); } catch { return null; } };

  function bodyFields(body) {
    if (!body) return {};
    if (typeof body === 'string') {
      try { return JSON.parse(body); } catch { return Object.fromEntries(new URLSearchParams(body)); }
    }
    if (body instanceof FormData || body instanceof URLSearchParams) {
      return Object.fromEntries([...body].filter(([, v]) => typeof v === 'string'));
    }
    return {};
  }
  function onRequest(url, method, body) {
    if (isSubmit(url, method)) emit('submit', { path: url.pathname, fields: bodyFields(body), editor: readEditor() });
  }
  function onResponse(url, method, text) {
    try { emit(isSubmit(url, method) ? 'submitted' : 'result', { path: url.pathname, query: url.search, json: JSON.parse(text) }); } catch { /* not JSON */ }
  }

  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const result = realFetch.apply(this, arguments);
    try {
      const isReq = input instanceof Request;
      const url = toUrl(isReq ? input.url : input);
      const method = String(init?.method || (isReq ? input.method : 'GET')).toUpperCase();
      if (url && (isSubmit(url, method) || isResult(url, method))) {
        if (isReq && !init?.body && !input.bodyUsed) input.clone().text().then((t) => onRequest(url, method, t), () => {});
        else onRequest(url, method, init?.body);
        result.then((r) => r.clone().text()).then((t) => onResponse(url, method, t), () => {});
      }
    } catch { /* never break the page */ }
    return result;
  };

  const { open, send } = XMLHttpRequest.prototype;
  const info = new WeakMap();
  XMLHttpRequest.prototype.open = function (method, url) {
    info.set(this, { method: String(method).toUpperCase(), url: toUrl(url) });
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    try {
      const { method, url } = info.get(this) || {};
      if (url && (isSubmit(url, method) || isResult(url, method))) {
        onRequest(url, method, body);
        this.addEventListener('load', () => {
          try {
            const t = this.responseType === 'json' ? JSON.stringify(this.response) : this.responseText;
            onResponse(url, method, t);
          } catch { /* ignore */ }
        });
      }
    } catch { /* never break the page */ }
    return send.apply(this, arguments);
  };

  function readEditor() {
    try {
      let best = '';
      for (const el of document.querySelectorAll('.ace_editor')) {
        const v = el.env?.editor?.getValue?.() || '';
        if (v.length > best.length) best = v;
      }
      if (!best) for (const m of window.monaco?.editor?.getModels?.() || []) {
        const v = m.getValue(); if (v.length > best.length) best = v;
      }
      if (!best) best = document.querySelector('.CodeMirror')?.CodeMirror?.getValue?.() || '';
      if (!best) best = document.querySelector('#sourceCodeTextarea')?.value || '';
      return best;
    } catch { return ''; }
  }
  document.addEventListener('commitcode:read-editor', () => emit('editor', { code: readEditor() }));

  // Codeforces submits with a plain form that leaves the page, so read it before it goes.
  if (host === 'codeforces.com') document.addEventListener('submit', (e) => {
    const f = e.target;
    if (!f?.matches?.('form.submit-form, form.submitForm') && !f?.querySelector?.('[name=programTypeId]')) return;
    const file = f.querySelector('input[name=sourceFile]')?.files?.[0];
    const sel = f.querySelector('[name=programTypeId]');
    const base = {
      lang: sel?.selectedOptions?.[0]?.textContent.trim() || '',
      index: f.querySelector('[name=submittedProblemIndex]')?.value || '',
      problemCode: f.querySelector('[name=submittedProblemCode]')?.value || '',
    };
    if (file) file.text().then((code) => emit('cf-submit', { ...base, code }), () => {});
    else emit('cf-submit', { ...base, code: readEditor() });
  }, true);
})();
