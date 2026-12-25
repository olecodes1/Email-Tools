# Web App: Email Tools Dashboard

This document describes the planned web application. It sits on top of the
existing `unsubscribe.py` scanner. The app lets a user enter an email address
and run several services on it. The first version keeps unsubscribe as the main
service and adds read-only helpers. Actions that change mail settings stay behind
a preview and a confirm step.

---

## 1. Purpose

Give one place where a user can:

- enter an email address,
- see what tools are available for it,
- run a tool and see the result,
- review a list before anything is done.

The app is a product surface, not a copy of the terminal script. The script's
logic becomes a service the app calls.

Non-goals for version 1: full inbox management, mail sending, or storing other
people's mail. The user must own or control the address they ask about.

---

## 2. Users and main flows

**Persona 1 — the clean-inbox user.** Has a noisy inbox, wants to stop mail from
senders they do not read. Flow: sign in -> enter address -> run "Find
unsubscribe options" -> review list -> choose all or some -> confirm -> see
results.

**Persona 2 — the privacy-curious user.** Wants to know whether an address is
widely exposed. Flow: enter address -> run "Exposure check" -> read the report.

**Persona 3 — the new user.** Wants to understand the tools before signing up.
Flow: landing page -> tool list with short descriptions -> try a read-only tool.

Key rule: a tool with side effects never acts without a second step that names
what will happen.

---

## 3. Functional scope

### 3.1 In scope for v1

1. **Email input and validation**
   - One text field, format check, clear error message.
   - Show which account/tool the result belongs to.
2. **Unsubscribe scan (read-only first)**
   - Connect to the user's mailbox (OAuth) or accept a scanned report.
   - List senders with unsubscribe options: HTTP link, mailto address, or
     body link only.
   - Show counts and the reason for each entry.
3. **Unsubscribe actions**
   - Preview: exact actions and targets.
   - Confirm: user ticks items or chooses all.
   - Execute server-side, with RFC 8058 one-click POST where offered, GET as
     fallback, and mailto where that is the only option.
   - Per-item result: done, failed (with reason), skipped (needs review).
   - Body links stay in "needs review" and are never clicked automatically.
4. **History**
   - Past scans and actions for the signed-in user, with date and summary.
5. **Read-only helpers**
   - **Domain check:** is the domain a known provider (Gmail, Outlook, custom)?
     Is it a known disposable domain? (list lookup, no scraping)
   - **Format/domain report:** syntax, domain, whether it looks like a plus-alias.

### Additional functions/services

