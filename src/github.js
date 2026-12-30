// The only file that uses the network. The manifest's security policy limits it to api.github.com.
const API = 'https://api.github.com';
export class GitHubError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

async function call(token, path, method = 'GET', body) {
  let r;
  try {
    r = await fetch(API + path, { method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }, body: body && JSON.stringify(body) });
  } catch { throw new GitHubError('Could not reach GitHub. It will be retried.', 0); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const why = r.status === 401 ? 'GitHub rejected the token. It may have expired.'
    : r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0' ? 'GitHub rate limit reached. It will be retried.'
    : r.status === 403 ? 'The token lacks permission. It needs Contents: Read and write on this repo.'
    : r.status === 404 ? 'Repo not found, or the token has no access to it.' : `GitHub error ${r.status}: ${j.message || 'unknown'}`;
  throw new GitHubError(why, r.status);
}
const repoPath = (repo) => {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new GitHubError('Write the repo as owner/name.', 400);
  return `/repos/${repo}`;
};
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const b64 = (t) => { let s = ''; for (const b of new TextEncoder().encode(t)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (t) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

export const user = (token) => call(token, '/user');
export const repos = (token) => call(token, '/user/repos?per_page=100&sort=pushed&affiliation=owner');
export const repo = (token, name) => call(token, repoPath(name));
export const createRepo = (token, name) => call(token, '/user/repos', 'POST', { name, private: true, auto_init: true, description: 'My coding solutions' });

export async function readText(token, name, branch, path) {
  try { const f = await call(token, `${repoPath(name)}/contents/${enc(path)}?ref=${encodeURIComponent(branch)}`); return f.content ? unb64(f.content) : ''; }
  catch (e) { if (e.status === 404 || e.status === 409) return ''; throw e; }
}

// Writes all files as a single commit.
export async function commit(token, name, branch, files, message) {
  const base = repoPath(name); const ref = `/git/ref/heads/${enc(branch)}`;
  for (let attempt = 0; ; attempt++) {
    let head;
    try { head = (await call(token, base + ref)).object.sha; }
    catch (e) {
      if (attempt || (e.status !== 409 && e.status !== 404)) throw e;
      const info = await call(token, base);
      if (e.status === 404 && info.size > 0) throw new GitHubError(`Branch "${branch}" does not exist in ${name}.`, 404);
      // Empty repo: the first commit has to go through the contents endpoint.
      await call(token, `${base}/contents/README.md`, 'PUT', { message: 'Start repository', branch, content: b64(`# ${name.split('/')[1]}\n\nMy coding solutions. See [INDEX.md](INDEX.md).\n`) });
      continue;
    }
    const tree0 = (await call(token, `${base}/git/commits/${head}`)).tree.sha;
    const tree = await call(token, `${base}/git/trees`, 'POST', { base_tree: tree0, tree: files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.text })) });
    if (tree.sha === tree0) return head;
    const c = await call(token, `${base}/git/commits`, 'POST', { message, tree: tree.sha, parents: [head] });
    try { await call(token, `${base}/git/refs/heads/${enc(branch)}`, 'PATCH', { sha: c.sha }); return c.sha; }
    catch (e) { if (e.status !== 422 || attempt > 2) throw e; }
  }
}
