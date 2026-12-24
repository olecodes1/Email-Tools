// Neon Postgres access. One client per process.
import { neon } from "@neondatabase/serverless";
import { env } from "./env.mjs";

let client = null;

export function db() {
  if (client) return client;
  const url = env("DATABASE_URL");
  if (!url) {
    throw new Error("DATABASE_URL is not set. Add it to .env or to the Vercel project.");
  }
  client = neon(url);
  return client;
}

/** Create the tables when they are missing. Safe to run on every start. */
export async function ensureSchema() {
  const sql = db();
  await sql`
    create table if not exists mail_account (
      id text primary key,
      address text not null unique,
      provider text not null default 'gmail',
      host text not null,
      port integer not null default 993,
      spam_mailbox text not null,
      secret_enc text not null,
      auto_clear boolean not null default false,
      interval_hours integer not null default 12,
      next_run_at timestamptz,
      last_run_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists spam_run (
      id text primary key,
      account_id text not null references mail_account(id) on delete cascade,
      mode text not null,
      status text not null,
      found integer not null default 0,
      deleted integer not null default 0,
      mailbox text,
      detail text,
      started_at timestamptz not null default now(),
      finished_at timestamptz
    )
  `;
  await sql`create index if not exists spam_run_account_idx on spam_run (account_id, started_at desc)`;
}
