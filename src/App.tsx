import { useMemo, useState } from "react";
import "./App.css";
import AddressForm from "./components/AddressForm";
import ConfirmPanel from "./components/ConfirmPanel";
import HelpPanel from "./components/HelpPanel";
import HistoryPanel from "./components/HistoryPanel";
import OptionTable, { type Filter } from "./components/OptionTable";
import ResultList from "./components/ResultList";
import SettingsPanel from "./components/SettingsPanel";
import SpamPanel from "./components/SpamPanel";
import Stepper, { type Step } from "./components/Stepper";
import {
  type ActionRun,
  type ScanResult,
  checkDomain,
  counts,
  isValidEmail,
  selectable,
} from "./lib/emailTools";
import { engine } from "./lib/engine";
import {
  type HistoryEntry,
  type Settings,
  appendHistory,
  clearHistory,
  loadHistory,
  loadSettings,
  runRecord,
  saveSettings,
  scanRecord,
} from "./lib/storage";

type Tab = "cleanup" | "spam" | "history" | "settings" | "help";

const tabs: { id: Tab; label: string }[] = [
  { id: "cleanup", label: "Clean up" },
  { id: "spam", label: "Spam" },
  { id: "history", label: "History" },
  { id: "settings", label: "Settings" },
  { id: "help", label: "Help" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("cleanup");
  const [step, setStep] = useState<Step>("Address");
  const [address, setAddress] = useState("");
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [mode, setMode] = useState<"dry-run" | "run">("dry-run");
  const [run, setRun] = useState<ActionRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  const report = useMemo(() => (isValidEmail(address) ? checkDomain(address) : null), [address]);
  const options = scan?.options ?? [];
  const countsByTool = counts(options);
  const chosen = useMemo(
    () => selectable(options).filter((option) => selected.has(option.id)),
    [options, selected],
  );
  const reviewOnly = countsByTool.body;

  function changeSettings(next: Settings) {
    setSettings(next);
    saveSettings(next);
  }

  async function startScan() {
    if (!isValidEmail(address) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await engine.scan({
        address: address.trim(),
        days: settings.days,
        maxMessages: settings.maxMessages,
      });
      setScan(result);
      setSelected(new Set(selectable(result.options).map((option) => option.id)));
      setFilter("all");
      setRun(null);
      setMode("dry-run");
      setStep("Review");
      setHistory((entries) => appendHistory(entries, scanRecord(result)));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The scan failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    const visible = filter === "all" ? options : options.filter((option) => option.type === filter);
    setSelected((previous) => {
      const next = new Set(previous);
      for (const option of selectable(visible)) {
        if (checked) next.add(option.id);
        else next.delete(option.id);
      }
      return next;
    });
  }

  function askToRun(nextMode: "dry-run" | "run") {
    if (chosen.length === 0) return;
    setMode(nextMode);
    setError(null);
    setStep(settings.requireConfirm ? "Confirm" : "Results");
    if (!settings.requireConfirm) void execute(nextMode);
  }

  async function execute(nextMode: "dry-run" | "run") {
    if (chosen.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      // Body links are not actions, but they belong in the result list as review items.
      const reviewItems = options.filter((option) => option.type === "body");
      const result = await engine.run(address.trim(), [...chosen, ...reviewItems], nextMode);
      setRun(result);
      setStep("Results");
      setHistory((entries) => appendHistory(entries, runRecord(result)));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The run failed. Try again.");
      setStep("Review");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setScan(null);
    setSelected(new Set());
    setRun(null);
    setMode("dry-run");
    setFilter("all");
    setError(null);
    setStep("Address");
  }

  function clearAll() {
    clearHistory();
    setHistory([]);
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            ✉
          </span>
          <div>
            <strong>Email Tools</strong>
            <span className="muted">Unsubscribe and clean up an address</span>
          </div>
        </div>
        <nav className="tabs" aria-label="Sections">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? "tab active" : "tab"}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {item.id === "history" && history.length > 0 && (
                <span className="badge">{history.length}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <main className="page">
        {tab === "cleanup" && (
          <>
            <div className="hero">
              <p className="eyebrow">Clean up</p>
              <h1>Stop mail you never read.</h1>
              <p className="lede">
                Scan recent mail, review every unsubscribe target, then confirm. Nothing is sent
                before you confirm.
              </p>
            </div>

            <Stepper step={step} />

            {error && (
              <p className="banner error" role="alert">
                {error}
              </p>
            )}

            {step === "Address" && (
              <>
                <AddressForm
                  address={address}
                  onAddress={setAddress}
                  onSubmit={startScan}
                  busy={busy}
                  report={report}
                  days={settings.days}
                  maxMessages={settings.maxMessages}
                />
                <section className="tools">
                  {[
                    ["Unsubscribe scan", "Find List-Unsubscribe links and emails, grouped by sender."],
                    ["Domain check", "See if the domain is a provider, custom, or a throwaway."],
                    ["Preview and confirm", "Dry run first. Real sends need your tick and confirm."],
                    ["History", "Keep a local record of scans and results."],
                  ].map(([title, text]) => (
                    <article key={title} className="tool">
                      <h2>{title}</h2>
                      <p className="muted">{text}</p>
                    </article>
                  ))}
                </section>
              </>
            )}

            {step === "Review" && scan && (
              <section className="card">
                <div className="card-head">
                  <h2>Unsubscribe options</h2>
                  <span className="muted">
                    {scan.messagesScanned} messages scanned · {scan.sendersFound} senders ·{" "}
                    {countsByTool.http} links, {countsByTool.mailto} emails, {countsByTool.body} page
                    links
                  </span>
                </div>

                <OptionTable
                  options={options}
                  selected={selected}
                  filter={filter}
                  onFilter={setFilter}
                  onToggle={toggle}
                  onToggleAll={toggleAll}
                />

                <p className="note-text">
                  Page links from a message body are never opened for you. Open those yourself after
                  you check the sender.
                </p>

                <div className="row space-between">
                  <span className="muted">
                    {chosen.length} selected · {reviewOnly} need manual review
                  </span>
                  <div className="row">
                    <button
                      type="button"
                      className={mode === "dry-run" ? "secondary active" : "secondary"}
                      onClick={() => askToRun("dry-run")}
                      disabled={chosen.length === 0 || busy}
                    >
                      Preview only
                    </button>
                    <button
                      type="button"
                      onClick={() => askToRun("run")}
                      disabled={chosen.length === 0 || busy}
                    >
                      Unsubscribe selected
                    </button>
                  </div>
                </div>
              </section>
            )}

            {step === "Confirm" && (
              <ConfirmPanel
                address={address.trim()}
                options={chosen}
                mode={mode}
                busy={busy}
                onConfirm={() => void execute(mode)}
                onCancel={() => setStep("Review")}
              />
            )}

            {step === "Results" && run && (
              <ResultList run={run} onNewCheck={reset} onBack={() => setStep("Review")} />
            )}

            {step !== "Address" && step !== "Confirm" && (
              <p className="muted footer-note">
                {engine.kind === "local"
                  ? "Demo mode: the scan and the results use local sample data. Connect the API to use a real mailbox."
                  : "Connected to the API. Mail access runs on the server only."}
              </p>
            )}
          </>
        )}

        {tab === "spam" && <SpamPanel />}
        {tab === "history" && <HistoryPanel entries={history} onClear={clearAll} />}
        {tab === "settings" && <SettingsPanel settings={settings} onChange={changeSettings} />}
        {tab === "help" && <HelpPanel />}
      </main>
    </div>
  );
}
