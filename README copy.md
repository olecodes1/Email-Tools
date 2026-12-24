# email-cleaner — Documentation

A small, single-purpose tool: it looks through a Gmail inbox and helps you stop
receiving email you did not sign up for (spam, marketing, newsletter noise).

The project today is **one Python script**. It reads mail with IMAP, finds
"unsubscribe" instructions in those messages, and either reports them
(dry run) or performs the unsubscribe (with `--go`).

Related documents:

- [`WEB_APP_DESIGN.md`](WEB_APP_DESIGN.md) — the planned web app (React, Vercel):
  purpose, screens, data model, API, stack and deployment steps.

---

## 1. What the tool does

For each recent message in your inbox it collects unsubscribe information from
three places:

1. **The `List-Unsubscribe` header** — a standard email header that many mail
   senders include. It can hold HTTP links and/or `mailto:` addresses.
2. **The message body** — plain text or HTML links that contain words such as
   `unsubscribe`, `opt-out`, `remove`, `preferences` or `manage`.
3. **Nothing else.** The tool does not read your calendar, contacts or drive.

It groups everything by sender (the email address in the `From` header) so that
one sender with 200 messages becomes one unsubscribe task.

### Modes

| Command | What happens |
| --- | --- |
| `python3 unsubscribe.py` (or `--dry-run`) | Scans, prints what it *would* do. Changes nothing. |
| `python3 unsubscribe.py --go` | Scans, then performs the unsubscribes it found. |
| `--days 365` | Only look at mail from the last N days (default 365). |
| `--max 500` | Only look at the newest N messages (default 2000). |

Dry run is the **default**, so an accidental run cannot change your mailbox.

---

## 2. How it works, step by step

### 2.1 Starting up

1. Read a `.env` file next to the script (simple `KEY=VALUE` lines, `#` comments).
2. Expect `GMAIL_USER` (your address) and `GMAIL_APP_PASSWORD` (a Google app
   password, not your normal login password). Spaces in the app password are
   removed.
3. If either is missing or still a placeholder, the script exits with a message.
   It never runs with fake credentials.

### 2.2 Connecting to Gmail

- It uses `imaplib.IMAP4_SSL` against `imap.gmail.com` on port 993 (encrypted).
- It logs in with your address and app password, then selects `INBOX`.
- It searches for messages with `SINCE <date>`, where the date is
  `today - --days`. Dates use the IMAP format `DD-Mon-YYYY`.
- Message IDs are taken from the newest end: `data[0].split()[-args.max:]`
  keeps the last N IDs, i.e. the most recent messages.

### 2.3 Reading one message

For each message ID:

1. `imap.fetch(num, "(RFC822)")` returns the raw message as bytes.
2. `message_from_bytes(...)` parses it into an email object (handles MIME,
   encodings, quoted-printable, base64, etc.).
3. The `From` header is decoded (it may contain encoded words such as
   `=?UTF-8?B?...?=`), then parsed with `parseaddr` to get the bare address.
   The address is lower-cased. If it is empty or equals your own address, the
   message is skipped (no need to unsubscribe yourself).
4. The `List-Unsubscribe` header is read and decoded the same way.
5. The body is extracted only when no header links were found (saves time):
   - `body_text` walks every MIME part, skips attachments, and concatenates the
     text of `text/plain` and `text/html` parts, decoded with the part's
     charset and `errors="replace"` so one broken part cannot kill the scan.
   - A multipart message returns several parts joined with newlines.
6. `extract_body_links` finds links in that text with a regular expression and
   returns at most 5, sorted and de-duplicated.

### 2.4 Collecting targets

Data is stored in a dictionary keyed by sender address:

```text
sender -> { "http": [urls], "mailto": [addresses], "body": [links] }
```

For each message, all found URLs and addresses are appended. After the scan,
each list is made unique with `sorted(set(...))`. So the final list has one
entry per distinct unsubscribe destination per sender.

### 2.5 Parsing `List-Unsubscribe`

The header value is a comma-separated list of `<...>` items, for example:

```
<https://example.com/unsubscribe?u=abc>, <mailto:unsub@example.com>
```

`parse_list_unsubscribe` splits on commas, strips angle brackets, and sorts each
item into an HTTP URL or a `mailto:` address. The address part after `mailto:`
is kept as-is (a `?theme=...` query is allowed; it is only stripped when sending).

### 2.6 Acting on the results (only with `--go`)

For each sender, in this order:

