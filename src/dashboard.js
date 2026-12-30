import { addDays } from './lib.js';
import * as folder from './folder.js';
const $ = (id) => document.getElementById(id);
const el = (t, p = {}, ...k) => { const n = Object.assign(document.createElement(t), p); n.append(...k.filter((x) => x != null)); return n; };
let o; let tab = 'home';
async function call(type, extra) { const r = await chrome.runtime.sendMessage({ type, ...extra }); if (r?.error) throw new Error(r.error); return r; }
const update = async (type, extra) => { o = await call(type, extra); render(); };
const guard = (msg, fn) => async (e) => { const b = e?.currentTarget; if (b?.tagName === 'BUTTON') b.disabled = true; try { $(msg).textContent = ''; await fn(e); } catch (x) { if (x.name !== 'AbortError') { $(msg).className = 'bad'; $(msg).textContent = x.message; } } if (b?.tagName === 'BUTTON') b.disabled = false; };
const act = (fn) => async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (x) { alert_(x.message); } b.disabled = false; };
function alert_(text, label, go) { $('alert').hidden = !text; $('alertText').textContent = text || ''; $('alertGo').hidden = !label; $('alertGo').textContent = label || ''; $('alertGo').onclick = go || null; }

function bars(id, counts) {
  const max = Math.max(1, ...Object.values(counts));
  $(id).replaceChildren(...Object.entries(counts).map(([k, v]) => { const f = el('div'); f.style.width = `${(v / max) * 100}%`; return el('div', { className: 'bar' }, el('span', { textContent: k }), el('div', { className: 'track' }, f), el('span', { textContent: v })); }));
  if (!Object.keys(counts).length) $(id).append(el('p', { className: 'mute', textContent: 'Nothing solved yet.' }));
}
const count = (ps, f, order = []) => { const c = {}; for (const k of order) c[k] = 0; for (const p of ps) c[f(p)] = (c[f(p)] || 0) + 1; return Object.fromEntries(Object.entries(c).filter(([, v]) => v)); };
const link = (p) => el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', textContent: p.title });
const facts = (p) => [p.platform, p.rating ? `${p.difficulty} ${p.rating}` : p.difficulty, p.tags.slice(0, 3).join(', ')].filter(Boolean).join(' · ');

