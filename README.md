# WorkTrail

A personal dashboard for your own Jira work. Sign in with Atlassian and see:

- **Everything assigned to you**, grouped as **To Do**, **In Progress**, **On Hold** and **Done**
- **Needs attention**: overdue, due within 7 days, no update for a while, or stuck on hold
- **Moved away & missing**: tickets that were yours and were reassigned or unassigned, plus tickets Jira no
  longer shows you (deleted, moved, access removed). WorkTrail remembers them, so past work isn't lost.
- **A timeline for every ticket**: who assigned it to you and when, every status change and who made it,
  how long it sat on hold and who put it there, your comments, and the time you logged.
- **Finished per week** for the last 12 weeks
- **Work report** for any date range (finished, worked on, on hold, moved away), to print or save as a PDF,
  or download as CSV, ready for a 1:1 or a review

WorkTrail only **reads** from Jira. It never changes a ticket. Each person sees only their own work.

## Try it with sample data

```powershell
npm install
npm run demo
```

Open http://127.0.0.1:3200. No Jira needed.

## Use it with your Jira

### Option A: Sign in with Atlassian (recommended, works for several people)

1. Open https://developer.atlassian.com/console/myapps/ → **Create → OAuth 2.0 integration**, name it `WorkTrail`.
2. **Permissions → Jira API → Add → Configure**, and add the classic scopes `read:jira-work` and `read:jira-user`.
3. **Permissions → User identity API → Add** (for your name and photo).
4. **Authorization → OAuth 2.0 (3LO) → Configure**, callback URL: `http://127.0.0.1:3200/api/auth/callback`
5. **Settings**: copy the Client ID and Secret.
6. Copy `.env.example` to `.env.local` and fill in `ATLASSIAN_CLIENT_ID`, `ATLASSIAN_CLIENT_SECRET`,
   `WORKTRAIL_SECRET` (32+ random characters) and `JIRA_DOMAIN`.

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

7. `npm run dev`, open http://127.0.0.1:3200 and sign in.

While the Atlassian app is in development, only accounts added under **Distribution** can sign in.

### Option B: Personal API token (just you, on your own PC)

1. Create a token at https://id.atlassian.com/manage-profile/security/api-tokens
2. In `.env.local`, leave the sign-in values empty and set `JIRA_DOMAIN`, `JIRA_EMAIL` and `JIRA_API_TOKEN`.
3. `npm run dev`. There is no sign-in page in this mode, so keep it on `127.0.0.1` (the default).

## Settings (in the app)

- **Which statuses mean "On Hold"**: Jira has no built-in hold group, so tick the statuses your team uses
  (On Hold, Blocked, Waiting for Info…). The list shows every status found in your tickets.
- **History**: how many months of past tickets to load (default 6)
- **Alerts**: after how many days without an update a ticket is flagged (default 7), and how long on hold (default 5)

## Where data is kept

In `data/` (or `WORKTRAIL_DATA_DIR`), which git ignores:

- `users.json`: who signed in, with Atlassian tokens encrypted using `WORKTRAIL_SECRET`
- `people/<hash>.json`: your settings and the record of tickets you've had

Keep `WORKTRAIL_SECRET` the same. If it changes, everyone has to sign in again.

## Development

```powershell
npm test          # grouping, alerts, history and timeline logic
npm run typecheck
npm run lint
npm run build
```