1. **HTTP link** (the first one). It is requested with `GET` and a normal browser
   user agent. A status below 400 counts as success. A short pause (0.5 s) is
   taken between senders to be polite. Note: the script does **not** implement
   the RFC 8058 `List-Unsubscribe=One-Click` POST, which some senders require.
   If a link needs that POST, this step may fail or show a page instead of
   unsubscribing.
2. **`mailto:` address** (the first one). The address is trimmed, the query part
   after `?` is removed, and a short plain-text email is sent through
   `smtplib.SMTP_SSL` to `smtp.gmail.com:465`, logged in with the same Gmail
   address and app password. Subject is `Unsubscribe`; the body asks to remove
   the address from all mailing lists.
3. **Body links** are **never** actioned automatically. They are listed for a
   human to review, because a link can open a preferences page, ask for a
   confirmation, or have other side effects.

Result buckets: `http_ok`, `http_fail`, `mailto_ok`, `mailto_fail`, `body`.
At the end the script prints a summary with counts and, for failures and for
body candidates, the first 20 / 30 examples.

### 2.7 Safety features present

- Default is dry run; only `--go` acts.
- Your own address is skipped.
- One entry per sender, so the same list is not emailed repeatedly.
- Delays between actions, a body-link review step, and per-message error
  handling (a bad message is skipped, not fatal).
- Credentials come from `.env`, which should stay out of version control.

### 2.8 Known limitations

- No authentication beyond a Gmail app password; no OAuth or token refresh.
- Only Gmail (hard-coded IMAP and SMTP hosts). Outlook, Yahoo etc. would need
  different hosts and possibly app-specific passwords.
- No rate limiting beyond a 0.5 s pause; large mailboxes can take a long time.
- Header links are tried with GET only; RFC 8058 one-click POST is missing.
- `mailto` unsubscribes depend on the sender actually acting on them.
- Body links are reported but not tested; some may be tracking pixels rather
  than real unsubscribe links.
- Gmail may throttle or block many actions; failures are reported, not retried.
- The script is synchronous and prints to the terminal; no history, no dashboard.

---

## 3. Code approach and design

### 3.1 Structure

A single file, `unsubscribe.py`, is deliberate at this size: it is about 300
lines and one job. Splitting it into modules (auth, scan, act, report) would help
once features grow. The current layout is:

- constants and regex at the top (`ENV_PATH`, `BODY_LINK_RE`),
- small pure helpers: `load_env`, `decode_hdr`, `body_text`,
  `parse_list_unsubscribe`, `extract_body_links`,
- I/O helpers: `fetch`, `unsubscribe_http`, `unsubscribe_mailto`,
- one `main()` that orchestrates everything.

This keeps the flow readable top to bottom but mixes concerns: scanning,
decision-making and reporting all live in `main()`.

### 3.2 Design choices and why

- **Dry run by default.** Unsubscribing is hard to undo (some lists keep you
  off anyway). A safe default protects the user.
- **IMAP instead of the Gmail API.** IMAP needs no cloud project, OAuth client
  or library install; app passwords plus `imaplib`/`smtplib` from the standard
  library are enough. The trade-off is less structure and no built-in rate
  handling or webhook-style events.