function render() {
  const s = o.settings; const ps = Object.values(o.problems).sort((a, b) => b.at - a.at);
  document.documentElement.dataset.theme = s.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : s.theme;
  for (const b of document.querySelectorAll('nav button')) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); $(b.dataset.tab).hidden = b.dataset.tab !== tab; }
  const waiting = ps.filter((p) => (s.github.on && p.gh === 'pending') || (s.folder.on && p.dir === 'pending'));
  if (s.folder.on && !o.folderReady) alert_(`Chrome needs you to allow the folder "${s.folder.name}" again.`, 'Allow folder', act(async () => { const h = await folder.getHandle(); if (!h) { tab = 'set'; render(); return; } if ((await h.requestPermission({ mode: 'readwrite' })) === 'granted') await update('retry'); }));
  else if (waiting.length) alert_(`${waiting.length} not saved everywhere yet. ${waiting[0].error || ''}`, 'Try again', act(() => update('retry')));
  else if (!s.folder.on && !s.github.on) alert_('Solutions are being kept in this browser only.', 'Choose where to save', () => { tab = 'set'; render(); });
  else alert_('');

  $('streak').textContent = o.streak; $('total').textContent = ps.length;
  let week = 0; for (let i = 0; i < 7; i++) week += o.activity[addDays(o.today, -i)] || 0; $('week').textContent = week;
  const back = 25 * 7 + new Date().getDay(); const cells = [];
  for (let i = back; i >= 0; i--) { const d = addDays(o.today, -i); const n = o.activity[d] || 0; cells.push(el('i', { className: n > 3 ? 'l3' : n > 1 ? 'l2' : n ? 'l1' : '', title: `${d}: ${n} solved` })); }
  $('heat').replaceChildren(...cells); $('heat').setAttribute('aria-label', `Activity over the last 26 weeks, ${week} solved in the last 7 days`);
  bars('diff', count(ps, (p) => p.difficulty, ['School', 'Basic', 'Easy', 'Medium', 'Hard', 'Unrated'])); bars('plat', count(ps, (p) => p.platform));

  const queue = o.due.map((k) => o.problems[k]);
  $('queue').replaceChildren(...queue.map((p) => el('div', { className: 'item row' }, el('div', { className: 'grow' }, link(p), el('div', { className: 'small mute', textContent: facts(p) })),
    ...[['Forgot', 1], ['Hard', 3], ['Good', 4], ['Easy', 5]].map(([t, q]) => el('button', { textContent: t, onclick: act(() => update('review', { key: p.key, q })) })))));
  if (!queue.length) { const next = ps.filter((p) => p.card).map((p) => p.card.due).sort()[0]; $('queue').append(el('p', { className: 'mute', textContent: next ? `Nothing due today. Next review: ${next}.` : 'Solve a problem and it will come back here for review tomorrow.' })); }
  if (tab === 'all') list(ps);

  $('folderState').textContent = s.folder.on ? `Saving to "${s.folder.name}".` : 'Not set.'; $('unpick').hidden = !s.folder.on; $('pick').textContent = s.folder.on ? 'Change folder' : 'Choose folder';
  $('ghOff').hidden = o.hasToken; $('ghOn').hidden = !o.hasToken;
  $('ghState').textContent = s.github.on ? `Committing to ${s.github.repo} (${s.github.private ? 'private' : 'public'}), branch ${s.github.branch}.` : `Signed in as ${s.github.user}. Pick a repo to finish.`;
  if (document.activeElement !== $('repo')) $('repo').value = s.github.repo;
  $('auto').checked = s.auto; $('reminders').checked = s.reminders; $('theme').value = s.theme;
  const preset = [...$('layout').options].some((x) => x.value === s.layout);
  if (!preset || $('layout').value !== 'custom') $('layout').value = preset ? s.layout : 'custom';
  $('customWrap').hidden = $('layout').value !== 'custom'; if (document.activeElement !== $('custom')) $('custom').value = s.layout;
}
const STATE = { ok: 'saved', pending: 'waiting', held: 'held during contest', off: 'not sent' };
function list(ps) {
  const q = $('q').value.toLowerCase(); const hit = ps.filter((p) => `${p.title} ${p.platform} ${p.difficulty} ${p.tags.join(' ')} ${p.notes}`.toLowerCase().includes(q));
  $('list').replaceChildren(...hit.slice(0, 200).map((p) => {
    const note = el('textarea', { value: p.notes }); note.setAttribute('aria-label', `Notes for ${p.title}`);
    const d = el('details', {}, el('summary', { textContent: 'Code and notes' }));
    d.addEventListener('toggle', () => { if (d.open && d.childElementCount === 1) d.append(...Object.entries(p.solutions).flatMap(([x, s]) => [el('p', { className: 'small mute', textContent: `solution.${x}${s.unverified ? ' (verdict not checked)' : ''}` }), el('pre', { textContent: s.code })]), note,
      el('div', { className: 'row' }, el('button', { className: 'go', textContent: 'Save note', onclick: act(async () => { await call('notes', { key: p.key, notes: note.value }); await update('overview'); }) }),
        el('button', { textContent: p.card ? 'Stop reviewing' : 'Add to reviews', onclick: act(() => update('track', { key: p.key, on: !p.card })) }),
        el('button', { className: 'bad', textContent: 'Remove from here', onclick: act(async () => { if (confirm(`Remove "${p.title}" from this browser? Files already saved elsewhere stay.`)) await update('remove', { key: p.key }); }) }))); });
    const st = [o.settings.folder.on && `Folder: ${STATE[p.dir]}`, o.settings.github.on && `GitHub: ${STATE[p.gh]}`, p.card && `Review ${p.card.due}`].filter(Boolean).join(' · ');
    return el('div', { className: 'item' }, el('div', { className: 'row' }, el('div', { className: 'grow' }, link(p), el('div', { className: 'small mute', textContent: `${facts(p)} · ${p.lastSolved}` }), el('div', { className: 'small mute', textContent: st }), p.error ? el('div', { className: 'small bad', textContent: p.error }) : null),
      o.settings.github.on || o.settings.folder.on ? el('button', { textContent: p.gh === 'held' ? 'Commit now' : 'Save again', onclick: act(() => update('push', { keys: [p.key] })) }) : null), d);
  }));
  if (!hit.length) $('list').append(el('p', { className: 'mute item', textContent: ps.length ? 'No matches.' : 'No solutions yet. Submit one on a supported site.' }));
  else if (hit.length > 200) $('list').append(el('p', { className: 'mute item', textContent: `Showing 200 of ${hit.length}. Search to narrow it down.` }));
}

