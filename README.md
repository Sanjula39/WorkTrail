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

There are two ways to sign in. Both need `WORKTRAIL_SECRET` (32+ random characters, signs sessions and
encrypts saved tokens) and `JIRA_DOMAIN` (your Jira address). Make a secret with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

People from **more than one company** can share one WorkTrail: list every Jira site, separated by commas,
for example `JIRA_DOMAIN=your-company.atlassian.net, friends-company.atlassian.net`. Each person signs in
as themselves and only ever sees their own tickets.

### Sign in with API token (simplest, no Atlassian app needed)

On whenever `WORKTRAIL_SECRET` and `JIRA_DOMAIN` are set. Each person:

1. Creates a token at https://id.atlassian.com/manage-profile/security/api-tokens (**Create API token**).
2. Opens WorkTrail, enters their work email and the token, and clicks **Sign in with API token**.

WorkTrail checks the token with their own Jira site, stores it encrypted, and deletes it when they sign out.
Things to know:
- An API token can do anything that person can do in Jira (WorkTrail itself only reads). Only use it on a
  WorkTrail you trust. Sign in with Atlassian is narrower: it only grants read access.
- Atlassian tokens expire (at most a year). When one does, create a new token and sign in again.
- Some companies don't allow API tokens for work accounts. Their Jira admin decides.
- To switch this option off, set `WORKTRAIL_TOKEN_SIGNIN=0`.

### Sign in with Atlassian (optional, read-only access)

1. Open https://developer.atlassian.com/console/myapps/ → **Create → OAuth 2.0 integration**, name it `WorkTrail`.
2. **Permissions → Jira API → Add → Configure**, and add the classic scopes `read:jira-work` and `read:jira-user`.
3. **Permissions → User identity API → Add** (for your name and photo).
4. **Authorization → OAuth 2.0 (3LO) → Configure**, callback URL: `http://127.0.0.1:3200/api/auth/callback`
   (on Vercel: `https://<your-project>.vercel.app/api/auth/callback`).
5. **Settings**: copy the Client ID and Secret into `ATLASSIAN_CLIENT_ID` and `ATLASSIAN_CLIENT_SECRET`.

While the Atlassian app is in development, only accounts added under **Distribution** can sign in. For people
outside your own account, turn on **Distribution → Sharing**, and check their company allows outside apps.

When both are set up, the sign-in page offers both.

### Running it on your PC

Copy `.env.example` to `.env.local`, fill in the values above, then `npm run dev` and open http://127.0.0.1:3200.

**Just for you, no sign-in page:** leave `WORKTRAIL_SECRET` and the Atlassian values empty, and set
`JIRA_DOMAIN`, `JIRA_EMAIL` and `JIRA_API_TOKEN` instead. Keep it on `127.0.0.1` (the default): anyone who
can open it sees your tickets. This mode is switched off on Vercel.

## Host it on Vercel

On Vercel WorkTrail keeps sign-ins and history in **Upstash Redis** (free tier is plenty), because
Vercel doesn't keep files between requests.

1. On https://vercel.com choose **Add New → Project**, import the `WorkTrail` GitHub repo and deploy.
   (The first deploy shows a "not set up yet" page; that's expected.)
2. In the project open **Storage → Create / Connect Database → Upstash (Redis)**, create a free database
   and connect it to the project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
3. In **Settings → Environment Variables** add, for Production: `WORKTRAIL_SECRET` (as a Secret) and
   `JIRA_DOMAIN`. That's enough for **Sign in with API token**. For **Sign in with Atlassian** as well, add
   `ATLASSIAN_CLIENT_ID` and `ATLASSIAN_CLIENT_SECRET` and register the Vercel callback URL (see above).
4. **Deployments → Redeploy**, then open `https://<your-project>.vercel.app` and sign in.

Use the production address. Preview links (one per commit) open, but Atlassian sign-in only works on
the address registered as the callback. If you use your own domain, set `WORKTRAIL_BASE_URL` to it
and register its callback URL too.

To show the design without Jira, set `WORKTRAIL_DEMO=1` on a deployment instead (no Redis needed).

## Settings (in the app)

- **Which statuses mean "On Hold"**: Jira has no built-in hold group, so tick the statuses your team uses
  (On Hold, Blocked, Waiting for Info…). The list shows every status found in your tickets.
- **History**: how many months of past tickets to load (default 6)
- **Alerts**: after how many days without an update a ticket is flagged (default 7), and how long on hold (default 5)

## Where data is kept

On your PC, in `data/` (or `WORKTRAIL_DATA_DIR`), which git ignores. On Vercel, in Upstash Redis.
If Redis variables are set on your PC too, it uses Redis there as well.

- `users/<hash>`: who signed in, with their Atlassian sign-in or API token encrypted using `WORKTRAIL_SECRET`
- `people/<hash>`: your settings and the record of tickets you've had

Files are named by a hash of the account, never the account itself.

Keep `WORKTRAIL_SECRET` the same. If it changes, everyone has to sign in again.

## Development

```powershell
npm test          # grouping, alerts, history and timeline logic
npm run typecheck
npm run lint
npm run build
```
