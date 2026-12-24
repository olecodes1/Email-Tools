// Spam cleanup logic: accounts, one-off clears, and the 12-hour schedule.
import crypto from "node:crypto";
import { db, ensureSchema } from "./db.mjs";
import { decrypt, encrypt } from "./crypto.mjs";
import { PROVIDERS, clearSpam, providerFor } from "./mail.mjs";

const INTERVALS = [1, 3, 6, 12, 24, 48, 168];
const MODES = new Set(["dry-run", "run", "scheduled"]);

function publicAccount(row) {
  return {
    id: row.id,
    address: row.address,
    provider: row.provider,
    host: row.host,
    port: row.port,
    spamMailbox: row.spam_mailbox,
    autoClear: row.auto_clear,
    intervalHours: row.interval_hours,
    nextRunAt: row.next_run_at ? new Date(row.next_run_at).toISOString() : null,
    lastRunAt: row.last_run_at ? new Date(row.last_run_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    hasPassword: Boolean(row.secret_enc),
  };
}

function publicRun(row) {
  return {
    id: row.id,
    accountId: row.account_id,
    mode: row.mode,
    status: row.status,
    found: row.found,
    deleted: row.deleted,
    mailbox: row.mailbox ?? "",
    detail: row.detail ?? "",
    startedAt: new Date(row.started_at).toISOString(),
    finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
  };
}

export async function init() {
  await ensureSchema();
}

export async function listAccounts() {
  const rows = await db()`select * from mail_account order by created_at asc`;
  return rows.map(publicAccount);
}

async function accountById(id) {
  const rows = await db()`select * from mail_account where id = ${id}`;
  return rows[0] ?? null;
}

function normalise(input) {
  const address = String(input.address ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) {
    throw new Error("Enter a valid email address.");
  }
  const provider = input.provider && PROVIDERS[input.provider] ? input.provider : providerFor(address);
  const known = PROVIDERS[provider];
  const host = String(input.host ?? "").trim() || known.host;
  const port = Number(input.port) > 0 ? Number(input.port) : known.port;
  const spamMailbox = String(input.spamMailbox ?? "").trim() || known.spamMailbox;
  if (!host) throw new Error("Enter the mail server host for this address.");
  const intervalHours = INTERVALS.includes(Number(input.intervalHours))
    ? Number(input.intervalHours)
    : 12;
  return {
    address,
    provider,
    host,
    port,
    spamMailbox,
    intervalHours,
    autoClear: Boolean(input.autoClear),
  };
}

/** Create the account, or update it when the address already exists. */
export async function saveAccount(input) {
  const data = normalise(input);
  const password = String(input.password ?? "").replace(/\s+/g, "");
  const existing = await db()`select * from mail_account where address = ${data.address}`;
  const now = new Date();

  if (existing[0]) {
    const id = existing[0].id;
    const secret = password ? encrypt(password) : existing[0].secret_enc;
    const nextRun = data.autoClear
      ? existing[0].next_run_at ?? new Date(now.getTime() + data.intervalHours * 3600_000)
      : null;
    const rows = await db()`
      update mail_account set
        provider = ${data.provider},
        host = ${data.host},
        port = ${data.port},
        spam_mailbox = ${data.spamMailbox},
        secret_enc = ${secret},
        auto_clear = ${data.autoClear},
        interval_hours = ${data.intervalHours},
        next_run_at = ${nextRun},
        updated_at = ${now}
      where id = ${id}
      returning *
    `;
    return publicAccount(rows[0]);
  }

  if (!password) throw new Error("Enter the app password for this address.");
  const id = crypto.randomUUID();
  const rows = await db()`
    insert into mail_account
      (id, address, provider, host, port, spam_mailbox, secret_enc, auto_clear, interval_hours, next_run_at)
    values
      (${id}, ${data.address}, ${data.provider}, ${data.host}, ${data.port}, ${data.spamMailbox},
       ${encrypt(password)}, ${data.autoClear}, ${data.intervalHours},
       ${data.autoClear ? new Date(now.getTime() + data.intervalHours * 3600_000) : null})
    returning *
  `;
  return publicAccount(rows[0]);
}

export async function removeAccount(id) {
  await db()`delete from mail_account where id = ${id}`;
}

/** Turn the schedule on or off and set the interval. */
export async function setSchedule(id, { autoClear, intervalHours }) {
  const account = await accountById(id);
  if (!account) throw new Error("That account is not saved.");
  const interval = INTERVALS.includes(Number(intervalHours)) ? Number(intervalHours) : 12;
  const nextRun = autoClear ? new Date(Date.now() + interval * 3600_000) : null;
  const rows = await db()`
    update mail_account
    set auto_clear = ${Boolean(autoClear)},
        interval_hours = ${interval},
        next_run_at = ${nextRun},
        updated_at = ${new Date()}
    where id = ${id}
    returning *
  `;
  return publicAccount(rows[0]);
}

/** Count spam now, or delete it. Always writes a run row. */
export async function runClear(id, mode) {
  if (!MODES.has(mode)) throw new Error("Unknown mode.");
  const account = await accountById(id);
  if (!account) throw new Error("That account is not saved.");

  const runId = crypto.randomUUID();
  const startedAt = new Date();
  await db()`
    insert into spam_run (id, account_id, mode, status, started_at)
    values (${runId}, ${id}, ${mode}, ${"running"}, ${startedAt})
  `;

  try {
    const password = decrypt(account.secret_enc);
    const result = await clearSpam(
      {
        address: account.address,
        password,
        host: account.host,
        port: account.port,
        spamMailbox: account.spam_mailbox,
      },
      mode === "run" || mode === "scheduled" ? "run" : "dry-run",
    );

    const detail =
      mode === "dry-run"
        ? `${result.found} messages are in ${result.mailbox}. Nothing was deleted.`
        : `Deleted ${result.deleted} messages from ${result.mailbox}.`;

    const finishedAt = new Date();
    const rows = await db()`
      update spam_run
      set status = ${"done"}, found = ${result.found}, deleted = ${result.deleted},
          mailbox = ${result.mailbox}, detail = ${detail}, finished_at = ${finishedAt}
      where id = ${runId}
      returning *
    `;
    await db()`
      update mail_account
      set last_run_at = ${finishedAt},
          next_run_at = case when auto_clear then ${new Date(finishedAt.getTime() + account.interval_hours * 3600_000)}::timestamptz else null end,
          updated_at = ${finishedAt}
      where id = ${id}
    `;
    return publicRun(rows[0]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The mail server failed.";
    const rows = await db()`
      update spam_run
      set status = ${"failed"}, detail = ${message}, finished_at = ${new Date()}
      where id = ${runId}
      returning *
    `;
    return publicRun(rows[0]);
  }
}

export async function listRuns(limit = 20) {
  const take = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const rows = await db()`select * from spam_run order by started_at desc limit ${take}`;
  return rows.map(publicRun);
}

/** Clear every account whose schedule is due. Called by the timer and by cron. */
export async function runDue(now = new Date()) {
  const rows = await db()`
    select id from mail_account
    where auto_clear = true and (next_run_at is null or next_run_at <= ${now})
  `;
  const runs = [];
  for (const row of rows) {
    runs.push(await runClear(row.id, "scheduled"));
  }
  return runs;
}
