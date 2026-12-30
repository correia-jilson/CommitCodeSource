// Writes to the folder you picked. The handle lives in this extension's IndexedDB.
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('commitcode', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function kv(mode, fn) {
  const d = await db();
  try { return await new Promise((ok, no) => { const q = fn(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); }
  finally { d.close(); }
}
export const setHandle = (h) => kv('readwrite', (s) => (h ? s.put(h, 'dir') : s.delete('dir')));
export const getHandle = () => kv('readonly', (s) => s.get('dir'));
export async function ready() { const h = await getHandle(); return !!h && (await h.queryPermission({ mode: 'readwrite' })) === 'granted'; }

export async function write(files) {
  const root = await getHandle();
  if (!root || (await root.queryPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Chrome needs you to allow the folder again.');
  for (const f of files) {
    const parts = f.path.split('/'); const name = parts.pop(); let dir = root;
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(f.text); await w.close();
  }
}
export async function read(name) {
  try { return await (await (await (await getHandle()).getFileHandle(name)).getFile()).text(); } catch { return ''; }
}
