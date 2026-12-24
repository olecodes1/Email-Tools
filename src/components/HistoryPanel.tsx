import type { HistoryEntry } from "../lib/storage";

interface Props {
  entries: HistoryEntry[];
  onClear: () => void;
}

export default function HistoryPanel({ entries, onClear }: Props) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>History</h2>
        {entries.length > 0 && (
          <button className="secondary small" onClick={onClear}>
            Clear history
          </button>
        )}
      </div>
      <p className="muted">
        Stored on this device only: senders, links and results. No message bodies.
      </p>

      {entries.length === 0 ? (
        <p className="empty">No runs yet. Scan an inbox to start.</p>
      ) : (
        <ul className="history">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className={`pill pill-${entry.kind}`}>
                {entry.kind === "scan" ? "Scan" : entry.mode === "run" ? "Unsubscribe" : "Preview"}
              </span>
              <div className="history-main">
                <strong>{entry.address}</strong>
                <span className="muted">
                  {new Date(entry.at).toLocaleString()} ·{" "}
                  {entry.kind === "scan"
                    ? `${entry.messagesScanned} messages, ${entry.sendersFound} senders, ${entry.optionsFound} options`
                    : `${entry.done} done, ${entry.failed} failed of ${entry.total}`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
