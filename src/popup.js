const $ = (id) => document.getElementById(id);
const say = (t, bad) => { $('msg').hidden = false; $('msg').textContent = t; $('msg').className = bad ? 'small bad' : 'small'; };
const theme = (t) => { document.documentElement.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t; };
async function load() {
  const o = await chrome.runtime.sendMessage({ type: 'overview' });
  theme(o.settings.theme);
  $('streak').textContent = o.streak; $('total').textContent = Object.keys(o.problems).length; $('due').textContent = o.due.length;
  const to = [o.settings.folder.on && `the folder "${o.settings.folder.name}"`, o.settings.github.on && o.settings.github.repo].filter(Boolean);
  $('where').textContent = to.length ? `Saving to ${to.join(' and ')}.` : 'Saving in this browser only.';
  if (o.settings.folder.on && !o.folderReady) say('Chrome needs you to allow the folder again. Open the dashboard.', true);
}
$('open').onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
$('commit').onclick = async () => {
  $('commit').disabled = true; say('Reading the page…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let r;
    try { r = await chrome.tabs.sendMessage(tab.id, { type: 'capture' }); }
    catch { throw new Error('Open a problem on LeetCode, GeeksForGeeks, CodeChef or Codeforces. If one is open, reload it.'); }
    if (r?.error) throw new Error(r.error);
    await load(); say(`${r.title}: ${r.message}`);
  } catch (e) { say(e.message, true); }
  $('commit').disabled = false;
};
load();
