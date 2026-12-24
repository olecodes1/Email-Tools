// Spam folder work over IMAP with an app password.
// The browser never sees the password and never talks to the mail server.
import { ImapFlow } from "imapflow";
import { env } from "./env.mjs";

/** Known hosts and spam folder names. */
export const PROVIDERS = {
  gmail: { host: "imap.gmail.com", port: 993, spamMailbox: "[Gmail]/Spam" },
  outlook: { host: "outlook.office365.com", port: 993, spamMailbox: "Junk" },
  yahoo: { host: "imap.mail.yahoo.com", port: 993, spamMailbox: "Bulk Mail" },
  icloud: { host: "imap.mail.me.com", port: 993, spamMailbox: "Junk" },
  other: { host: "", port: 993, spamMailbox: "Junk" },
};

export function providerFor(address) {
  const domain = String(address).split("@")[1]?.toLowerCase() ?? "";
  if (["gmail.com", "googlemail.com"].includes(domain)) return "gmail";
  if (["outlook.com", "hotmail.com", "live.com", "msn.com"].includes(domain)) return "outlook";
  if (domain === "yahoo.com" || domain.startsWith("yahoo.")) return "yahoo";
  if (["icloud.com", "me.com", "mac.com"].includes(domain)) return "icloud";
  return "other";
}

/** Demo mailbox used when SPAM_FAKE is set. No mail server is contacted. */
const fake = { spam: 47 };

/**
 * Count the messages in the spam folder, and delete them all when mode is "run".
 * Returns { found, deleted, mailbox }.
 */
export async function clearSpam({ address, password, host, port, spamMailbox }, mode) {
  if (env("SPAM_FAKE")) {
    const found = fake.spam;
    const deleted = mode === "run" ? found : 0;
    if (mode === "run") fake.spam = 0;
    return { found, deleted, mailbox: spamMailbox };
  }

  const client = new ImapFlow({
    host,
    port,
    secure: true,
    auth: { user: address, pass: password },
    logger: false,
  });

  await client.connect();
  let mailbox = spamMailbox;
  try {
    // Prefer the server's own spam folder marker when it has one.
    const boxes = await client.list();
    const junk = boxes.find((box) => String(box.specialUse ?? "").toLowerCase() === "\\junk");
    if (junk) mailbox = junk.path;
  } catch {
    // Fall back to the configured name.
  }

  try {
    const lock = await client.getMailboxLock(mailbox);
    try {
      const found = client.mailbox.exists ?? 0;
      let deleted = 0;
      if (mode === "run" && found > 0) {
        // Flags \Deleted and expunges, so the messages are gone for good.
        const ok = await client.messageDelete("1:*", { uid: true });
        if (!ok) {
          throw new Error("The mail server refused to delete the messages.");
        }
        deleted = found;
      }
      return { found, deleted, mailbox };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}
