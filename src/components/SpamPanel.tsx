import { useEffect, useState } from "react";
import {
  type AccountInput,
  type SpamAccount,
  type SpamRun,
  INTERVAL_CHOICES,
  clearSpam,
  deleteAccount,
  getAccounts,
  getRuns,
  health,
  intervalLabel,
  saveAccount,
  setSchedule,
  when,
} from "../lib/spam";
import { appPasswordHelp } from "../lib/help";

const providerNames: Record<string, string> = {
  gmail: "Gmail",
  outlook: "Outlook / Microsoft 365",
  yahoo: "Yahoo Mail",
  icloud: "iCloud Mail",
  other: "Other IMAP server",
};

export default function SpamPanel() {
  const [accounts, setAccounts] = useState<SpamAccount[]>([]);
  const [runs, setRuns] = useState<SpamRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mailKind, setMailKind] = useState("imap");

  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [provider, setProvider] = useState("gmail");
  const [host, setHost] = useState("");
  const [spamMailbox, setSpamMailbox] = useState("");
  const [autoClear, setAutoClear] = useState(false);
  const [intervalHours, setIntervalHours] = useState(12);

  const [preview, setPreview] = useState<SpamRun | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const account = accounts[0] ?? null;

  async function refresh() {
    try {
      const [nextAccounts, nextRuns] = await Promise.all([getAccounts(), getRuns(10)]);
      setAccounts(nextAccounts);
      setRuns(nextRuns);
      setError(null);
      if (nextAccounts[0]) {
        setAddress(nextAccounts[0].address);
        setProvider(nextAccounts[0].provider);
        setAutoClear(nextAccounts[0].autoClear);
        setIntervalHours(nextAccounts[0].intervalHours);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The API is not reachable.");
      setMailKind("");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    health()
      .then((result) => setMailKind(result.mail))
      .catch(() => setMailKind(""));
  }, []);

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const input: AccountInput = {
        address,
        password,
        provider,
        spamMailbox: spamMailbox || undefined,
        host: host || undefined,
        autoClear,
        intervalHours,
      };
      await saveAccount(input);
      setPassword("");
      setSpamMailbox("");
      setConfirmDelete(false);
      setPreview(null);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the account.");
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    if (!account || busy) return;
    setBusy(true);
    setError(null);
    setConfirmDelete(false);
    try {
      setPreview(await clearSpam(account.id, "dry-run"));
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The check failed.");
    } finally {
      setBusy(false);
    }
  }

  async function wipe() {
    if (!account || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPreview(await clearSpam(account.id, "run"));
      setConfirmDelete(false);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The delete failed.");
    } finally {
      setBusy(false);
    }
  }

  async function changeSchedule(nextAuto: boolean, nextInterval = intervalHours) {
    if (!account) {
      setAutoClear(nextAuto);
      setIntervalHours(nextInterval);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setSchedule(account.id, nextAuto, nextInterval);
      setAutoClear(nextAuto);
      setIntervalHours(nextInterval);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the schedule.");
    } finally {
      setBusy(false);
    }
  }

  async function forget() {
    if (!account || busy) return;
    setBusy(true);
    try {
      await deleteAccount(account.id);
      setPreview(null);
      setPassword("");
      setAddress("");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove the account.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="card">
        <h2>Spam folder</h2>
        <p className="muted">Checking the API…</p>
      </section>
    );
  }

  const help = appPasswordHelp.find((topic) => topic.id === provider);

  return (
    <>
      <div className="hero">
        <p className="eyebrow">Spam</p>
        <h1>Empty the spam folder for you.</h1>
        <p className="lede">
          The server counts the spam messages first, then deletes them only after you confirm. You
          can also let it delete them on a timer.
        </p>
      </div>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      {mailKind === "demo" && (
        <p className="banner note">
          Demo mailbox is on. The counts are sample numbers and no mail server is contacted. Set
          SPAM_FAKE= in .env to use the real mailbox.
        </p>
      )}

      {!account ? (
        <section className="card">
          <h2>Connect a mailbox</h2>
          <p className="muted">
            The app needs an app password. It is encrypted on the server and never sent to the
            browser again.
          </p>
          <form onSubmit={connect}>
            <div className="fields">
              <label htmlFor="spam-address">
                Email address
                <input
                  id="spam-address"
                  type="email"
                  autoComplete="email"
                  value={address}
                  placeholder="you@gmail.com"
                  onChange={(event) => setAddress(event.target.value)}
                  required
                />
              </label>
              <label htmlFor="spam-provider">
                Mail provider
                <select
                  id="spam-provider"
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                >
                  {Object.entries(providerNames).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="spam-password">
                App password
                <input
                  id="spam-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  placeholder="abcd efgh ijkl mnop"
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              {provider === "other" && (
                <>
                  <label htmlFor="spam-host">
                    IMAP host
                    <input
                      id="spam-host"
                      type="text"
                      value={host}
                      placeholder="imap.example.com"
                      onChange={(event) => setHost(event.target.value)}
                    />
                  </label>
                  <label htmlFor="spam-mailbox">
                    Spam folder name
                    <input
                      id="spam-mailbox"
                      type="text"
                      value={spamMailbox}
                      placeholder="Junk"
                      onChange={(event) => setSpamMailbox(event.target.value)}
                    />
                  </label>
                </>
              )}
            </div>

            <label className="check">
              <input
                type="checkbox"
                checked={autoClear}
                onChange={(event) => setAutoClear(event.target.checked)}
              />
              Clear the spam folder automatically
            </label>
            <label htmlFor="spam-interval">
              How often
              <select
                id="spam-interval"
                value={intervalHours}
                disabled={!autoClear}
                onChange={(event) => setIntervalHours(Number(event.target.value))}
              >
                {INTERVAL_CHOICES.map((hours) => (
                  <option key={hours} value={hours}>
                    {intervalLabel(hours)}
                  </option>
                ))}
              </select>
            </label>

            <div className="row">
              <button type="submit" disabled={busy || !address || !password}>
                {busy ? "Saving…" : "Save and connect"}
              </button>
            </div>

            {help && (
              <p className="note-text">
                Need the app password? {help.summary}{" "}
                {help.link && (
                  <a className="link-inline" href={help.link} target="_blank" rel="noreferrer">
                    {help.linkLabel}
                  </a>
                )}
              </p>
            )}
          </form>
        </section>
      ) : (
        <>
          <section className="card">
            <div className="card-head">
              <h2>{account.address}</h2>
              <span className="muted">
                {providerNames[account.provider] ?? account.provider} · folder{" "}
                {account.spamMailbox}
              </span>
            </div>

            <div className="stats">
              <div className="stat">
                <strong>{preview ? preview.found : "—"}</strong>
                <span>In spam</span>
              </div>
              <div className="stat stat-done">
                <strong>{preview ? preview.deleted : 0}</strong>
                <span>Deleted now</span>
              </div>
              <div className="stat">
                <strong>{account.lastRunAt ? when(account.lastRunAt) : "—"}</strong>
                <span>Last run</span>
              </div>
            </div>

            {preview && <p className="note-text">{preview.detail}</p>}

            <div className="row space-between">
              <span className="muted">
                Deleting spam cannot be undone. Gmail also removes spam by itself after 30 days.
              </span>
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void check()}
                  disabled={busy}
                >
                  {busy ? "Working…" : "Check spam"}
                </button>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    disabled={busy || !preview || preview.found === 0}
                  >
                    Delete all spam
                  </button>
                ) : (
                  <>
                    <button type="button" onClick={() => void wipe()} disabled={busy}>
                      {busy ? "Deleting…" : `Yes, delete ${preview?.found ?? 0} messages`}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setConfirmDelete(false)}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
            {!preview && (
              <p className="note-text">Run a check first. The app then shows how many it will delete.</p>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Automatic cleanup</h2>
              <span className="muted">
                {account.autoClear
                  ? `On · ${intervalLabel(account.intervalHours)} · next ${when(account.nextRunAt)}`
                  : "Off"}
              </span>
            </div>

            <label className="check">
              <input
                type="checkbox"
                checked={autoClear}
                disabled={busy}
                onChange={(event) => void changeSchedule(event.target.checked)}
              />
              Delete spam on a timer
            </label>

            <label htmlFor="schedule-interval">
              How often
              <select
                id="schedule-interval"
                value={intervalHours}
                disabled={busy}
                onChange={(event) => void changeSchedule(autoClear, Number(event.target.value))}
              >
                {INTERVAL_CHOICES.map((hours) => (
                  <option key={hours} value={hours}>
                    {intervalLabel(hours)}
                  </option>
                ))}
              </select>
            </label>

            <p className="note-text">
              The timer runs while the API server is running. On Vercel, the cron job in
              `vercel.json` calls the same clear once a day. For 1, 3, 6 or 12 hours on Vercel,
              an outside timer must call `/api/cron/spam` (see the README).
            </p>
          </section>
        </>
      )}

      {runs.length > 0 && (
        <section className="card">
          <h2>Spam runs</h2>
          <table className="options">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Mode</th>
                <th scope="col">Found</th>
                <th scope="col">Deleted</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>{when(run.startedAt)}</td>
                  <td>
                    <span className={`pill pill-${run.mode === "dry-run" ? "mailto" : "http"}`}>
                      {run.mode === "scheduled" ? "Auto" : run.mode === "run" ? "Delete" : "Check"}
                    </span>
                  </td>
                  <td>{run.found}</td>
                  <td>{run.deleted}</td>
                  <td className="note">{run.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {account && (
        <section className="card">
          <h2>Saved mailbox</h2>
          <p className="muted">
            The password is stored encrypted. Remove the mailbox to delete it and its runs.
          </p>
          <div className="row space-between">
            <span className="muted">
              {providerNames[account.provider] ?? account.provider} · {account.host}:
              {account.port}
            </span>
            <button type="button" className="secondary" onClick={() => void forget()} disabled={busy}>
              Remove mailbox
            </button>
          </div>
        </section>
      )}
    </>
  );
}
