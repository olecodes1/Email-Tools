// Vercel catch-all function: /api/* goes to the shared router.
import { loadEnv } from "../server/lib/env.mjs";
import { handle } from "../server/router.mjs";

loadEnv();

export default async function handler(req, res) {
  return handle(req, res);
}
