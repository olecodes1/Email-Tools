import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "./lib/env.mjs";
import { handle } from "./router.mjs";
import { db } from "./lib/db.mjs";
import { decrypt } from "./lib/crypto.mjs";
import { init } from "./lib/spam.mjs";

// The API tests use the real database from .env.
// Without DATABASE_URL they are skipped, so a plain checkout still passes.
loadEnv();

const hasDb = Boolean(process.env.DATABASE_URL);
const TEST_ADDRESS = "suite.spam@test-mail.example";
const TEST_PASSWORD = "abcd efgh ijkl mnop";
const CRON = "test-cron-secret";

interface Answer {
  status: number;
  body: Record<string, any>;
}

function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Promise<Answer>((resolve, reject) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as any;
    req.method = method;
    req.url = path;
    req.headers = headers;

    const res = {
      statusCode: 200,
      setHeader() {},
      end(text: string) {
        resolve({ status: this.statusCode, body: text ? JSON.parse(text) : {} });
      },
    } as any;

    handle(req, res).catch(reject);
  });
}

async function cleanUp() {
  await db()`delete from mail_account where address = ${TEST_ADDRESS}`;
}

describe.skipIf(!hasDb)("api routes", () => {
  let id = "";

  beforeAll(async () => {
    process.env.SPAM_FAKE = "1";
    process.env.CRON_SECRET = CRON;
    await init();
    await cleanUp();
  });

  afterAll(async () => {
    await cleanUp();
    delete process.env.SPAM_FAKE;
  });

  it("reports the health of the database", async () => {
    const answer = await call("GET", "/api/health");
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ ok: true, database: "connected", mail: "demo" });
  });

  it("rejects an address that is not valid", async () => {
    const answer = await call("POST", "/api/spam/accounts", {
      address: "not-an-address",
      password: TEST_PASSWORD,
    });
    expect(answer.status).toBe(400);
    expect(answer.body.error).toMatch(/valid email/);
  });

  it("asks for an app password on a new mailbox", async () => {
    const answer = await call("POST", "/api/spam/accounts", {
      address: TEST_ADDRESS,
      provider: "gmail",
    });
    expect(answer.status).toBe(400);
    expect(answer.body.error).toMatch(/app password/);
  });

  it("saves a mailbox and hides the password", async () => {
    const answer = await call("POST", "/api/spam/accounts", {
      address: TEST_ADDRESS,
      password: TEST_PASSWORD,
      provider: "gmail",
      autoClear: false,
    });
    expect(answer.status).toBe(200);
    expect(answer.body.account).toMatchObject({
      address: TEST_ADDRESS,
      provider: "gmail",
      host: "imap.gmail.com",
      spamMailbox: "[Gmail]/Spam",
      hasPassword: true,
      autoClear: false,
    });
    expect(JSON.stringify(answer.body)).not.toContain("abcd efgh");
    id = answer.body.account.id;
  });

  it("stores the password encrypted and without spaces", async () => {
    const rows = await db()`select secret_enc from mail_account where id = ${id}`;
    expect(rows[0].secret_enc).not.toContain("abcd");
    // App passwords are shown with spaces, the app saves them without spaces.
    expect(decrypt(rows[0].secret_enc)).toBe("abcdefghijklmnop");
  });

  it("lists the saved mailbox", async () => {
    const answer = await call("GET", "/api/spam/accounts");
    expect(answer.body.accounts.map((item: any) => item.address)).toContain(TEST_ADDRESS);
  });

  it("counts spam without deleting it", async () => {
    const answer = await call("POST", `/api/spam/accounts/${id}/clear`, { mode: "dry-run" });
    expect(answer.status).toBe(200);
    expect(answer.body.run).toMatchObject({ mode: "dry-run", status: "done", deleted: 0 });
    expect(answer.body.run.found).toBeGreaterThan(0);
  });

  it("deletes the spam after a run", async () => {
    const answer = await call("POST", `/api/spam/accounts/${id}/clear`, { mode: "run" });
    expect(answer.body.run.status).toBe("done");
    expect(answer.body.run.deleted).toBe(answer.body.run.found);
  });

  it("treats an unknown mode as a check", async () => {
    const answer = await call("POST", `/api/spam/accounts/${id}/clear`, { mode: "something" });
    expect(answer.body.run.mode).toBe("dry-run");
  });

  it("saves the schedule and the next run time", async () => {
    const answer = await call("POST", `/api/spam/accounts/${id}/schedule`, {
      autoClear: true,
      intervalHours: 12,
    });
    expect(answer.body.account.autoClear).toBe(true);
    expect(answer.body.account.intervalHours).toBe(12);
    expect(answer.body.account.nextRunAt).not.toBeNull();
  });

  it("refuses cron without the secret", async () => {
    const answer = await call("GET", "/api/cron/spam");
    expect(answer.status).toBe(401);
  });

  it("runs only the mailboxes that are due", async () => {
    await db()`update mail_account set next_run_at = now() - interval '1 minute' where id = ${id}`;
    const answer = await call("GET", "/api/cron/spam", undefined, { "x-cron-secret": CRON });
    expect(answer.status).toBe(200);
    expect(answer.body.ran).toBe(1);
    expect(answer.body.runs[0]).toMatchObject({ mode: "scheduled", status: "done" });
  });

  it("moves the next run forward after a scheduled run", async () => {
    const answer = await call("GET", "/api/spam/accounts");
    const saved = answer.body.accounts.find((item: any) => item.id === id);
    expect(new Date(saved.nextRunAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("keeps a list of the runs", async () => {
    const answer = await call("GET", "/api/spam/runs?limit=5");
    expect(answer.body.runs.length).toBeGreaterThan(0);
    expect(answer.body.runs[0].mode).toBe("scheduled");
  });

  it("returns 404 for a route that does not exist", async () => {
    const answer = await call("GET", "/api/nothing-here");
    expect(answer.status).toBe(404);
  });

  it("removes the mailbox and its runs", async () => {
    const answer = await call("DELETE", `/api/spam/accounts/${id}`);
    expect(answer.status).toBe(200);
    const accounts = await call("GET", "/api/spam/accounts");
    expect(accounts.body.accounts.map((item: any) => item.id)).not.toContain(id);
    const rows = await db()`select count(*)::int as count from spam_run where account_id = ${id}`;
    expect(rows[0].count).toBe(0);
  });
});

describe.skipIf(hasDb)("api routes without a database", () => {
  it("skips the database tests", () => {
    expect(hasDb).toBe(false);
  });
});
