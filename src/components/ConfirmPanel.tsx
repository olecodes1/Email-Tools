import type { UnsubscribeOption } from "../lib/emailTools";

interface Props {
  address: string;
  options: UnsubscribeOption[];
  mode: "dry-run" | "run";
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
}

export default function ConfirmPanel({ address, options, mode, onConfirm, onCancel, busy }: Props) {
  const senders = new Set(options.map((option) => option.sender)).size;
  const links = options.filter((option) => option.type === "http").length;
  const emails = options.filter((option) => option.type === "mailto").length;
  const oneClick = options.filter((option) => option.oneClick).length;

  return (
    <section className="card confirm" aria-labelledby="confirm-title">
      <h2 id="confirm-title">{mode === "run" ? "Confirm and send" : "Confirm the preview"}</h2>
      {mode === "run" ? (
        <p>
          You are about to send <strong>{options.length} unsubscribe requests</strong> to{" "}
          <strong>{senders} senders</strong> for {address}. {links} use a link
          {oneClick > 0 ? ` (${oneClick} one-click)` : ""} and {emails} use email.
        </p>
      ) : (
        <p>
          This is a dry run. The app will show what it would do for{" "}
          <strong>{options.length} options</strong> at <strong>{senders} senders</strong>. Nothing
          is sent.
        </p>
      )}
      <p className="muted">
        Unsubscribing cannot be undone. Some senders take a few days to stop. Body links stay in
        your own hands.
      </p>
      <div className="row">
        <button onClick={onConfirm} disabled={busy}>
          {busy ? "Running…" : mode === "run" ? "Yes, unsubscribe" : "Run the preview"}
        </button>
        <button className="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </section>
  );
}