- Breach/data-broker exposure check, if a licensed API is available.
- Alias creation and forwarding rules (needs mail provider access).
- Sender volume digest and bulk mute/block.
- Re-check jobs that run on a schedule.
- Provide a help for gmail users to make use of the (IMAP with an app password (Google won't let scripts use your real password).

 Here's what you need to do:

   1. Make sure 2-Step Verification is on for your Google account (required for app passwords)
   2. Go to https://myaccount.google.com/apppasswords
   3. Create an app password (name it something like "email-cleaner")
   4. It'll show a 16-character password like  abcd efgh ijkl mnop )
      
so we can provide steps to do that, provide for other emails if there are such steps.
- Make use of Postgres with neon to work well or intergate well with vercel.

---

## 4. Screen design (simple, three screens)

**Screen 1 — Entry**
- App name and one sentence.
- Email field, "Check" button.
- Short list of tools with one-line descriptions.
- If signed out, a sign-in prompt. If signed in, show the account.

**Screen 2 — Results / preview**
- Summary: messages scanned, senders found, options by type.
- Table or list: sender, option type, target (truncated), status.
- Buttons: "Review all", "Select all", "Run selected" (disabled until confirm).
- A note: body links are manual only.

**Screen 3 — Confirm and result**
- Plain-language summary: "You are about to send 3 unsubscribe requests to 2
  senders. 1 link needs your review."
- Confirm button, cancel button.
- After running: per-item status, failures with a short reason, and a
  "Back to results" action.

States to design for: loading, empty (no options found), error (mail access
failed), partial failure, rate limited, and very long lists (paginate or group).

Provide additional enhanced modern UI and good UX.
---

## 5. Data model (suggested)

- `user`: id, email, auth provider, created_at.
- `scan`: id, user_id, address_hash, address_domain, started_at, finished_at,
  messages_scanned, senders_found, status.
- `option`: id, scan_id, sender, type (http|mailto|body), target, risk_note.
- `action`: id, option_id, user_id, kind, status, result_detail,
  created_at.
- `setting`: user_id, default_days, default_max_messages, prefs.

Privacy: store the full address only if needed for the signed-in user; otherwise
store a hash for matching. Do not put mail bodies in the database. Store only
headers, links, and results.

---

## 6. Architecture

```
Browser (React SPA)
   |  HTTPS, session cookie / JWT
   v
Vercel (static frontend + serverless functions)
   |  server-side calls only
   +--> Mail provider API (Gmail/Outlook) with OAuth tokens
   +--> Unsubscribe endpoint (sender URL, server-side)
   +--> Database (Postgres) for scans, options, actions
   +--> Secret store (Vercel env vars / managed secret store)
```

Rules:

- All network calls to mail providers and unsubscribe endpoints happen on the
  server. The browser never holds refresh tokens and never calls a sender directly.
- One serverless function per action keeps code small; long scans use a job
  record plus polling or a background function.
- Idempotency: a scan result is cached; running the same action twice does not
  create duplicates.
- Timeouts and caps: per-request timeout, max messages per scan, max actions per
  run, backoff on failures.

---

## 7. API shape (suggested)

- `POST /api/scans` — body: address, days, maxMessages. Starts or runs a scan.
  Returns scan id.
- `GET /api/scans/:id` — status and summary (for polling).
- `GET /api/scans/:id/options` — paginated list of unsubscribe options.
- `POST /api/actions` — body: option ids (or "all"), mode (dry-run|run).
  Returns a job id.
- `GET /api/actions/:id` — per-item results.
- `GET /api/tools/domain?domain=example.com` — read-only domain report.
- `GET /api/me` — signed-in user and settings.

Every mutating endpoint requires authentication and rate limiting. Dry run is
the default where the client does not pass `mode=run`.

---

## 8. Tech stack suggestion

**Chosen for this build: React + TypeScript + Vite, deployed on Vercel.**

Reasons:

- You asked for React and Vercel. Vite is the simplest, fastest React build and
  Vercel deploys static frontends and serverless functions with little config.
- TypeScript catches email/URL parsing mistakes at compile time, which matters
  because the core logic is string parsing.
- Serverless functions fit short scans and small tools; they scale without a
  server to manage.
- Postgres (Neon or Supabase) is a managed fit for Vercel and keeps history and
  audit data in one place.

Components:

- Frontend: React, TypeScript, Vite, Tailwind CSS, a small component set
  (accessible buttons, tables, dialogs for confirm steps). Routing: React Router
  if more than two screens are needed.
- Backend: Node/TypeScript serverless functions on Vercel. If you want to reuse
  `unsubscribe.py`, expose a Python serverless function instead and call it from
  the frontend; keep one language per service for simplicity.
- Auth: a hosted auth provider (Clerk or Auth.js with Google) so sign-in and
  sessions are handled for you. OAuth to Gmail must be done server-side.
- Mail: Gmail API (or Microsoft Graph) with OAuth. Do not use app passwords in a
  hosted app; they are long-lived secrets and easy to leak.
- Database: Postgres with an ORM or plain queries; Migrations are simple SQL.
- Jobs: for scans longer than the function time limit, write a job row, process
  it in a background function or queue, and poll from the client.
- Testing: Vitest for parsing and pure logic; a small integration test with
  mocked mail responses; manual UI checks for preview and confirm.
- Observability: structured logs with a request id, error reporting, and a count
  of failed actions. Never log mail bodies or full tokens.

Why not alternatives: a full Express/Next.js app adds a server and deploy
complexity you do not need yet. A no-code tool cannot do the per-item
unsubscribe logic and audit trail. Keeping Vite + Vercel serverless stays close
to your stated preference.

- PLease check if we cant integrate our scrpit made in python to the application?
---

## 9. Deploying with React and Vercel

1. Put the app in a Git repo (Vite app in the repo root, or a `web/` folder).
2. `npm create vite@latest web -- --template react-ts` then install Tailwind and
   the auth/UI packages you chose.
3. Add `vercel.json` only if you need rewrites or function paths; otherwise the
   Vite preset works. Build: `npm run build`. Output: `dist`.
4. Add serverless functions under `api/` (Vercel maps them to `/api/*`). Keep
   them TypeScript and small.
5. In the Vercel dashboard: import the repo, set build command and output dir,
   add environment variables (DB URL, OAuth client id/secret, auth keys). Never
   commit secrets. Use separate preview and production values.
6. Connect the Git repo. Every push to a branch makes a preview deployment; the
   main branch makes production.
7. Add a custom domain later; Vercel handles TLS.
8. Set rate limits and caps before launch, and test with a test mailbox.

Deployment checklist: env vars set, functions have timeouts, DB migrations run,
auth works on preview and prod, dry run works without mail access, confirm step
requires a signed-in user.

---

## 10. Security and privacy rules

- Authentication before any address-specific work. Do not accept arbitrary
  addresses from anonymous users for actions.
- Server-side only for mail OAuth tokens, unsubscribe requests, and any link
  fetching. Validate URLs (https only, no credentials in URL, block internal
  addresses if fetching).
- Preview before action. Show the exact targets and counts.
- Minimal data: no mail bodies, no full tokens in logs, short retention for
  scan data, easy deletion of a user's data.
- Rate limit per user and per IP; cap messages and actions per run.
- Clear consent: tell the user what will be sent to whom and that some senders
  need a second step.

---

## 11. Milestones

1. Docs and app skeleton: entry screen, tool list, read-only domain check.
2. Scan flow with mocked data: list options, preview, confirm, results.
3. Real mailbox scan with OAuth (test account).
4. Real unsubscribe actions with per-item results and history.
5. Rate limits, tests, error states, then exposure check (later).

---

## 11a. Build status (updated)

Done in the app today (`src/`):

- Three screens plus tabs: entry, review, confirm, results; History, Settings, Help.
- Email input with format check, domain report (provider, custom, temporary,
  suspicious) and plus-alias detection.
- Scan result grouped by sender, filter by option type, select all, per-type counts.
- Preview (dry run, default) and real run behind a named confirm step.
- Per-item result: done, failed with a reason, needs review, not sent.
- RFC 8058 one-click is detected and reported per sender.
- Body links cannot be selected; throwaway spam domains are skipped with a reason.
- History and settings in `localStorage`; no message bodies stored.
- Help tab: app-password steps for Gmail, Outlook/Microsoft 365, Yahoo, iCloud,
  and a plain explanation of the flow and RFC 8058.
- Engine layer (`src/lib/engine.ts`): `LocalEngine` for demo data, `HttpEngine`
  for the API. Set `VITE_API_URL` to switch. The UI does not change.
- 27 unit tests for parsing, domain checks and action planning.

Still needed for a hosted product:

1. Serverless API under `api/` with the endpoints in section 7.
2. Postgres (Neon) schema from section 5, with migrations.
3. Gmail/Outlook OAuth sign-in and token storage server-side.
4. Server-side unsubscribe executor (RFC 8058 POST, GET fallback, mailto send)
   with per-item result rows and idempotency.
5. Rate limits and per-run caps enforced on the server, not only in settings.

### 11b. Spam cleanup (built)

Added after the first build: on-demand and scheduled spam cleanup.

- **Screen:** new Spam tab. Connect a mailbox with an app password, check the
  count, then delete. The delete needs a second click that names the count.
- **Timer:** a mailbox can delete spam on a set interval (1, 3, 6, 12, 24, 48
  hours or 7 days). The next run time is shown.
- **API:** `server/` with `server/router.mjs`; served by `api/[...path].mjs` on
  Vercel, and by `npm run server` on port 8787 for local work. Vite forwards
  `/api` to it in development.
- **Database:** Neon Postgres, tables `mail_account` and `spam_run`, made on
  start if missing (`server/lib/db.mjs`). The app password is encrypted with
  AES-256-GCM under `AUTH_SECRET`. No message content is stored: only counts,
  folder name, status and a short detail line.
- **Mail work:** IMAP with an app password (`server/lib/mail.mjs`). The spam
  folder comes from the server's `\Junk` flag, with a known name as fallback.
  A real run sets `\Deleted` and expunges, so the messages are removed.
- **Schedule:** the local API server checks every minute for a due mailbox.
  On Vercel, `vercel.json` starts a daily cron job at `0 3 * * *` that calls
  `/api/cron/spam` with `CRON_SECRET`. The saved interval decides if the
  mailbox is due.
- **Demo mode:** `SPAM_FAKE=1` gives a sample spam count and contacts no mail
  server, so the full flow can be tested without an app password.

Still missing for the hosted version: user sign-in (today every visitor shares
one set of mailboxes), rate limits, and an audit view for past runs beyond the
last 10.

---

## 12. Relationship to `unsubscribe.py`

- Keep the Python script as the reference implementation and local tool.
- Port the pure logic (`List-Unsubscribe` parsing, body link detection, sender
  grouping) into shared, tested code, or reimplement it in TypeScript with the
  same behavior. Document any difference.
- The new app must add the missing pieces the script lacks: OAuth, per-item
  results, RFC 8058 one-click POST, history, and confirmation.
- Keep the dry-run default idea in the product: preview first, act second.
