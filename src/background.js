import * as L from './lib.js';
import * as gh from './github.js';
import * as folder from './folder.js';

const store = chrome.storage.local;
// Content scripts must not be able to read the GitHub token.
store.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

const getSettings = async () => { const { settings = {} } = await store.get('settings'); return { ...L.DEFAULTS, ...settings, github: { ...L.DEFAULTS.github, ...settings.github }, folder: { ...L.DEFAULTS.folder, ...settings.folder } }; };
const getProblems = async () => (await store.get('problems')).problems || {};

// Everything that changes data runs one at a time.
let chain = Promise.resolve();
const locked = (fn) => { const r = chain.then(fn); chain = r.catch(() => {}); return r; };

const STR = (v, n) => (v == null ? '' : String(v).slice(0, n));
const HOSTS = { LeetCode: ['leetcode.com'], GeeksForGeeks: ['www.geeksforgeeks.org', 'practice.geeksforgeeks.org'], CodeChef: ['www.codechef.com'], Codeforces: ['codeforces.com'] };
function clean(s) {
  if (!HOSTS[s.platform]) throw new Error('Unknown site.');
  const url = new URL(s.url);
  if (url.protocol !== 'https:' || !HOSTS[s.platform].includes(url.hostname)) throw new Error('Unexpected problem link.');
  const code = String(s.code || '');
  if (!code.trim()) throw new Error('No code found.');
  if (code.length > 500000) throw new Error('That solution is too large.');
  const rating = Number(s.rating) || null;
  return {
    platform: s.platform, slug: STR(s.slug, 150), id: STR(s.id, 40), title: STR(s.title, 200).trim() || STR(s.slug, 150), url: url.origin + url.pathname,
    rating, difficulty: STR(s.difficulty, 20) || L.band(rating), tags: (Array.isArray(s.tags) ? s.tags : []).slice(0, 15).map((t) => STR(t, 60)),
    code, lang: STR(s.lang, 60), runtime: STR(s.runtime, 40), memory: STR(s.memory, 40), runtimePct: Number(s.runtimePct) || null, memoryPct: Number(s.memoryPct) || null,
    contest: !!s.contest, manual: !!s.manual, unverified: !!s.unverified, submissionId: STR(s.submissionId, 40),
  };
}

// Two problems can share a title, so make sure they never share a folder.
function folderOf(p, key, problems, layout) {
  const path = L.folderFor(p, layout);
  const taken = Object.values(problems).some((x) => x.key !== key && x.folder.toLowerCase() === path.toLowerCase());
  return taken ? `${path} (${L.segment(`${p.platform} ${p.slug}`)})` : path;
}

async function saveSolution(raw) {
  const s = clean(raw); const settings = await getSettings(); const problems = await getProblems();
  const today = L.day(); const key = `${s.platform}:${s.slug}`; const old = problems[key]; const ext = L.extension(s.lang);
  const prev = old?.solutions[ext];
  if (prev && !s.manual && s.submissionId && prev.submissionId === s.submissionId) return { ignored: true };
  const { activity = {} } = await store.get('activity');
  const p = {
    ...(old || { key, firstSolved: today, notes: '' }),
    platform: s.platform, slug: s.slug, id: s.id, title: s.title, url: s.url, rating: s.rating, difficulty: s.difficulty, tags: s.tags, lastSolved: today, at: Date.now(),
    folder: folderOf(s, key, problems, settings.layout),
    solutions: { ...old?.solutions, [ext]: { code: s.code, lang: s.lang, runtime: s.runtime, memory: s.memory, runtimePct: s.runtimePct, memoryPct: s.memoryPct, submissionId: s.submissionId, unverified: s.unverified } },
  };
  // Solving a due problem again counts as a "good" review.
  p.card = !old?.card ? L.newCard(today) : old.card.due <= today ? L.review(old.card, 4, today) : old.card;
  p.gh = !settings.github.on ? 'off' : s.contest && !s.manual ? 'held' : 'pending';
  p.dir = settings.folder.on ? 'pending' : 'off';
  p.error = '';
  problems[key] = p;
  if (!old || old.lastSolved !== today) activity[today] = (activity[today] || 0) + 1;
  await store.set({ problems, activity });
  await sync([key]);
  const now = (await getProblems())[key];
  return { key, title: now.title, notes: now.notes, message: summary(now), status: { gh: now.gh, dir: now.dir } };
}
function summary(p) {
  const out = [];
  if (p.dir === 'ok') out.push('Saved to your folder.');
  if (p.gh === 'ok') out.push('Committed to GitHub.');
  if (p.gh === 'held') out.push('Contest running, so it was not sent to GitHub. Commit it from the dashboard later.');
  if (p.error) out.push(p.error);
  if (!out.length) out.push('Saved in this browser.');
  return out.join(' ');
}

