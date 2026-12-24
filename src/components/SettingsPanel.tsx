import type { Settings } from "../lib/storage";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
}

export default function SettingsPanel({ settings, onChange }: Props) {
  const update = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });

  return (
    <section className="card">
      <h2>Settings</h2>
      <p className="muted">These limits keep a scan fast and keep the sender servers happy.</p>

      <div className="fields">
        <label htmlFor="days">
          Days to scan
          <input
            id="days"
            type="number"
            min={7}
            max={1095}
            value={settings.days}
            onChange={(event) => update({ days: Number(event.target.value) || 7 })}
          />
        </label>
        <label htmlFor="max-messages">
          Max messages per scan
          <input
            id="max-messages"
            type="number"
            min={50}
            max={2000}
            step={50}
            value={settings.maxMessages}
            onChange={(event) => update({ maxMessages: Number(event.target.value) || 50 })}
          />
        </label>
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={settings.requireConfirm}
          onChange={(event) => update({ requireConfirm: event.target.checked })}
        />
        Always show the confirm step before an action
      </label>
      <p className="muted">
        Keep this on. A preview before every unsubscribe protects you from a wrong click.
      </p>
    </section>
  );
}
