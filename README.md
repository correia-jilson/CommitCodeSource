# CommitCode

<img width="365" height="607" alt="image" src="https://github.com/user-attachments/assets/e243eb0d-8b10-496a-8dd9-3fb99260de26" />


Commits your accepted LeetCode, GeeksForGeeks, CodeChef and Codeforces solutions to your own GitHub repo. It can also save them to a folder on your computer. There is no server in between.

## 1. Install (Chrome, Edge, Brave; version 122 or newer)

1. Put this folder somewhere permanent. Chrome loads it from there each time.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `CommitCode` folder. The dashboard opens.
4. Reload any problem pages that were already open.

## 2. Connect GitHub

GitHub is off until you finish these steps.

### Create a repo

1. Go to [github.com/new](https://github.com/new).
2. Name it, for example `coding-solutions`, and choose **Private** or **Public**. In a public repo, anyone can read your code and notes.
3. Click **Create repository**. It can be empty.

### Create a token

1. On GitHub, click your profile picture, then **Settings > Developer settings > Personal access tokens > Fine-grained tokens**.
2. Click **Generate new token**. Give it a name and an expiration date.
3. Under **Repository access**, choose **Only select repositories** and pick the repo you just made.
4. Under repository permissions, set **Contents** to **Read and write**. GitHub adds read-only **Metadata** by itself. Nothing else is needed.
5. Generate the token and copy it. GitHub shows it only once.

Treat the token like a password. Never put it in a file, a commit or a screenshot.

### Connect CommitCode

1. Click the CommitCode icon, then **Open dashboard**, then **Settings**.
2. Under **GitHub (optional)**, paste the token and click **Check and save token**.
3. Enter the repo as `owner/name`, for example `your-username/coding-solutions`.
4. Click **Use this repo** and wait for **Connected**.

### Check that it works

Submit a solution that gets accepted. The card on the page should say **Committed to GitHub**, and a new commit should appear in your repo.

To send solutions you saved before connecting, open **Solutions** and click **Save all again**.

### What gets committed

Each solution is one commit. With the default layout, the repo looks like this:

```
INDEX.md
LeetCode/
  Easy/
    0001 Two Sum/
      README.md
      solution.py
```

The problem's `README.md` holds the link, difficulty, topics, runtime, memory and your notes. `INDEX.md` lists everything you have solved.

### If it does not connect

| Message | Fix |
| --- | --- |
| GitHub rejected the token | It expired or was copied incompletely. Create a new one. |
| The token lacks permission | Set **Contents** to **Read and write** on the token. |
| Repo not found, or the token has no access to it | Check the `owner/name` spelling and that the token includes this repo. |
| This token cannot create repos | Expected with the token above. Create the repo on GitHub, then click **Use this repo**. |
| Could not reach GitHub, or rate limit reached | Nothing to do. CommitCode retries by itself. |

### Replace the token or disconnect

- **Replace:** click **Remove token**, save the new one, then choose the repo again.
- **Disconnect:** click **Remove token**, then delete the token on GitHub too. Files already in your repo stay there.

## 3. Save to a folder (optional)

In **Settings**, click **Choose folder**. You can use this with GitHub or on its own. If Chrome asks about the folder again later, choose **Allow on every visit**. Until you allow it, solutions wait in the browser and are not lost.

To use GitHub without a token, choose a local git repo as the folder and run `git push` yourself.

## Where data goes

- **Always:** this Chrome profile (code, notes, review dates).
- **If you connect GitHub:** code, notes and problem details go to your repo through api.github.com.
- **If you choose a folder:** that folder.
- **The judge site you are on:** asked for the title, difficulty and your own submission.

There are no analytics, leaderboards or remote code. `manifest.json` limits the extension's own pages and background worker to api.github.com. All requests to GitHub are in `src/github.js`. The token is stored unencrypted in your Chrome profile. Web pages cannot read it, and backups leave it out.

## Good to know

- Solutions from a running contest are not sent to GitHub until you click **Commit now**. They are saved to your folder, so wait for the contest to end before running `git push`.
- The per-problem README links to the problem instead of copying its statement.
- CodeChef and Codeforces ratings map to Easy (below 1400), Medium (below 2000) and Hard.
- On Codeforces, stay on the status page until the verdict appears. To save an older one, open the submission and click **Commit this problem**.
- On GeeksForGeeks and CodeChef, **Commit this problem** saves what is in the editor, without checking the verdict.
- If a site changes its pages, detection may need a fix in `src/content.js` or `src/hook.js`.

Tests: `node --test tests/lib.test.mjs`