async function sync(keys) {
  const settings = await getSettings(); const { token } = await store.get('token');
  for (const key of keys) {
    const problems = await getProblems(); const p = problems[key];
    if (!p) continue;
    p.error = '';
    const files = L.filesFor(p);
    if (settings.folder.on && p.dir === 'pending') {
      try { await folder.write([...files, { path: 'INDEX.md', text: L.index(Object.values(problems), await folder.read('INDEX.md')) }]); p.dir = 'ok'; }
      catch (e) { p.error = `Folder: ${e.message}`; }
    }
    if (settings.github.on && p.gh === 'pending') {
      try {
        if (!token) throw new Error('No token saved.');
        const { repo, branch } = settings.github;
        // Held contest solutions stay out of the index too.
        const visible = Object.values(problems).filter((x) => x.gh !== 'held');
        const idx = L.index(visible, await gh.readText(token, repo, branch, 'INDEX.md'));
        await gh.commit(token, repo, branch, [...files, { path: 'INDEX.md', text: idx }], `${p.platform}: ${p.title}`);
        p.gh = 'ok';
      } catch (e) { p.error = `${p.error} GitHub: ${e.message}`.trim(); }
    }
    problems[key] = p; await store.set({ problems });
  }
  await badge();
}
async function syncPending() {
  const s = await getSettings(); const folderReady = s.folder.on && (await folder.ready().catch(() => false));
  const keys = Object.values(await getProblems()).filter((p) => (s.github.on && p.gh === 'pending') || (folderReady && p.dir === 'pending')).map((p) => p.key);
  if (keys.length) await sync(keys);
}

