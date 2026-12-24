// Minimal .env loader. Vercel sets the variables itself, so this only fills gaps.
import fs from "node:fs";
import path from "node:path";

export function loadEnv(file = ".env") {
  const full = path.resolve(process.cwd(), file);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key]) continue;
    process.env[key] = raw.replace(/^["']|["']$/g, "");
  }
}

export function env(key, fallback = "") {
  const value = process.env[key];
  return value === undefined || value === "" ? fallback : value;
}
