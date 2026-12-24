// One request handler for the browser and for Vercel functions.
import { env } from "./lib/env.mjs";
import * as spam from "./lib/spam.mjs";
import { db } from "./lib/db.mjs";

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(text);
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("The request body is not valid JSON.");
  }
}

/**
 * Routes:
 *   GET    /api/health
 *   GET    /api/spam/accounts
 *   POST   /api/spam/accounts
 *   DELETE /api/spam/accounts/:id
 *   POST   /api/spam/accounts/:id/clear      { mode: dry-run | run }
 *   POST   /api/spam/accounts/:id/schedule   { autoClear, intervalHours }
 *   GET    /api/spam/runs
 *   POST   /api/cron/spam                    (header: x-cron-secret)
 *   GET    /api/cron/spam                    (Vercel cron: Authorization: Bearer)
 */
export async function handle(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname.replace(/\/+$/, "");
  const method = (req.method ?? "GET").toUpperCase();

  try {
    if (path === "/api/health") {
      await db()`select 1 as ok`;
      return send(res, 200, {
        ok: true,
        database: "connected",
        mail: env("SPAM_FAKE") ? "demo" : "imap",
      });
    }

    if (path === "/api/spam/accounts" && method === "GET") {
      return send(res, 200, { accounts: await spam.listAccounts() });
    }

    if (path === "/api/spam/accounts" && method === "POST") {
      const account = await spam.saveAccount(await readBody(req));
      return send(res, 200, { account });
    }

    const accountMatch = path.match(/^\/api\/spam\/accounts\/([\w-]+)(?:\/(clear|schedule))?$/);
    if (accountMatch) {
      const [, id, action] = accountMatch;
      if (!action && method === "DELETE") {
        await spam.removeAccount(id);
        return send(res, 200, { ok: true });
      }
      if (action === "clear" && method === "POST") {
        const body = await readBody(req);
        const mode = body.mode === "run" ? "run" : "dry-run";
        return send(res, 200, { run: await spam.runClear(id, mode) });
      }
      if (action === "schedule" && method === "POST") {
        const body = await readBody(req);
        return send(res, 200, {
          account: await spam.setSchedule(id, {
            autoClear: Boolean(body.autoClear),
            intervalHours: Number(body.intervalHours),
          }),
        });
      }
    }

    if (path === "/api/spam/runs" && method === "GET") {
      return send(res, 200, { runs: await spam.listRuns(Number(url.searchParams.get("limit") ?? 20)) });
    }

    if (path === "/api/cron/spam") {
      const secret = env("CRON_SECRET");
      const given =
        String(req.headers["x-cron-secret"] ?? "") ||
        String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
      if (!secret || given !== secret) return send(res, 401, { error: "Not allowed." });
      const runs = await spam.runDue();
      return send(res, 200, { ran: runs.length, runs });
    }

    return send(res, 404, { error: "Not found." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The server failed.";
    return send(res, 400, { error: message });
  }
}
