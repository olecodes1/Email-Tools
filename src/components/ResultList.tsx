import type { ActionRun } from "../lib/emailTools";
import { shorten, summarise } from "../lib/emailTools";

interface Props {
  run: ActionRun;
  onNewCheck: () => void;
  onBack: () => void;
}

const labels = {
  done: "Done",
  failed: "Failed",
  "needs-review": "Needs review",
  skipped: "Not sent",
} as const;

export default function ResultList({ run, onNewCheck, onBack }: Props) {
  const summary = summarise(run);

  return (
    <section className="card" aria-labelledby="results-title">
      <div className="card-head">
        <h2 id="results-title">{run.mode === "run" ? "Results" : "Preview result"}</h2>
        <span className="muted">{new Date(run.startedAt).toLocaleString()}</span>
      </div>

      <div className="stats">
        <div className="stat stat-done">
          <strong>{summary.done}</strong>
          <span>done</span>
        </div>
        <div className="stat stat-failed">
          <strong>{summary.failed}</strong>
          <span>failed</span>
        </div>
        <div className="stat stat-review">
          <strong>{summary.review}</strong>
          <span>need review</span>
        </div>
        <div className="stat stat-skipped">
          <strong>{summary.skipped}</strong>
          <span>not sent</span>
        </div>
      </div>

      <ul className="results">
        {run.results.map((result) => (
          <li key={result.id} className={`status-${result.status}`}>
            <div className="result-head">
              <strong>{result.sender}</strong>
              <span className={`pill pill-${result.status}`}>{labels[result.status]}</span>
            </div>
            <span className="muted">{shorten(result.target, 80)}</span>
            <span>{result.detail}</span>
          </li>
        ))}
      </ul>

      <div className="row">
        <button className="secondary" onClick={onBack}>
          Back to list
        </button>
        <button onClick={onNewCheck}>New check</button>
      </div>
    </section>
  );
}
