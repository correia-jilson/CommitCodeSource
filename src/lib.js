// Pure helpers: no storage, no network.
export const DEFAULTS = {
  auto: true, theme: 'system', layout: '{platform}/{difficulty}/{title}', reminders: true,
  github: { on: false, repo: '', branch: '', user: '' }, folder: { on: false, name: '' },
};
export const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return day(new Date(y, m - 1, d + n, 12).getTime()); };

export const band = (rating) => (!rating ? 'Unrated' : rating < 1400 ? 'Easy' : rating < 2000 ? 'Medium' : 'Hard');

const EXT = [
  [/^(c\+\+|cpp|g\+\+|gnu g\+\+|clang\+\+)|c\+\+/i, 'cpp'], [/^(c#|csharp|cs2?\b)|c#|mono/i, 'cs'], [/typescript|^ts$/i, 'ts'],
  [/javascript|node|^js$/i, 'js'], [/^java|java \d/i, 'java'], [/py/i, 'py'], [/kotlin/i, 'kt'], [/^go(lang)?\b/i, 'go'], [/rust/i, 'rs'],
  [/ruby/i, 'rb'], [/swift/i, 'swift'], [/scala/i, 'scala'], [/php/i, 'php'], [/dart/i, 'dart'], [/racket/i, 'rkt'], [/erlang/i, 'erl'],
  [/elixir/i, 'ex'], [/haskell/i, 'hs'], [/pascal|delphi/i, 'pas'], [/perl/i, 'pl'], [/bash/i, 'sh'], [/sql|oracle|pandas/i, 'sql'], [/^r$/i, 'r'], [/^(c\b|gnu c)/i, 'c'],
];
export const extension = (lang = '') => (/pandas|pythondata/i.test(lang) ? 'py' : EXT.find(([re]) => re.test(lang.trim()))?.[1] || 'txt');

// One safe path segment, valid on Windows, macOS, Linux and GitHub.
export function segment(s) {
  let v = String(s ?? '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '-').replace(/\s+/g, ' ').replace(/^[.\s-]+|[.\s-]+$/g, '');
  v = [...v].slice(0, 80).join('').trim();
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(v)) v = `_${v}`;
  return v || 'Untitled';
}
export function folderFor(p, layout) {
  const id = p.id ? String(p.id) : '';
  const name = id && !['CodeChef'].includes(p.platform) ? `${p.platform === 'LeetCode' ? id.padStart(4, '0') : id} ${p.title}` : p.title;
  const v = { platform: p.platform, difficulty: p.difficulty, topic: p.tags?.[0] || 'Untagged', title: name, id: id || p.slug };
  const parts = String(layout || DEFAULTS.layout).split('/').map((s) => s.trim()).filter(Boolean)
    .map((s) => segment(s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '')));
  // A layout without a problem name would make every solution overwrite the last one.
  if (!/\{(title|id)\}/.test(layout || DEFAULTS.layout)) parts.push(segment(name));
  return parts.join('/');
}

const esc = (s) => String(s ?? '').replace(/[\\|[\]<>`*_]/g, '\\$&').replace(/\s+/g, ' ');
export function readme(p) {
  const facts = [['Platform', p.platform], ['Difficulty', p.rating ? `${p.difficulty} (${p.rating})` : p.difficulty], ['Topics', p.tags?.join(', ')], ['Solved', p.lastSolved]].filter(([, v]) => v);
  const runs = Object.entries(p.solutions).map(([ext, s]) => `| \`solution.${ext}\` | ${esc(s.lang)} | ${esc(s.runtime || '')}${s.runtimePct ? ` (beats ${Number(s.runtimePct).toFixed(1)}%)` : ''} | ${esc(s.memory || '')}${s.memoryPct ? ` (beats ${Number(s.memoryPct).toFixed(1)}%)` : ''} |`);
  return `# ${esc(p.title)}\n\n[Open the problem](${encodeURI(p.url).replace(/[()]/g, encodeURIComponent)})\n\n${facts.map(([k, v]) => `- **${k}:** ${esc(v)}`).join('\n')}\n\n| File | Language | Runtime | Memory |\n| --- | --- | --- | --- |\n${runs.join('\n')}\n${p.notes ? `\n## Notes\n\n${p.notes}\n` : ''}`;
}
export const filesFor = (p) => [
  ...Object.entries(p.solutions).map(([ext, s]) => ({ path: `${p.folder}/solution.${ext}`, text: s.code.endsWith('\n') ? s.code : `${s.code}\n` })),
  { path: `${p.folder}/README.md`, text: readme(p) },
];

const rowUrl = (line) => line.match(/^\| \[.*\]\((.*?)\) \| \[.*?\]\((https:.*?)\) \|/)?.[2];
// Keeps rows already in the index, so a fresh install does not wipe older entries.
export function index(problems, existing = '') {
  const rows = new Map();
  for (const l of existing.split('\n')) { const u = rowUrl(l); if (u) rows.set(u, l); }
  for (const p of problems) rows.set(p.url, `| [${esc(p.title)}](${p.folder.split('/').map(encodeURIComponent).join('/').replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))}) | [${p.platform}](${p.url}) | ${esc(p.difficulty)} | ${esc(p.tags?.slice(0, 3).join(', '))} | ${p.lastSolved} |`);
  return `# Solutions\n\n${rows.size} solved.\n\n| Problem | Platform | Difficulty | Topics | Solved |\n| --- | --- | --- | --- | --- |\n${[...rows.values()].join('\n')}\n`;
}

// SM-2. q: 1 again, 3 hard, 4 good, 5 easy.
export const newCard = (today) => ({ ef: 2.5, reps: 1, interval: 1, due: addDays(today, 1) });
export function review(card, q, today) {
  const ef = Math.max(1.3, card.ef + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (q < 3) return { ef, reps: 0, interval: 1, due: addDays(today, 1) };
  const interval = card.reps === 0 ? 1 : card.reps === 1 ? 6 : Math.round(card.interval * ef);
  return { ef, reps: card.reps + 1, interval, due: addDays(today, interval) };
}
export function streak(activity, today) {
  let d = activity[today] ? today : addDays(today, -1); let n = 0;
  while (activity[d]) { n++; d = addDays(d, -1); }
  return n;
}
export const dueList = (problems, today) => Object.values(problems).filter((p) => p.card && p.card.due <= today).sort((a, b) => a.card.due.localeCompare(b.card.due));
