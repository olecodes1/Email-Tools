import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt } from "./crypto.mjs";

const SECRET = "test-secret-for-the-email-tools-suite";

beforeAll(() => {
  process.env.AUTH_SECRET = SECRET;
});

afterEach(() => {
  process.env.AUTH_SECRET = SECRET;
});

describe("encrypt and decrypt", () => {
  it("gives the password back", () => {
    const stored = encrypt("abcd efgh ijkl mnop");
    expect(stored).not.toContain("abcd");
    expect(decrypt(stored)).toBe("abcd efgh ijkl mnop");
  });

  it("uses a random value each time", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"));
  });

  it("starts with the version marker", () => {
    expect(encrypt("x").startsWith("v1.")).toBe(true);
  });

  it("works with an empty string", () => {
    expect(decrypt(encrypt(""))).toBe("");
  });

  it("fails with a different key", () => {
    const stored = encrypt("secret");
    process.env.AUTH_SECRET = "a-different-secret-value";
    expect(() => decrypt(stored)).toThrow();
  });

  it("fails when the stored value is damaged", () => {
    const stored = encrypt("secret");
    expect(() => decrypt(`${stored.slice(0, -4)}aaaa`)).toThrow();
  });

  it("rejects a value with the wrong shape", () => {
    expect(() => decrypt("not-a-secret")).toThrow(/not readable/);
  });

  it("needs AUTH_SECRET", () => {
    delete process.env.AUTH_SECRET;
    expect(() => encrypt("x")).toThrow(/AUTH_SECRET/);
    process.env.AUTH_SECRET = SECRET;
  });
});