async function badge() {
  const due = L.dueList(await getProblems(), L.day()).length;
  await chrome.action.setBadgeText({ text: due ? String(due) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#d08a1d' });
  return due;
}
async function remind() {
  const due = await badge(); const s = await getSettings(); const { reminded } = await store.get('reminded');
  if (!due || !s.reminders || reminded === L.day()) return;
  await store.set({ reminded: L.day() });
  chrome.notifications.create('due', { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title: 'Time to review', message: due === 1 ? '1 problem is due today.' : `${due} problems are due today.` });
}

async function overview() {
  const problems = await getProblems(); const { activity = {}, token } = await store.get(['activity', 'token']);
  const settings = await getSettings(); const today = L.day();
  return { settings, hasToken: !!token, problems, activity, today, streak: L.streak(activity, today), due: L.dueList(problems, today).map((p) => p.key), folderReady: settings.folder.on ? await folder.ready().catch(() => false) : null };
}

// Allowed from judge pages. Everything else must come from the extension's own pages.
const PAGE = {
  'auto?': async () => ({ auto: (await getSettings()).auto }),
  solution: (m) => locked(() => saveSolution(m.sub)),
  notes: (m) => locked(async () => {
    const problems = await getProblems(); const p = problems[m.key];
    if (!p) throw new Error('That problem is not saved.');
    const notes = STR(m.notes, 20000); const changed = notes !== p.notes; p.notes = notes;
    if (m.flag) p.card = { ...(p.card || L.newCard(L.day())), due: L.day() };
    if (changed) { const s = await getSettings(); if (p.gh !== 'held') p.gh = s.github.on ? 'pending' : 'off'; p.dir = s.folder.on ? 'pending' : 'off'; }
    await store.set({ problems });
    if (changed) await sync([m.key]); else await badge();
    return { ok: true, error: (await getProblems())[m.key].error || undefined };
  }),
  'cf-pending': async (m) => { await chrome.storage.session.set({ cf: m.pending }); return {}; },
  'cf-pending?': async () => { const { cf } = await chrome.storage.session.get('cf'); return { pending: cf && Date.now() - cf.at < 1800000 ? cf : null }; },
};
const OWN = {
  overview,
  settings: (m) => locked(async () => { const s = await getSettings(); await store.set({ settings: { ...s, ...m.patch } }); return overview(); }),
  review: (m) => locked(async () => { const problems = await getProblems(); const p = problems[m.key]; p.card = L.review(p.card, m.q, L.day()); await store.set({ problems }); await badge(); return overview(); }),
  track: (m) => locked(async () => { const problems = await getProblems(); problems[m.key].card = m.on ? L.newCard(L.day()) : null; await store.set({ problems }); await badge(); return overview(); }),
  remove: (m) => locked(async () => { const problems = await getProblems(); delete problems[m.key]; await store.set({ problems }); await badge(); return overview(); }),
  push: (m) => locked(async () => {
    const s = await getSettings(); const problems = await getProblems();
    for (const k of m.keys) { const p = problems[k]; if (!p) continue; if (s.github.on) p.gh = 'pending'; if (s.folder.on) p.dir = 'pending'; }
    await store.set({ problems }); await sync(m.keys); return overview();
  }),
  retry: () => locked(async () => { await syncPending(); return overview(); }),
  token: async (m) => { const u = await gh.user(m.token); await store.set({ token: m.token }); const s = await getSettings(); await store.set({ settings: { ...s, github: { ...s.github, user: u.login } } }); return overview(); },
  repos: async () => { const { token } = await store.get('token'); return { repos: (await gh.repos(token)).filter((r) => r.permissions?.push).map((r) => ({ name: r.full_name, private: r.private })) }; },
  repo: (m) => locked(async () => {
    const { token } = await store.get('token'); if (!token) throw new Error('Save a token first.');
    if (m.create && !/^[\w.-]+$/.test(m.name)) throw new Error('Use only letters, numbers, dots, dashes and underscores in the repo name.');
    let r;
    try { r = m.create ? await gh.createRepo(token, m.name) : await gh.repo(token, m.name); }
    catch (e) { if (m.create && e.status === 403) throw new Error('This token cannot create repos. Create a private one on GitHub, then enter it here.'); throw e; }
    if (!r.permissions?.push && !m.create) throw new Error('You can read that repo but not write to it.');
    const s = await getSettings();
    await store.set({ settings: { ...s, github: { ...s.github, on: true, repo: r.full_name, branch: r.default_branch || 'main', private: r.private } } });
    return overview();
  }),
  disconnect: () => locked(async () => { await store.remove('token'); const s = await getSettings(); await store.set({ settings: { ...s, github: L.DEFAULTS.github } }); return overview(); }),
  export: async () => { const s = await store.get(['problems', 'activity']); return { data: { app: 'CommitCode', version: 1, ...s } }; },
  import: (m) => locked(async () => {
    const d = m.data; if (d?.app !== 'CommitCode' || typeof d.problems !== 'object') throw new Error('That is not a CommitCode backup.');
    const s = await getSettings(); const problems = await getProblems(); const { activity = {} } = await store.get('activity');
    for (const p of Object.values(d.problems)) {
      const sols = Object.entries(p.solutions || {}); if (!sols.length) continue;
      const c = clean({ ...p, code: sols[0][1].code }); const key = `${c.platform}:${c.slug}`;
      if (problems[key] && problems[key].at >= p.at) continue;
      const card = p.card && /^\d{4}-\d\d-\d\d$/.test(p.card.due) ? { ef: Number(p.card.ef) || 2.5, reps: Number(p.card.reps) || 0, interval: Number(p.card.interval) || 1, due: p.card.due } : null;
      const solutions = Object.fromEntries(sols.filter(([e, x]) => /^[a-z]{1,5}$/.test(e) && typeof x.code === 'string').map(([e, x]) => [e, { code: x.code, lang: STR(x.lang, 60), runtime: STR(x.runtime, 40), memory: STR(x.memory, 40), runtimePct: Number(x.runtimePct) || null, memoryPct: Number(x.memoryPct) || null, submissionId: STR(x.submissionId, 40) }]));
      const date = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : L.day());
      problems[key] = { key, platform: c.platform, slug: c.slug, id: c.id, title: c.title, url: c.url, rating: c.rating, difficulty: c.difficulty, tags: c.tags, notes: STR(p.notes, 20000), firstSolved: date(p.firstSolved), lastSolved: date(p.lastSolved), at: Number(p.at) || 0, folder: folderOf(c, key, problems, s.layout), solutions, card, gh: 'off', dir: 'off', error: '' };
    }
    for (const [k, v] of Object.entries(d.activity || {})) if (/^\d{4}-\d\d-\d\d$/.test(k)) activity[k] = Math.max(activity[k] || 0, Number(v) || 0);
    await store.set({ problems, activity }); await badge(); return overview();
  }),
  wipe: () => locked(async () => { await store.clear(); await chrome.storage.session.clear(); await folder.setHandle(null); await badge(); return overview(); }),
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const own = sender.url?.startsWith(chrome.runtime.getURL(''));
  const fn = Object.hasOwn(PAGE, m.type) ? PAGE[m.type] : own && Object.hasOwn(OWN, m.type) ? OWN[m.type] : null;
  if (!fn) return;
  Promise.resolve().then(() => fn(m)).then(reply, (e) => reply({ error: e.message }));
  return true;
});
chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.alarms.create('tick', { periodInMinutes: 30, delayInMinutes: 1 });
  if (reason === 'install') chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('tick', { periodInMinutes: 30, delayInMinutes: 1 }); });
chrome.alarms.onAlarm.addListener(() => { remind(); locked(syncPending); });
chrome.notifications.onClicked.addListener(() => chrome.runtime.openOptionsPage());
