# Email Tools — web app

A React + TypeScript app that scans an inbox, groups senders by their unsubscribe
option, and unsubscribes only after a review and a confirm step.

The reference logic comes from `unsubscribe.py` in this repo.

## Run it

```bash
npm install
npm run dev        # local dev server  -> http://127.0.0.1:5173
npm run server     # local API server  -> http://127.0.0.1:8787
npm run build      # typecheck + production build to dist/
npm run test       # vitest, all suites
```

In development the Vite server forwards `/api` to the API server on port 8787.

## What works today

- Address check: format, domain type (provider, custom, temporary, suspicious),
  plus-alias detection.
- Unsubscribe scan with grouping by sender and a filter by option type.
- Preview (dry run) and real run behind a confirm screen.
- Per-item results: done, failed with a reason, needs review, not sent.
- Body links are review-only and can never be selected.
- Throwaway spam domains are skipped with a reason.
- History and settings saved on the device with `localStorage`.
- Help tab with app-password steps for Gmail, Outlook, Yahoo and iCloud.
- **Spam tab:** connect a mailbox with an app password, count the spam
  messages, delete them after a confirm step, and set a timer (for example
  every 12 hours). Runs are stored in Postgres.

Today the unsubscribe scan and the actions use local sample data
(`src/lib/engine.ts`, `LocalEngine`). The Spam tab uses the real API and
the Neon database in this project.

## Spam cleanup

The API lives in `server/` and is served by `api/[...path].mjs` on Vercel.

| Endpoint | Use |
| --- | --- |
| `GET /api/health` | Check the API and the database |
| `GET /api/spam/accounts` | Saved mailboxes |
| `POST /api/spam/accounts` | Save or update a mailbox (app password is encrypted) |
| `DELETE /api/spam/accounts/:id` | Remove a mailbox and its runs |
| `POST /api/spam/accounts/:id/clear` | `{ mode: "dry-run" \| "run" }` |
| `POST /api/spam/accounts/:id/schedule` | `{ autoClear, intervalHours }` |
| `GET /api/spam/runs` | Recent spam runs |
| `POST /api/cron/spam` | Run every due mailbox (needs `CRON_SECRET`) |

How the 12-hour timer works:

- Local: `npm run server` checks every minute for a due mailbox. The timer
  only runs while that process is alive.
- Vercel: `vercel.json` adds a cron job at `0 3 * * *` (one run a day, 03:00
  UTC). Vercel Hobby accounts allow only one cron run per day, so shorter
  expressions fail the build on that plan. Vercel sends `CRON_SECRET` as a
  Bearer token. The interval saved on the mailbox still decides if a run is
  due.
- Shorter timers on Vercel Hobby: 24 hours and longer work with the daily
  cron. For 1, 3, 6 or 12 hours, use a free outside timer (for example
  cron-job.org) to call `https://<your-app>/api/cron/spam` once an hour or
  every 12 hours, with the header `x-cron-secret: <CRON_SECRET>` or
  `Authorization: Bearer <CRON_SECRET>`. The saved interval still decides
  which mailboxes run. With the Vercel Pro plan you can change the
  `vercel.json` schedule back to `0 */12 * * *`.

Environment variables: see `.env.example`. `DATABASE_URL`, `AUTH_SECRET` and
`CRON_SECRET` are needed. Set `SPAM_FAKE=1` to test with a sample spam count
and no mail server.

## Tests

`npm run test` runs five suites (72 tests):

| File | Covers |
| --- | --- |
| `src/lib/emailTools.test.ts` | Parsing, domain report, action planning |
| `src/lib/spam.test.ts` | Spam client: requests, errors, labels |
| `server/lib/crypto.test.ts` | App password encryption |
| `server/lib/mail.test.ts` | Provider lookup, spam count and delete in demo mode |
| `server/router.test.ts` | API routes against the real database |

The API suite needs `DATABASE_URL` in `.env`. Without it that suite is
skipped and the rest still pass. The suite uses one test mailbox
(`suite.spam@test-mail.example`) and deletes it and its runs when it ends.
It sets `SPAM_FAKE` itself, so no mail server is contacted.

## Connect the real API

Set `VITE_API_URL` to the deployed backend. `HttpEngine` then calls:

- `POST /api/scans` — body `{ address, days, maxMessages }`, returns `{ id }`.
- `GET  /api/scans/:id` — returns a `ScanResult` with `status` until done.
- `POST /api/actions` — body `{ address, mode, optionIds }`, returns an `ActionRun`.

The UI does not change. See `WEB_APP_DESIGN.md` for the data model, security rules
and deploy steps.

## Layout

```
src/
  App.tsx                 screens, state, tabs
  components/             form, table, confirm, results, history, settings, help, spam
  lib/emailTools.ts       pure logic: parsing, domain report, action planning
  lib/engine.ts           local engine + HTTP engine
  lib/storage.ts          history and settings (localStorage)
  lib/help.ts             help content
  lib/spam.ts             browser client for the spam API
server/
  dev.mjs                 local API server + schedule timer
  router.mjs              /api routes shared by dev and Vercel
  lib/db.mjs              Neon Postgres client, tables
  lib/crypto.mjs          encrypt and decrypt app passwords
  lib/mail.mjs            IMAP spam count and delete
  lib/spam.mjs            mailboxes, runs, schedule
api/[...path].mjs         Vercel function for /api/*
vercel.json               function timeout + daily cron 
unsubscribe.py            original CLI scanner (reference)
empty_spam.py             empty the Gmail spam folder
```

## Safety rules kept in code

- Dry run is the default; a real run needs `mode: "run"` and a confirm step.
- Body links are never opened automatically.
- Spam-style senders are never unsubscribed.
- No message bodies are stored.
