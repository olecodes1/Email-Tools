# Email Tools — web app

A React + TypeScript app that scans an inbox, groups senders by their unsubscribe
option, and unsubscribes only after a review and a confirm step.

The reference logic comes from `unsubscribe.py` in this repo.

## Run it

```bash
npm install
npm run dev        # local dev server
npm run build      # typecheck + production build to dist/
npm run test       # vitest
```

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

Today the scan and the actions use local sample data (`src/lib/engine.ts`,
`LocalEngine`). No mail account is read.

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
  components/             form, table, confirm, results, history, settings, help
  lib/emailTools.ts       pure logic: parsing, domain report, action planning
  lib/engine.ts           local engine + HTTP engine
  lib/storage.ts          history and settings (localStorage)
  lib/help.ts             help content
unsubscribe.py            original CLI scanner (reference)
empty_spam.py             empty the Gmail spam folder
```

## Safety rules kept in code

- Dry run is the default; a real run needs `mode: "run"` and a confirm step.
- Body links are never opened automatically.
- Spam-style senders are never unsubscribed.
- No message bodies are stored.
