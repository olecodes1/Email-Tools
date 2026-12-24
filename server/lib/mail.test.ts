import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PROVIDERS, clearSpam, providerFor } from "./mail.mjs";

describe("providerFor", () => {
  it("finds Gmail", () => {
    expect(providerFor("me@gmail.com")).toBe("gmail");
    expect(providerFor("me@googlemail.com")).toBe("gmail");
  });

  it("finds Outlook and Microsoft mail", () => {
    expect(providerFor("me@outlook.com")).toBe("outlook");
    expect(providerFor("me@hotmail.com")).toBe("outlook");
  });

  it("finds Yahoo and iCloud", () => {
    expect(providerFor("me@yahoo.co.uk")).toBe("yahoo");
    expect(providerFor("me@icloud.com")).toBe("icloud");
  });

  it("treats a company domain as other", () => {
    expect(providerFor("me@company.co.za")).toBe("other");
  });
});

describe("known providers", () => {
  it("has a host and a spam folder for every provider", () => {
    for (const provider of Object.values(PROVIDERS)) {
      expect(provider.spamMailbox.length).toBeGreaterThan(0);
      expect(provider.port).toBe(993);
    }
    expect(PROVIDERS.gmail.host).toBe("imap.gmail.com");
    expect(PROVIDERS.gmail.spamMailbox).toBe("[Gmail]/Spam");
  });
});

describe("clearSpam in demo mode", () => {
  const creds = {
    address: "demo@gmail.com",
    password: "not-used",
    host: "imap.gmail.com",
    port: 993,
    spamMailbox: "[Gmail]/Spam",
  };

  beforeAll(() => {
    process.env.SPAM_FAKE = "1";
  });

  afterAll(() => {
    delete process.env.SPAM_FAKE;
  });

  it("counts without deleting on a dry run", async () => {
    const result = await clearSpam(creds, "dry-run");
    expect(result.found).toBeGreaterThan(0);
    expect(result.deleted).toBe(0);
    expect(result.mailbox).toBe("[Gmail]/Spam");
  });

  it("deletes every message on a real run", async () => {
    const result = await clearSpam(creds, "run");
    expect(result.deleted).toBe(result.found);
  });

  it("finds an empty folder after the run", async () => {
    const result = await clearSpam(creds, "dry-run");
    expect(result.found).toBe(0);
    expect(result.deleted).toBe(0);
  });
});
