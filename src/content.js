// Bridges the judge page and the extension. It never sees your GitHub token.
(() => {
  const host = location.hostname;
  const site = host === 'leetcode.com' ? 'LeetCode' : /geeksforgeeks/.test(host) ? 'GeeksForGeeks'
    : host === 'www.codechef.com' ? 'CodeChef' : 'Codeforces';
  const text = (el) => el?.textContent.replace(/\s+/g, ' ').trim() || '';
  const $ = (s, r = document) => r.querySelector(s);
  const alive = () => !!chrome.runtime?.id;
  const send = (m) => (alive() ? chrome.runtime.sendMessage(m) : Promise.reject(new Error('CommitCode was updated. Reload this page.')));
  const listeners = {};
  document.addEventListener('commitcode:page', (e) => {
    try { const m = JSON.parse(e.detail); Promise.resolve(listeners[m.type]?.(m)).catch(fail); } catch { /* ignore */ }
  });
  const readEditor = () => new Promise((done) => {
    listeners.editor = (m) => done(m.code || '');
    document.dispatchEvent(new CustomEvent('commitcode:read-editor'));
    setTimeout(() => done(''), 500);
  });
  const fail = (e) => toast({ error: e?.message || String(e) });

  async function commit(sub) {
    if (!sub.code?.trim()) throw new Error('CommitCode could not read your code on this page.');
    const res = await send({ type: 'solution', sub });
    if (res?.error) throw new Error(res.error);
    if (!res?.ignored) toast(res);
    return res;
  }
  const auto = async (sub) => { if ((await send({ type: 'auto?' }))?.auto) return commit(sub); };

  // ---- LeetCode ----
  const lc = {
    slug: () => location.pathname.match(/\/problems\/([^/]+)/)?.[1],
    async gql(query, variables) {
      const csrf = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || '';
      const r = await fetch('/graphql/', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-csrftoken': csrf }, body: JSON.stringify({ query, variables }) });
      const j = await r.json();
      if (!j.data) throw new Error('LeetCode did not return the problem details.');
      return j.data;
    },
    async meta(slug) {
      const { question: q } = await lc.gql('query q($s:String!){question(titleSlug:$s){questionFrontendId title difficulty topicTags{name}}}', { s: slug });
      return { platform: 'LeetCode', slug, id: q.questionFrontendId, title: q.title, difficulty: q.difficulty, tags: q.topicTags.map((t) => t.name), url: `https://leetcode.com/problems/${slug}/` };
    },
    async details(id) {
      const { submissionDetails: d } = await lc.gql('query d($i:Int!){submissionDetails(submissionId:$i){code runtimeDisplay memoryDisplay runtimePercentile memoryPercentile lang{name}question{titleSlug}}}', { i: Number(id) });
      if (!d) throw new Error('LeetCode did not return that submission.');
      return { slug: d.question.titleSlug, code: d.code, lang: d.lang.name, runtime: d.runtimeDisplay, memory: d.memoryDisplay, runtimePct: d.runtimePercentile, memoryPct: d.memoryPercentile };
    },
    async capture() {
      const slug = lc.slug();
      if (!slug) throw new Error('Open a LeetCode problem first.');
      const open = location.pathname.match(/\/submissions\/(?:detail\/)?(\d+)/)?.[1];
      let id = open;
      if (!id) {
        const { questionSubmissionList: l } = await lc.gql('query l($s:String!){questionSubmissionList(offset:0,limit:1,questionSlug:$s,status:10){submissions{id}}}', { s: slug });
        id = l?.submissions?.[0]?.id;
      }
      if (!id) throw new Error('No accepted submission found for this problem. Are you signed in to LeetCode?');
      return { ...(await lc.details(id)), ...(await lc.meta(slug)), submissionId: String(id) };
    },
    start() {
      const bySlug = {}; const byId = {}; const done = new Set(); let last;
      listeners.submit = (m) => {
        const slug = m.path.match(/\/problems\/([^/]+)/)?.[1];
        if (slug) { last = slug; bySlug[slug] = { slug, code: m.fields.typed_code, lang: m.fields.lang, contest: /\/contest\//.test(m.path) || /^\/contest\//.test(location.pathname) }; }
      };
      listeners.submitted = (m) => {
        const slug = m.path.match(/\/problems\/([^/]+)/)?.[1] || last;
        if (m.json.submission_id) byId[m.json.submission_id] = bySlug[slug];
      };
      listeners.result = async (m) => {
        const id = m.path.match(/detail\/(\d+)/)[1]; const r = m.json;
        if (r.state !== 'SUCCESS' || r.status_msg !== 'Accepted' || done.has(id)) return;
        done.add(id);
        // Only submissions made in this tab; reopening an old one must not commit it again.
        const s = byId[id]; if (!s) return;
        const base = s.code ? s : { ...(await lc.details(id)), contest: s.contest };
        await auto({ ...base, ...(await lc.meta(s.slug)), submissionId: id, runtime: r.status_runtime, memory: r.status_memory, runtimePct: r.runtime_percentile, memoryPct: r.memory_percentile });
      };
    },
  };

  // Shared by GeeksForGeeks and CodeChef: the submit is either seen on the network or as a button click.
  function watchVerdict(adapter) {
    let pending = null;
    const begin = async (code, lang) => {
      const seen = adapter.accepted();
      pending = { at: Date.now(), code, lang, meta: adapter.meta(), stale: seen, key: location.pathname };
      if (!code) { const p = pending; p.code = await readEditor(); }
    };
    const finish = async (extra = {}) => {
      const p = pending; pending = null;
      if (!p) return;
      await auto({ ...(await p.meta), ...extra, code: p.code, lang: p.lang || adapter.lang() });
    };
    listeners.submit = (m) => begin(adapter.code(m.fields) || m.editor, adapter.fieldLang(m.fields));
    listeners.result = (m) => {
      if (!pending) return;
      const v = adapter.verdict(m.json);
      if (v === true) return finish(adapter.stats(m.json));
      if (v === false) pending = null;
    };
    document.addEventListener('click', (e) => {
      const b = e.target.closest?.('button');
      if (b && /^submit$/i.test(text(b))) begin('', adapter.lang());
    }, true);
    setInterval(() => {
      if (!pending) return;
      if (Date.now() - pending.at > 180000 || pending.key !== location.pathname) { pending = null; return; }
      const ok = adapter.accepted();
      if (!ok) pending.stale = false;
      else if (!pending.stale && Date.now() - pending.at > 1200) finish().catch(fail);
    }, 300);
  }
  const visibleText = (re) => {
    if (!document.body) return false;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (re.test(w.currentNode.data) && w.currentNode.parentElement?.closest('script,style,.ace_editor') == null && w.currentNode.parentElement?.offsetParent) return true;
    return false;
  };

  const gfg = {
    async meta() {
      const slug = location.pathname.match(/\/problems\/([^/]+)/)?.[1];
      if (!slug) throw new Error('Open a GeeksForGeeks problem first.');
      const title = text($('[class*="problems_header_content"] h3')) || text($('h3')) || document.title.split('|')[0].trim();
      const label = [...document.querySelectorAll('span,div')].find((e) => /^Difficulty:\s*(School|Basic|Easy|Medium|Hard)$/i.test(text(e)));
      const tags = [...document.querySelectorAll('a[href*="category"]')].filter((a) => /\/explore/.test(a.getAttribute('href'))).map(text).filter(Boolean);
      return { platform: 'GeeksForGeeks', slug, title, difficulty: label ? text(label).split(':')[1].trim() : 'Unrated', tags: [...new Set(tags)].slice(0, 8), url: location.origin + location.pathname };
    },
    code: (f) => f.userCode || f.code || f.source,
    fieldLang: (f) => f.language || gfg.lang(),
    lang: () => text($('[role=listbox] [role=alert]')) || text($('.divider.text')),
    accepted: () => visibleText(/^\s*problem solved successfully/i),
    verdict: (j) => { const v = j.view_mode || j.message?.view_mode; return v === 'correct' ? true : v ? false : undefined; },
    stats: () => ({}),
  };
  const cc = {
    async meta() {
      const p = location.pathname.match(/^\/(?:([A-Z0-9_]+)\/)?problems(?:-old)?\/([A-Z0-9_]+)/i) || location.pathname.match(/()\/problems\/([A-Z0-9_]+)/i);
      const code = p?.[2] || location.pathname.match(/\/submit\/([A-Z0-9_]+)/i)?.[1];
      if (!code) throw new Error('Open a CodeChef problem first.');
      const contest = p?.[1] || 'PRACTICE';
      let j = {};
      try { j = await (await fetch(`/api/contests/${contest}/problems/${code}`, { credentials: 'same-origin' })).json(); } catch { /* use fallbacks */ }
      const rating = Number(j.difficulty_rating) || null;
      const live = contest !== 'PRACTICE' && (!j.time || Number(j.time.end_date) > Number(j.time.current));
      return { platform: 'CodeChef', slug: code, id: code, title: j.problem_name || document.title.replace(/Practice Coding Problem.*/, '').trim() || code, rating, difficulty: null, tags: j.user_tags || [], contest: live, url: `https://www.codechef.com/problems/${code}` };
    },
    code: (f) => f.sourceCode,
    fieldLang: () => cc.lang(),
    lang: () => text($('#language-select')) || text($('[aria-labelledby*="language"]')) || text($('[role=combobox]')),
    accepted: () => visibleText(/^\s*correct answer\s*!?\s*$/i),
    verdict: (j) => { const v = String(j.result_code || '').toLowerCase(); return v === 'accepted' ? true : !v || v === 'wait' ? undefined : false; },
    stats: (j) => ({ runtime: j.time ? `${j.time} s` : undefined }),
  };

  // ---- Codeforces ----
  const cf = {
    ref(path) {
      const m = path.match(/\/(contest|gym)\/(\d+)\/problem\/([A-Z]\w*)/i) || path.match(/\/problemset\/(problem)\/(\d+)\/([A-Z]\w*)/i);
      return m && { gym: m[1] === 'gym', contest: m[2], index: m[3].toUpperCase() };
    },
    async meta(ref) {
      const url = ref.gym ? `https://codeforces.com/gym/${ref.contest}/problem/${ref.index}` : `https://codeforces.com/contest/${ref.contest}/problem/${ref.index}`;
      let doc = null;
      try {
        const here = cf.ref(location.pathname);
        doc = here?.contest === ref.contest && here.index === ref.index ? document
          : new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin' })).text(), 'text/html');
      } catch { /* use fallbacks */ }
      const boxes = [...(doc?.querySelectorAll('.tag-box') || [])].map(text);
      const rating = Number(boxes.find((t) => /^\*\d+$/.test(t))?.slice(1)) || null;
      return { platform: 'Codeforces', slug: `${ref.contest}${ref.index}`, id: `${ref.contest}${ref.index}`, title: text(doc && $('.problem-statement .title', doc)).replace(/^\w+\.\s*/, '') || ref.title || `${ref.contest}${ref.index}`, rating, difficulty: null, tags: boxes.filter((t) => !t.startsWith('*')), url };
    },
    live: () => { const p = text($('.contest-state-phase')); return !!p && !/finished|practice|закончено|дорешивание/i.test(p); },
    rows: () => [...document.querySelectorAll('tr[data-submission-id]')].map((tr) => {
      const a = $('a[href*="/problem/"]', tr); const ref = a && cf.ref(new URL(a.href).pathname); const cells = [...tr.cells].map(text);
      return ref && { id: tr.dataset.submissionId, ref: { ...ref, title: text(a).replace(/^\w+\s*-\s*/, '') }, ok: !!$('.verdict-accepted', tr), waiting: !!$('.verdict-waiting', tr) || $('[waiting]', tr)?.getAttribute('waiting') === 'true', done: !!$('.verdict-accepted,.verdict-rejected,.verdict-failed', tr), lang: text($('td:nth-child(5)', tr)), runtime: cells.at(-2), memory: cells.at(-1) };
    }).filter(Boolean),
    async capture() {
      const src = $('#program-source-text');
      if (src) {
        const a = $('.datatable a[href*="/problem/"]') || $('a[href*="/problem/"]'); const ref = a && cf.ref(new URL(a.href).pathname);
        if (ref) return { ...(await cf.meta({ ...ref, title: text(a) })), contest: cf.live(), code: src.innerText || src.textContent, lang: text($('.datatable tr:nth-child(2) td:nth-child(4)')), submissionId: location.pathname.match(/submission\/(\d+)/)?.[1], unverified: !$('.verdict-accepted') };
      }
      throw new Error('On Codeforces, open one of your submissions (click its number), then try again.');
    },
    start() {
      listeners['cf-submit'] = (m) => {
        const here = cf.ref(location.pathname);
        const code = m.problemCode.toUpperCase().match(/^(\d+)([A-Z]\w*)$/);
        const inContest = location.pathname.match(/\/(contest|gym)\/(\d+)/);
        const ref = code ? { contest: code[1], index: code[2] } : here || (inContest && m.index ? { contest: inContest[2], index: m.index.toUpperCase() } : null);
        if (ref && m.code) return send({ type: 'cf-pending', pending: { key: ref.contest + ref.index, code: m.code, lang: m.lang, at: Date.now() } });
      };
      const watch = async () => {
        if (!/\/(my|status|submissions)/.test(location.pathname)) return;
        const { pending } = await send({ type: 'cf-pending?' });
        if (!pending) return;
        let id = null; const started = Date.now();
        const timer = setInterval(async () => {
          try {
            const row = id ? cf.rows().find((r) => r.id === id) : cf.rows().find((r) => r.ref.contest + r.ref.index === pending.key);
            if (Date.now() - started > 600000) return clearInterval(timer);
            if (!row) return;
            id = row.id;
            if (!row.done || row.waiting) return;
            clearInterval(timer);
            await send({ type: 'cf-pending', pending: null });
            if (!row.ok) return;
            await auto({ ...(await cf.meta(row.ref)), contest: cf.live(), code: pending.code, lang: pending.lang || row.lang, submissionId: row.id, runtime: row.runtime, memory: row.memory });
          } catch (e) { clearInterval(timer); fail(e); }
        }, 1000);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => watch().catch(() => {}));
      else watch().catch(() => {});
    },
  };

  const editorCapture = (a) => async () => ({ ...(await a.meta()), code: await readEditor(), lang: a.lang(), unverified: true });
  const capture = { LeetCode: lc.capture, GeeksForGeeks: editorCapture(gfg), CodeChef: editorCapture(cc), Codeforces: cf.capture }[site];
  ({ LeetCode: lc.start, GeeksForGeeks: () => watchVerdict(gfg), CodeChef: () => watchVerdict(cc), Codeforces: cf.start })[site]();

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.type !== 'capture') return;
    capture().then((sub) => commit({ ...sub, manual: true })).then(reply, (e) => reply({ error: e.message }));
    return true;
  });

  // ---- On-page card ----
  let box;
  function toast(res) {
    box?.remove();
    box = document.createElement('div');
    const root = box.attachShadow({ mode: 'closed' });
    const css = new CSSStyleSheet();
    css.replaceSync(`:host{all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647}
      .c{width:300px;box-sizing:border-box;padding:14px 16px;border-radius:6px;background:#fbf7ee;color:#1d2a26;border:1px solid #1d2a26;box-shadow:5px 5px 0 #1f6f5c;font:14px/1.45 ui-sans-serif,system-ui,sans-serif}
      .e{box-shadow:5px 5px 0 #b5432a}b{display:block;margin-right:24px;overflow-wrap:anywhere}p{margin:3px 0 10px;color:#53605b}
      textarea{width:100%;height:58px;box-sizing:border-box;padding:7px;border:1px solid #9aa59f;border-radius:4px;background:#fff;color:#1d2a26;font:inherit;resize:vertical}
      label{display:flex;gap:7px;align-items:center;margin:8px 0}button{font:inherit;cursor:pointer;border-radius:4px;border:1px solid #1d2a26;background:#1f6f5c;color:#fff;padding:5px 12px}
      .x{position:absolute;right:10px;top:10px;background:none;border:0;color:#1d2a26;padding:2px 7px;font-size:17px}:focus-visible{outline:2px solid #d08a1d;outline-offset:2px}`);
    root.adoptedStyleSheets = [css];
    const el = (t, p = {}, ...k) => { const n = Object.assign(document.createElement(t), p); n.append(...k); return n; };
    const card = el('div', { className: res.error ? 'c e' : 'c' });
    card.setAttribute('role', 'status');
    const close = el('button', { className: 'x', textContent: '×', onclick: () => box.remove() }); close.setAttribute('aria-label', 'Close');
    card.append(close, el('b', { textContent: res.error ? 'Not saved' : res.title }), el('p', { textContent: res.error || res.message }));
    let timer = setTimeout(() => box?.remove(), res.error ? 12000 : 20000);
    if (!res.error) {
      const mine = box;
      const note = el('textarea', { value: res.notes || '', placeholder: 'Your approach, complexity, gotchas…', onfocus: () => clearTimeout(timer) });
      note.setAttribute('aria-label', 'Notes');
      for (const ev of ['keydown', 'keyup', 'keypress']) note.addEventListener(ev, (e) => e.stopPropagation());
      const again = el('input', { type: 'checkbox' });
      const save = el('button', { textContent: 'Save note', onclick: async () => {
        save.disabled = true; clearTimeout(timer);
        try {
          const r = await send({ type: 'notes', key: res.key, notes: note.value, ...(again.checked ? { flag: true } : {}) });
          if (r?.error) throw new Error(r.error);
          save.textContent = 'Saved'; timer = setTimeout(() => mine.remove(), 1500);
        } catch (e) { save.disabled = false; save.textContent = 'Try again'; card.querySelector('p').textContent = e.message; }
      } });
      card.append(note, el('label', {}, again, 'Shaky on this, review it today'), save);
    }
    root.append(card);
    (document.body || document.documentElement).append(box);
  }
})();
