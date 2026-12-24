// Pure helpers for the email tools app. No network, no mail access.
// The logic mirrors unsubscribe.py: parse List-Unsubscribe, find body links,
// group by sender, and never act on body links automatically.

export type OptionType = "http" | "mailto" | "body";

export interface UnsubscribeOption {
  id: string;
  sender: string;
  type: OptionType;
  target: string;
  /** True when the sender offers RFC 8058 one-click unsubscribe. */
  oneClick?: boolean;
  note?: string;
}

export interface ScanResult {
  address: string;
  days: number;
  messagesScanned: number;
  sendersFound: number;
  options: UnsubscribeOption[];
  generatedAt: string;
}

export interface ActionResult {
  id: string;
  sender: string;
  type: OptionType;
  target: string;
  status: "done" | "failed" | "needs-review" | "skipped";
  detail: string;
}

export interface ActionRun {
  id: string;
  address: string;
  mode: "dry-run" | "run";
  startedAt: string;
  results: ActionResult[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export function domainOf(email: string): string {
  return email.trim().split("@")[1]?.toLowerCase() ?? "";
}

export function localPartOf(email: string): string {
  return email.trim().split("@")[0]?.toLowerCase() ?? "";
}

/** True when the address uses a plus-alias such as me+shop@gmail.com. */
export function isPlusAlias(email: string): boolean {
  return localPartOf(email).includes("+");
}

const PROVIDER_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.co.uk",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "yahoo.com",
  "ymail.com",
  "yandex.com",
  "yandex.ru",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "zoho.com",
  "aol.com",
  "gmx.com",
  "mail.com",
  "fastmail.com",
]);

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "10minutemail.com",
  "guerrillamail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "sharklasers.com",
  "trashmail.com",
  "throwawaymail.com",
  "dispostable.com",
  "getnada.com",
  "maildrop.cc",
]);

/** Throwaway TLDs that spam runs use. Matches the list in unsubscribe.py. */
const SPAMMY_TLDS = [".ru", ".biz", ".top", ".xyz", ".icu", ".click", ".link", ".su"];

export type DomainKind = "provider" | "custom" | "disposable" | "suspicious";

export interface DomainReport {
  email: string;
  domain: string;
  kind: DomainKind;
  isProvider: boolean;
  isDisposable: boolean;
  plusAlias: boolean;
  note: string;
}

export function checkDomain(email: string): DomainReport | null {
  if (!isValidEmail(email)) return null;
  const domain = domainOf(email);
  const isProvider = PROVIDER_DOMAINS.has(domain);
  const isDisposable = DISPOSABLE_DOMAINS.has(domain);
  const isSuspicious = SPAMMY_TLDS.some((tld) => domain.endsWith(tld));

  const kind: DomainKind = isDisposable
    ? "disposable"
    : isSuspicious
      ? "suspicious"
      : isProvider
        ? "provider"
        : "custom";

  const note = {
    disposable: "This looks like a temporary inbox. Use an address you keep.",
    suspicious: "This domain looks like throwaway spam. Do not unsubscribe from it.",
    provider: "This is a well-known mail provider.",
    custom: "This looks like a custom domain or company mail server.",
  }[kind];

  return { email: email.trim(), domain, kind, isProvider, isDisposable, plusAlias: isPlusAlias(email), note };
}

/** Parse a List-Unsubscribe header into its HTTP and mailto targets. */
export function parseListUnsubscribe(value: string): { http: string[]; mailto: string[] } {
  const http: string[] = [];
  const mailto: string[] = [];
  if (!value) return { http, mailto };

  for (const raw of value.split(",")) {
    const item = raw.trim().replace(/^<|>$/g, "").trim();
    const lower = item.toLowerCase();
    if (lower.startsWith("http://") || lower.startsWith("https://")) http.push(item);
    else if (lower.startsWith("mailto:")) mailto.push(item.slice(7));
  }
  return { http, mailto };
}

/** RFC 8058 one-click is offered when List-Unsubscribe-Post says so. */
export function hasOneClick(header: string | undefined): boolean {
  return Boolean(header && /list-unsubscribe\s*=\s*one-click/i.test(header));
}

