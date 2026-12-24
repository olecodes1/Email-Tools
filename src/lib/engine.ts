// The app talks to one engine. Today it is local demo data.
// When the serverless API is live, set VITE_API_URL and the HTTP engine is used
// instead. The UI code does not change.

import {
  type ActionRun,
  type ScanResult,
  type UnsubscribeOption,
  buildMockScan,
  runLocalActions,
  uniqueSenders,
} from "./emailTools";

export interface ScanInput {
  address: string;
  days: number;
  maxMessages: number;
}

export interface EmailEngine {
  kind: "local" | "http";
  scan(input: ScanInput): Promise<ScanResult>;
  run(address: string, options: UnsubscribeOption[], mode: "dry-run" | "run"): Promise<ActionRun>;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

class LocalEngine implements EmailEngine {
  kind = "local" as const;

  async scan(input: ScanInput): Promise<ScanResult> {
    await wait(600);
    const scan = buildMockScan(input.address, input.days);
    const cap = Math.min(input.maxMessages, 2000);
    return {
      ...scan,
      messagesScanned: Math.min(scan.messagesScanned, cap),
      sendersFound: uniqueSenders(scan.options),
    };
  }

  async run(
    address: string,
    options: UnsubscribeOption[],
    mode: "dry-run" | "run",
  ): Promise<ActionRun> {
    await wait(500);
    return runLocalActions(address, options, mode);
  }
}

class HttpEngine implements EmailEngine {
  kind = "http" as const;

  private base: string;

  constructor(base: string) {
    this.base = base;
  }

  private async request<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetch(this.base + path, {
      method: body ? "POST" : "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw new Error(`Request failed (${response.status}). Try again in a moment.`);
    }
    return (await response.json()) as T;
  }

  async scan(input: ScanInput): Promise<ScanResult> {
    const started = await this.request<{ id: string }>("/api/scans", input);
    // Long scans return an id and are polled until the scan finishes.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const scan = await this.request<ScanResult & { status?: string }>(`/api/scans/${started.id}`);
      if (!scan.status || scan.status === "done") return scan;
      await wait(1500);
    }
    throw new Error("The scan is taking too long. Try a smaller window.");
  }

  async run(
    address: string,
    options: UnsubscribeOption[],
    mode: "dry-run" | "run",
  ): Promise<ActionRun> {
    return this.request<ActionRun>("/api/actions", {
      address,
      mode,
      optionIds: options.map((option) => option.id),
    });
  }
}

const apiUrl = import.meta.env.VITE_API_URL as string | undefined;

export const engine: EmailEngine = apiUrl ? new HttpEngine(apiUrl) : new LocalEngine();
