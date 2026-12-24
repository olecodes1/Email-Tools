// Small localStorage store for history and settings.
// History keeps only headers and results: no message bodies, no tokens.

import type { ActionRun, ScanResult } from "./emailTools";

export interface ScanRecord {
  kind: "scan";
  id: string;
  at: string;
  address: string;
  days: number;
  messagesScanned: number;
  sendersFound: number;
  optionsFound: number;
}

export interface RunRecord {
  kind: "action";
  id: string;
  at: string;
  address: string;
  mode: "dry-run" | "run";
  done: number;
  failed: number;
  total: number;
}

export type HistoryEntry = ScanRecord | RunRecord;

export interface Settings {
  days: number;
  maxMessages: number;
  requireConfirm: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  days: 365,
  maxMessages: 2000,
  requireConfirm: true,
};

const HISTORY_KEY = "email-tools.history";
const SETTINGS_KEY = "email-tools.settings";
const HISTORY_LIMIT = 30;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or blocked. History is not critical to the flow.
  }
}

export function loadHistory(): HistoryEntry[] {
  return read<HistoryEntry[]>(HISTORY_KEY, []);
}

export function saveHistory(entries: HistoryEntry[]): void {
  write(HISTORY_KEY, entries.slice(0, HISTORY_LIMIT));
}

export function appendHistory(entries: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  const next = [entry, ...entries.filter((item) => item.id !== entry.id)].slice(0, HISTORY_LIMIT);
  saveHistory(next);
  return next;
}

export function clearHistory(): void {
  write(HISTORY_KEY, []);
}

export function scanRecord(scan: ScanResult): ScanRecord {
  return {
    kind: "scan",
    id: `scan_${scan.generatedAt}`,
    at: scan.generatedAt,
    address: scan.address,
    days: scan.days,
    messagesScanned: scan.messagesScanned,
    sendersFound: scan.sendersFound,
    optionsFound: scan.options.length,
  };
}

export function runRecord(run: ActionRun): RunRecord {
  return {
    kind: "action",
    id: run.id,
    at: run.startedAt,
    address: run.address,
    mode: run.mode,
    done: run.results.filter((result) => result.status === "done").length,
    failed: run.results.filter((result) => result.status === "failed").length,
    total: run.results.length,
  };
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(settings: Settings): void {
  write(SETTINGS_KEY, settings);
}
