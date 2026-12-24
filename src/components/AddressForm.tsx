import { type DomainReport, isValidEmail } from "../lib/emailTools";

interface Props {
  address: string;
  onAddress: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  report: DomainReport | null;
  days: number;
  maxMessages: number;
}

export default function AddressForm({
  address,
  onAddress,
  onSubmit,
  busy,
  report,
  days,
  maxMessages,
}: Props) {
  const valid = isValidEmail(address);
  const showError = address.length > 0 && !valid;

  return (
    <section className="card">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor="email">Email address</label>
        <div className="row">
          <input
            id="address"
            type="email"
            autoComplete="email"
            value={address}
            placeholder="you@example.com"
            onChange={(event) => onAddress(event.target.value)}
            disabled={busy}
            aria-invalid={showError}
            aria-describedby="address-help"
          />
          <button type="submit" disabled={!valid || busy}>
            {busy ? "Scanning…" : "Scan inbox"}
          </button>
        </div>
        <p id="address-help" className={showError ? "error" : "muted"}>
          {showError
            ? "Enter a valid address, for example you@example.com."
            : `Scans the last ${days} days, up to ${maxMessages} messages. Nothing is sent until you confirm.`}
        </p>
      </form>

      {report && (
        <dl className="domain-report">
          <div>
            <dt>Domain</dt>
            <dd>{report.domain}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>
              <span className={`pill pill-${report.kind}`}>
                {report.kind === "provider"
                  ? "Mail provider"
                  : report.kind === "custom"
                    ? "Custom domain"
                    : report.kind === "disposable"
                      ? "Temporary inbox"
                      : "Suspicious domain"}
              </span>
            </dd>
          </div>
          <div>
            <dt>Plus alias</dt>
            <dd>{report.plusAlias ? "Yes" : "No"}</dd>
          </div>
          <div className="wide">
            <dt>Note</dt>
            <dd>{report.note}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