const BODY_LINK_RE =
  /https?:\/\/[^\s"'<>)\]]*(?:unsub|opt[-_ ]?out|remove|preferences|manage)[^\s"'<>)\]]*/gi;

/** Links found in a message body. These are for review only, never run. */
export function extractBodyLinks(text: string, limit = 5): string[] {
  const found = (text ?? "").match(BODY_LINK_RE) ?? [];
  const unique = Array.from(new Set(found.map((link) => link.trim()))).sort();
  return unique.slice(0, limit);
}

/** Senders whose mail should be reported as spam, not unsubscribed. */
export function suspiciousReason(sender: string): string | null {
  if (!isValidEmail(sender)) return null;
  const domain = domainOf(sender);
  if (DISPOSABLE_DOMAINS.has(domain)) return "Disposable domain. Unsubscribing would only confirm the address is live.";
  if (SPAMMY_TLDS.some((tld) => domain.endsWith(tld))) {
    return "Throwaway domain. Report as spam instead of unsubscribing.";
  }
  return null;
}

export function counts(options: UnsubscribeOption[]): Record<OptionType, number> {
  return options.reduce(
    (acc, option) => {
      acc[option.type] += 1;
      return acc;
    },
    { http: 0, mailto: 0, body: 0 },
  );
}

export function uniqueSenders(options: UnsubscribeOption[]): number {
  return new Set(options.map((option) => option.sender)).size;
}

/** The options a user may select: everything except review-only body links. */
export function selectable(options: UnsubscribeOption[]): UnsubscribeOption[] {
  return options.filter((option) => option.type !== "body");
}

const SIMULATED_FAILURE = "expired";

/** Decide the result of one option without touching the network. */
export function planResult(option: UnsubscribeOption, mode: "dry-run" | "run"): ActionResult {
  const base = { id: option.id, sender: option.sender, type: option.type, target: option.target };

  if (option.type === "body") {
    return {
      ...base,
      status: "needs-review",
      detail: "Body links are never opened automatically. Click it yourself after you check the sender.",
    };
  }

  const spam = suspiciousReason(option.sender);
  if (spam) {
    return { ...base, status: "skipped", detail: spam };
  }

  if (mode === "dry-run") {
    return { ...base, status: "skipped", detail: "Dry run: nothing was sent." };
  }

  if (option.target.toLowerCase().includes(SIMULATED_FAILURE)) {
    return { ...base, status: "failed", detail: "The sender returned an error (410 Gone). Try their website." };
  }

  if (option.type === "mailto") {
    return { ...base, status: "done", detail: "Unsubscribe email sent to the sender." };
  }

  return {
    ...base,
    status: "done",
    detail: option.oneClick
      ? "One-click unsubscribe sent (RFC 8058)."
      : "Unsubscribe link requested successfully.",
  };
}

export function runLocalActions(
  address: string,
  options: UnsubscribeOption[],
  mode: "dry-run" | "run",
): ActionRun {
  return {
    id: `run_${Date.now()}`,
    address,
    mode,
    startedAt: new Date().toISOString(),
    results: options.map((option) => planResult(option, mode)),
  };
}

export interface RunSummary {
  done: number;
  failed: number;
  review: number;
  skipped: number;
  total: number;
}

export function summarise(run: ActionRun): RunSummary {
  return {
    done: run.results.filter((result) => result.status === "done").length,
    failed: run.results.filter((result) => result.status === "failed").length,
    review: run.results.filter((result) => result.status === "needs-review").length,
    skipped: run.results.filter((result) => result.status === "skipped").length,
    total: run.results.length,
  };
}

/** Trim a URL or address for display in a table row. */
export function shorten(value: string, max = 46): string {
  const text = value.replace(/^mailto:/, "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// ---------------------------------------------------------------------------
// Demo data. The local engine uses this until a real API is connected.
// ---------------------------------------------------------------------------

export function buildMockScan(address: string, days = 365): ScanResult {
  const domain = domainOf(address) || "example.com";

  const option = (
    type: OptionType,
    sender: string,
    target: string,
    extra: { oneClick?: boolean; note?: string } = {},
  ): UnsubscribeOption => ({
    id: `${type}:${sender}:${target}`,
    sender,
    type,
    target,
    ...extra,
  });

  const options: UnsubscribeOption[] = [
    option("http", "news@shop.example", "https://shop.example/unsubscribe?u=abc123", {
      oneClick: true,
      note: "Sender offers one-click unsubscribe.",
    }),
    option("mailto", "news@shop.example", "unsubscribe@shop.example?subject=unsub-abc123"),
    option("http", "updates@socialnetwork.example", "https://socialnetwork.example/o/unsub?t=88f2", {
      oneClick: true,
    }),
    option("mailto", "digest@dailynews.example", "remove@dailynews.example"),
    option("body", "alerts@feed.example", "https://feed.example/settings#unsubscribe", {
      note: "Only a page link in the message body.",
    }),
    option("http", "hello@" + domain, "https://" + domain + "/prefs/unsubscribe"),
    option("mailto", "billing-notice@store.example", "optout@store.example"),
    option("body", "updates@community.example", "https://community.example/account/email"),
    option("http", "legacy@oldlist.example", "https://oldlist.example/unsubscribe?token=expired", {
      note: "Old endpoint. May no longer work.",
    }),
    option("mailto", "promo@dealza.xyz", "unsub@dealza.xyz", { note: "Throwaway domain." }),
    option("body", "pinterest-style@pinboard.example", "https://pinboard.example/settings/notifications"),
  ];

  return {
    address: address.trim(),
    days,
    messagesScanned: 1180,
    sendersFound: uniqueSenders(options),
    options,
    generatedAt: new Date().toISOString(),
  };
}
