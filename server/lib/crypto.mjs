// The app password is encrypted before it goes to the database.
// AUTH_SECRET stays in the server environment, never in the browser.
import crypto from "node:crypto";
import { env } from "./env.mjs";

function key() {
  const secret = env("AUTH_SECRET");
  if (!secret) {
    throw new Error("AUTH_SECRET is not set. Add it to .env or to the Vercel project.");
  }
  return crypto.scryptSync(secret, "email-tools.v1", 32);
}

export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decrypt(blob) {
  const [version, iv, tag, data] = String(blob).split(".");
  if (version !== "v1" || !iv || !tag || data === undefined) {
    throw new Error("Stored secret is not readable.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
