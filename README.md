# CommitCode

<img width="365" height="607" alt="image" src="https://github.com/user-attachments/assets/e243eb0d-8b10-496a-8dd9-3fb99260de26" />


Saves your accepted LeetCode, GeeksForGeeks, CodeChef and Codeforces solutions to a folder on your computer and, only if you turn it on, to your own GitHub repo.

## Install (Chrome, Edge, Brave; version 122 or newer)

1. Unzip this folder somewhere permanent. Chrome loads it from there each time.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `CommitCode` folder.
4. The dashboard opens. Go to **Settings** and choose a folder.
5. Reload any problem pages that were already open.

If Chrome asks about the folder again later, choose **Allow on every visit**. Until you allow it, solutions wait in the browser and are not lost.

## GitHub (optional)

Create a private repo, then a fine-grained token limited to that one repo with **Contents: Read and write**. Paste it in Settings. Each solution becomes one commit.

Prefer no token at all? Choose a local git repo as your folder and run `git push` yourself.

## Where data goes

- **Always:** this Chrome profile (code, notes, review dates).
- **If you choose a folder:** that folder.
- **If you turn on GitHub:** code, notes and problem details go to api.github.com.
- **The judge site you are on:** asked for the title, difficulty and your own submission.

There is no server, analytics, leaderboard or remote code. `manifest.json` limits the extension's own pages and background worker to api.github.com. All requests to GitHub are in `src/github.js`. The token is stored unencrypted in your Chrome profile, and web pages cannot read it.

## Good to know

- Solutions from a running contest are not sent to GitHub until you click **Commit now**.
- The per-problem README links to the problem instead of copying its statement.
- CodeChef and Codeforces ratings map to Easy (below 1400), Medium (below 2000) and Hard.
- On Codeforces, stay on the status page until the verdict appears. To save an older one, open the submission and click **Commit this problem**.
- On GeeksForGeeks and CodeChef, **Commit this problem** saves what is in the editor, without checking the verdict.
- If a site changes its pages, detection may need a fix in `src/content.js` or `src/hook.js`.

Tests: `node --test tests/lib.test.mjs`