- **Sender as the grouping key.** It matches how people think ("this sender is
  noisy") and collapses many messages into one action.
- **Header first, body as fallback.** `List-Unsubscribe` is the standardised,
  most reliable place; body text is a last resort.
- **Reporting body links rather than clicking them.** Automated clicks on unknown
  pages can have side effects (unsubscribe from a different list, open a
  preference centre). Human review is safer.
- **No database, no state.** Each run is a full scan of a time window. This is
  simple and idempotent-ish, but it re-does work and cannot remember what was
  already done. A real app would store sender + URL + last result.
- **Plain text email for `mailto` unsubscribe.** It is the only way to use a
  `mailto:` link; the sender's filter decides what to do with it.

### 3.3 Error handling style

Functions return strings such as `"sent"` or `"ERR:..."` rather than raising in
most places, so the loop can continue and report. Network exceptions in
`fetch` are caught and returned as `ERR:<message>`. Some parsing steps are
wrapped in `try/except Exception: pass`, which silently drops a bad part — fine
for a best-effort body scan, but it hides problems. Failures are collected and
summarised at the end; nothing is retried.

### 3.4 Security and privacy notes

- The app password sits in `.env` in plain text. Restrict file permissions and
  never commit it. A `.gitignore` entry for `.env` is advisable (none exists
  today).
- The script reads inbox message bodies, so it sees the content of mail, not
  just headers. Run it on an account you trust it with.
- It sends email from your own Gmail account; that is visible to the sender.
- Links are fetched from the message, including third-party domains. Consider
  reviewing URLs before running `--go` on a large batch.

### 3.5 Testing

There are no tests. The script is a CLI with side effects, so testing needs
either a test Gmail account or mocked IMAP/SMTP objects. Useful next step: pure
functions (`parse_list_unsubscribe`, `extract_body_links`, `body_text`) can be
tested with sample raw messages without any network access.

### 3.6 Running it

```bash
# 1. create .env next to the script with:
#    GMAIL_USER=you@gmail.com
#    GMAIL_APP_PASSWORD=xxxxxxxxxxxxxxxx
python3 unsubscribe.py            # dry run, last 365 days, newest 2000
python3 unsubscribe.py --go --days 30 --max 200
```

Requires Python 3.8+ (standard library only; no `pip install`).

---

## 4. Ideas for the web application

You asked for a UI where you enter an email address and run several services on
it, not just spam removal. Good starting services for an email tool:

1. **Unsubscribe from everything** — scan and unsubscribe, with a preview list
   and a confirm step. Keep the existing logic as the engine.
2. **Privacy / data exposure check** — see whether the address appears in known
   breach lists or data-broker pages (use a provider's API; do not scrape).
3. **Alias / forwarding setup** — create a plus-alias or forward the address to
   another inbox (needs mail provider access).
4. **Sender / newsletter digest** — list senders by volume and let the user block,
   mute or unsubscribe from the worst offenders.
5. **Domain hygiene** — check whether the domain of the address looks disposable
   or is a known provider (Gmail, Outlook, custom domain).
6. **Report and track** — save scans, show what was unsubscribed, and re-check
   later.

Design rule: every service should show **what it found** before it **does
anything**, and every action should be explicit and reversible where possible.

### Suggested stack (React + Vercel)

- **Frontend:** React with TypeScript and Vite. Vite gives a fast dev server and
  a simple static build; Vercel deploys static/frontend apps with little setup.
  Use a component library such as Tailwind CSS + shadcn/ui for quick, accessible
  UI, or plain CSS if you prefer fewer dependencies.
- **Backend:** serverless functions on Vercel (Node/TypeScript, or Python if you
  want to reuse `unsubscribe.py`). Serverless fits short scans and per-request
  work; long scans need a job queue or background function.
- **Auth:** let the user sign in (e.g. Clerk, Auth.js or Google) before any
  mailbox work. Do not let the public enter an arbitrary address and have it
  scanned, or the service becomes an open proxy into other people's mail.
- **Mail access:** use the Gmail API with OAuth (or Microsoft Graph for Outlook)
  instead of IMAP app passwords in a hosted app. OAuth tokens belong server-side,
  encrypted at rest, and are per user. IMAP from serverless functions is possible
  but fragile (long-lived connections, app passwords, security review).
- **Unsubscribe actions:** call the sender's `List-Unsubscribe` endpoints
  server-side, including RFC 8058 one-click POST where offered. Log every action
  with a timestamp and result. Never run actions from the browser.
- **Storage:** a managed database (Postgres on Vercel/Neon/Supabase) for scans,
  senders, actions and user settings. Keep secrets in Vercel environment
  variables, not in the client.
- **Caching / rate limits:** cache scan results for a while, add per-user and
  per-IP rate limits, and cap messages scanned per run.
- **Deployment:** push to Git, connect the repo to Vercel, set environment
  variables in the Vercel dashboard, and use preview deployments for branches.
  Build command `npm run build`, output `dist` for a Vite app.
- **Testing:** unit tests for link parsing and unsubscribe decisions; a few
  integration tests with mocked mail APIs; manual checks for the UI flows.

A minimal version: React + TypeScript + Vite on Vercel, one serverless endpoint
per service, Postgres for history, Gmail OAuth for the unsubscribe service, and
a clear preview-then-confirm flow. Add more services behind the same UI as they
prove useful.

---

## 5. Known gaps / next steps

- Add `.gitignore` with `.env` and `node_modules`.
- Add tests for the pure parsing functions.
- Implement RFC 8058 one-click POST.
- Move to OAuth for hosted use; keep app-password mode for local use.
- Persist scan history and let users re-check or undo where possible.
- Add a polite rate limit and a per-run message cap visible in the UI.
