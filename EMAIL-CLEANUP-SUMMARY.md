# Email Cleaner — Gmail Spam & Newsletter Cleanup

Date: 2026-12-24
Account: olebogeng.ileketi@gmail.com

## What was set up

All tools live in `~/email-cleaner/` and use Gmail IMAP with an app password
(stored in `.env`, never committed anywhere).

### Files

| File | Purpose |
|---|---|
| `.env` | Gmail address + 16-char app password (from myaccount.google.com/apppasswords) |
| `unsubscribe.py` | Scans inbox for unsubscribe mechanisms and bulk-unsubscribes |
| `empty_spam.py` | Permanently deletes everything in `[Gmail]/Spam` |
| `empty_spam.log` | Log output from scheduled spam-emptying runs |
| `~/Library/LaunchAgents/com.olebogeng.emptyspam.plist` | launchd job: runs `empty_spam.py` every 45 hours (162,000s) |

## Spam findings

- Scanned **517 inbox messages (last 90 days)**: **0 suspicious senders reached the inbox** — Gmail's built-in filter catches them all.
- Spam folder contained only **2 messages**, both romance-scam bot spam:
  - `Alice@navqeltria.biz` — "I want to have an affair"
  - `Sylvia <simon@lunafloria.biz>` — "She's waiting for your reply"
- These are disposable-domain bot emails — **there is no unsubscribe**. Unsubscribing would only confirm the address is live. Correct handling: report spam / auto-delete.
- Both messages were deleted by `empty_spam.py` on 2026-12-24.

## Unsubscribe scan results (dry run, 2026-12-24)

Scanned **1,611 messages** (last 365 days) → **296 unique senders** with
unsubscribe mechanisms:

- **~100** HTTP `List-Unsubscribe` endpoints (auto-GET on `--go`)
- **~58** `mailto:` unsubscribe addresses (sends real unsubscribe email, preserving `?subject=`/`?body=` tokens required by Customer.io, MoEngage, Mailchimp, etc.)
- **73** body-link candidates (report-only — require manual review/click)
- **5 suspicious senders skipped** (throwaway TLDs, likely spam not lists):
  `jolene@stroanomeoc.ru`, `nevaeh@rieakr.biz`, `valentina@dreyspca.ru`,
  `wallace@cloudtory.ru`, `yan@aisnos.biz`

Notable legit senders found: LinkedIn, Pinterest, Temu, Samsung, McDonald's,
Postman, Notion, Zoom, OpenAI, Claude, GitHub, AWS/Prime (Amazon), StudyTrust,
Momentum, Howler, Eduvos, Yandex, and many SA local newsletters (Pick n Pay,
Sunbet, Fourways Mall, etc.).

## How to use

```bash
cd ~/email-cleaner

python3 unsubscribe.py            # dry run — report only (default)
python3 unsubscribe.py --go       # actually unsubscribe
python3 unsubscribe.py --days 30 --max 500   # narrower scan

python3 empty_spam.py             # manually empty spam now
```

The launchd job runs `empty_spam.py` automatically every 45 hours while logged in.
Check status: `launchctl list | grep emptyspam`
Logs: `tail ~/email-cleaner/empty_spam.log`

## Recommendations

1. Run `python3 unsubscribe.py --go` to stop legit marketing newsletters.
2. Manually click through the 73 body-link unsubscribe pages the script reports (Pinterest alone accounts for ~15 — one Pinterest login handles all).
3. For scam-style sendups (.biz/.ru throwaways): rely on Gmail spam filter + 45h auto-empty. Report spam occasionally to train it.
4. Never click links or reply to suspicious senders.