for (const b of document.querySelectorAll('nav button')) b.onclick = () => { tab = b.dataset.tab; render(); };
$('q').oninput = () => list(Object.values(o.problems).sort((a, b) => b.at - a.at));
$('pushAll').onclick = act(async () => { const keys = Object.values(o.problems).filter((p) => p.gh !== 'held').map((p) => p.key); if (keys.length && confirm(`Save all ${keys.length} solutions to every place you turned on?`)) await update('push', { keys }); });
$('pick').onclick = act(async () => { let h; try { h = await showDirectoryPicker({ id: 'commitcode', mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return; throw e; } await folder.setHandle(h); await update('settings', { patch: { folder: { on: true, name: h.name } } }); });
$('unpick').onclick = act(async () => { await folder.setHandle(null); await update('settings', { patch: { folder: { on: false, name: '' } } }); });
async function loadRepos() { try { const { repos } = await call('repos'); $('repos').replaceChildren(...repos.map((r) => el('option', { value: r.name, label: r.private ? 'private' : 'public' }))); } catch { /* typing the name still works */ } }
$('saveToken').onclick = guard('ghMsg', async () => { const token = $('token').value.trim(); if (!token) throw new Error('Paste a token first.'); await update('token', { token }); $('token').value = ''; loadRepos(); });
const ghDone = () => { $('ghMsg').className = ''; $('ghMsg').textContent = o.settings.github.private ? 'Connected.' : 'Connected. This repo is public, so anyone can read your solutions and notes.'; };
$('useRepo').onclick = guard('ghMsg', async () => { await update('repo', { name: $('repo').value.trim() }); ghDone(); });
$('newRepo').onclick = guard('ghMsg', async () => { await update('repo', { name: $('repo').value.trim().split('/').pop(), create: true }); ghDone(); });
$('off').onclick = guard('ghMsg', () => update('disconnect'));
for (const k of ['auto', 'reminders']) $(k).onchange = () => update('settings', { patch: { [k]: $(k).checked } });
$('theme').onchange = () => update('settings', { patch: { theme: $('theme').value } });
$('layout').onchange = () => { if ($('layout').value === 'custom') { $('customWrap').hidden = false; $('custom').focus(); } else update('settings', { patch: { layout: $('layout').value } }); };
$('custom').onchange = () => { if ($('custom').value.trim()) update('settings', { patch: { layout: $('custom').value.trim() } }); };
$('export').onclick = guard('dataMsg', async () => { const { data } = await call('export'); const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: `commitcode-backup-${o.today}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
$('import').onclick = () => $('file').click();
$('file').onchange = guard('dataMsg', async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; let data; try { data = JSON.parse(await f.text()); } catch { throw new Error('That file is not valid JSON.'); } await update('import', { data }); $('dataMsg').className = ''; $('dataMsg').textContent = 'Backup imported.'; });
$('wipe').onclick = guard('dataMsg', async () => { if (confirm('Delete all solutions, notes, reviews and the token from this browser? This cannot be undone. Files in your folder and on GitHub stay.')) await update('wipe'); });
chrome.storage.onChanged.addListener((c) => { if (c.problems && !document.activeElement?.matches('textarea')) call('overview').then((r) => { o = r; if (!document.querySelector('details[open]')) render(); }); });
await update('overview'); if (o.hasToken) loadRepos();
