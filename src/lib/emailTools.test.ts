import { describe, expect, it } from "vitest";
import {
  buildMockScan,
  checkDomain,
  counts,
  extractBodyLinks,
  hasOneClick,
  isPlusAlias,
  isValidEmail,
  parseListUnsubscribe,
  planResult,
  runLocalActions,
  shorten,
  summarise,
  suspiciousReason,
  uniqueSenders,
} from "./emailTools";

describe("isValidEmail", () => {
  it("accepts a normal address", () => {
    expect(isValidEmail("someone@example.com")).toBe(true);
  });

  it("accepts surrounding spaces", () => {
    expect(isValidEmail("  someone@example.com  ")).toBe(true);
  });

  it("rejects a missing domain", () => {
    expect(isValidEmail("someone@")).toBe(false);
  });

  it("rejects a missing local part", () => {
    expect(isValidEmail("@example.com")).toBe(false);
  });

  it("rejects empty input", () => {
    expect(isValidEmail("")).toBe(false);
  });
});

describe("checkDomain", () => {
  it("flags a provider domain", () => {
    const report = checkDomain("someone@gmail.com");
    expect(report?.kind).toBe("provider");
    expect(report?.isProvider).toBe(true);
    expect(report?.isDisposable).toBe(false);
  });

  it("flags a disposable domain", () => {
    expect(checkDomain("someone@mailinator.com")?.kind).toBe("disposable");
  });

  it("flags a throwaway TLD as suspicious", () => {
    expect(checkDomain("someone@spamshop.xyz")?.kind).toBe("suspicious");
  });

  it("treats an unknown domain as custom", () => {
    expect(checkDomain("someone@mycompany.co.uk")?.kind).toBe("custom");
  });

  it("returns null for an invalid value", () => {
    expect(checkDomain("no-at-sign")).toBeNull();
  });
});

describe("isPlusAlias", () => {
  it("detects a plus alias", () => {
    expect(isPlusAlias("me+shop@gmail.com")).toBe(true);
    expect(isPlusAlias("me@gmail.com")).toBe(false);
  });
});

describe("parseListUnsubscribe", () => {
  it("splits HTTP and mailto targets", () => {
    const result = parseListUnsubscribe(
      "<https://example.com/u?u=1>, <mailto:unsub@example.com?subject=bye>",
    );
    expect(result.http).toEqual(["https://example.com/u?u=1"]);
    expect(result.mailto).toEqual(["unsub@example.com?subject=bye"]);
  });

  it("ignores other schemes", () => {
    const result = parseListUnsubscribe("<ftp://example.com/file>");
    expect(result.http).toHaveLength(0);
    expect(result.mailto).toHaveLength(0);
  });

  it("handles an empty header", () => {
    expect(parseListUnsubscribe("")).toEqual({ http: [], mailto: [] });
  });
});

describe("hasOneClick", () => {
  it("reads the List-Unsubscribe-Post header", () => {
    expect(hasOneClick("List-Unsubscribe=One-Click")).toBe(true);
    expect(hasOneClick("List-Unsubscribe=One-Click; something")).toBe(true);
    expect(hasOneClick("")).toBe(false);
    expect(hasOneClick(undefined)).toBe(false);
  });
});

describe("extractBodyLinks", () => {
  it("keeps only unsubscribe style links and removes duplicates", () => {
    const text = `
      <a href="https://shop.example/unsubscribe?u=1">unsubscribe</a>
      https://shop.example/unsubscribe?u=1
      https://shop.example/opt-out?u=2
      https://shop.example/products
    `;
    const links = extractBodyLinks(text);
    expect(links).toEqual([
      "https://shop.example/opt-out?u=2",
      "https://shop.example/unsubscribe?u=1",
    ]);
  });
});

describe("suspiciousReason", () => {
  it("flags throwaway TLDs and disposable domains", () => {
    expect(suspiciousReason("promo@dealza.xyz")).toContain("spam");
    expect(suspiciousReason("bot@mailinator.com")).toContain("Disposable");
    expect(suspiciousReason("news@shop.example")).toBeNull();
  });
});

describe("counts and senders", () => {
  it("counts each option type and unique senders", () => {
    const scan = buildMockScan("me@example.com");
    expect(counts(scan.options)).toEqual({ http: 4, mailto: 4, body: 3 });
    expect(uniqueSenders(scan.options)).toBe(scan.sendersFound);
  });
});

describe("planResult", () => {
  const options = buildMockScan("me@example.com").options;
  const byType = (type: string) => options.find((option) => option.type === type)!;

  it("never runs a body link", () => {
    expect(planResult(byType("body"), "run").status).toBe("needs-review");
  });

  it("skips everything in a dry run", () => {
    expect(planResult(byType("http"), "dry-run").status).toBe("skipped");
  });

  it("skips spam senders even in a real run", () => {
    const spam = options.find((option) => option.sender.includes("dealza"))!;
    expect(planResult(spam, "run").status).toBe("skipped");
  });

  it("marks a broken endpoint as failed", () => {
    const broken = options.find((option) => option.target.includes("expired"))!;
    expect(planResult(broken, "run").status).toBe("failed");
  });

  it("reports one-click for a one-click option", () => {
    const oneClick = planResult(byType("http"), "run");
    expect(oneClick.status).toBe("done");
    expect(oneClick.detail).toContain("RFC 8058");
  });

  it("reports an email send for a mailto option", () => {
    const result = planResult(byType("mailto"), "run");
    expect(result.status).toBe("done");
    expect(result.detail).toContain("email");
  });
});

describe("runLocalActions and summarise", () => {
  const options = buildMockScan("me@example.com").options;

  it("counts each status", () => {
    const run = runLocalActions("me@example.com", options, "run");
    const summary = summarise(run);
    expect(summary.total).toBe(options.length);
    expect(summary.review).toBe(3);
    expect(summary.failed).toBe(1);
    expect(summary.done + summary.failed + summary.review + summary.skipped).toBe(summary.total);
  });

  it("sends nothing in a dry run", () => {
    const summary = summarise(runLocalActions("me@example.com", options, "dry-run"));
    expect(summary.done).toBe(0);
    expect(summary.failed).toBe(0);
  });
});

describe("shorten", () => {
  it("trims long values", () => {
    const long = "https://example.com/" + "a".repeat(80);
    expect(shorten(long, 20)).toHaveLength(20);
    expect(shorten("short", 20)).toBe("short");
  });
});
