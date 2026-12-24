// Browser client for the spam API. Same-origin in dev (Vite proxy) and on Vercel.
const base = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

export interface SpamAccount {
  id: string;
  address: string;
  provider: string;
  host: string;
  port: number;
  spamMailbox: string;
  autoClear: boolean;
  intervalHours: number;
  nextRunAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  hasPassword: boolean;
}

export interface SpamRun {
  id: string;
  accountId: string;
  mode: "dry-run" | "run" | "scheduled";
  status: "running" | "done" | "failed";
  found: number;
  deleted: number;
  mailbox: string;
  detail: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface AccountInput {
  address: string;
  password?: string;
  provider?: string;
  host?: string;
  port?: number;
  spamMailbox?: string;
  autoClear?: boolean;
  intervalHours?: number;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(base + path, {
      ...init,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    throw new Error("The API is not running. Start it with: npm run server");
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status}).`);
  return data as T;
}

export function health() {
  return request<{ ok: boolean; database: string; mail: string }>("/api/health");
}

export async function getAccounts(): Promise<SpamAccount[]> {
  const data = await request<{ accounts: SpamAccount[] }>("/api/spam/accounts");
  return data.accounts;
}

export async function saveAccount(input: AccountInput): Promise<SpamAccount> {
  const data = await request<{ account: SpamAccount }>("/api/spam/accounts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.account;
}

export async function deleteAccount(id: string): Promise<void> {
  await request(`/api/spam/accounts/${id}`, { method: "DELETE" });
}

export async function clearSpam(id: string, mode: "dry-run" | "run"): Promise<SpamRun> {
  const data = await request<{ run: SpamRun }>(`/api/spam/accounts/${id}/clear`, {
    method: "POST",
    body: JSON.stringify({ mode }),
  });
  return data.run;
}

export async function setSchedule(
  id: string,
  autoClear: boolean,
  intervalHours: number,
): Promise<SpamAccount> {
  const data = await request<{ account: SpamAccount }>(`/api/spam/accounts/${id}/schedule`, {
    method: "POST",
    body: JSON.stringify({ autoClear, intervalHours }),
  });
  return data.account;
}

export async function getRuns(limit = 10): Promise<SpamRun[]> {
  const data = await request<{ runs: SpamRun[] }>(`/api/spam/runs?limit=${limit}`);
  return data.runs;
}

export const INTERVAL_CHOICES = [1, 3, 6, 12, 24, 48, 168];

export function intervalLabel(hours: number): string {
  if (hours === 168) return "Every 7 days";
  if (hours === 24) return "Every day";
  if (hours === 1) return "Every hour";
  return `Every ${hours} hours`;
}

export function when(date: string | null): string {
  if (!date) return "not yet";
  const value = new Date(date);
  return `${value.toLocaleDateString()} ${value.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}
