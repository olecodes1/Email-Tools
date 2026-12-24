// Local API server and the 12-hour timer.
// Run with: npm run server
import http from "node:http";
import { loadEnv, env } from "./lib/env.mjs";
import { handle } from "./router.mjs";
import { runDue } from "./lib/spam.mjs";
import { init } from "./lib/spam.mjs";

loadEnv();

const port = Number(env("API_PORT", "8787"));
const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error("request failed", error);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: "The server failed." }));
  });
});

async function tick() {
  try {
    const runs = await runDue();
    if (runs.length) {
      for (const run of runs) {
        console.log(`scheduled clear ${run.accountId}: ${run.status}, deleted ${run.deleted}`);
      }
    }
  } catch (error) {
    console.error("schedule tick failed", error instanceof Error ? error.message : error);
  }
}

async function start() {
  await init();
  server.listen(port, "127.0.0.1", () => {
    console.log(`API on http://127.0.0.1:${port} (mail: ${env("SPAM_FAKE") ? "demo" : "imap"})`);
  });
  await tick();
  // Checks every minute which account is due. No work runs while this stops.
  setInterval(tick, 60_000);
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
