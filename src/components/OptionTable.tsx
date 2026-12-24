import type { OptionType, UnsubscribeOption } from "../lib/emailTools";
import { shorten, suspiciousReason } from "../lib/emailTools";

export type Filter = "all" | OptionType;

interface Props {
  options: UnsubscribeOption[];
  selected: Set<string>;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
}

const typeLabel: Record<OptionType, string> = {
  http: "Link",
  mailto: "Email",
  body: "Page link",
};

export default function OptionTable({
  options,
  selected,
  filter,
  onFilter,
  onToggle,
  onToggleAll,
}: Props) {
  const visible = filter === "all" ? options : options.filter((option) => option.type === filter);
  const selectable = visible.filter((option) => option.type !== "body");
  const allSelected = selectable.length > 0 && selectable.every((option) => selected.has(option.id));

  return (
    <>
      <div className="row space-between">
        <div className="chips" role="group" aria-label="Filter by option type">
          {(["all", "http", "mailto", "body"] as Filter[]).map((value) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "chip active" : "chip"}
              aria-pressed={filter === value}
              onClick={() => onFilter(value)}
            >
              {value === "all" ? `All (${options.length})` : `${typeLabel[value]} (${options.filter((o) => o.type === value).length})`}
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={allSelected}
            disabled={selectable.length === 0}
            onChange={(event) => onToggleAll(event.target.checked)}
          />
          Select all
        </label>
      </div>

      <table className="options">
        <thead>
          <tr>
            <th scope="col" className="col-check" aria-label="Select" />
            <th scope="col">Sender</th>
            <th scope="col">Type</th>
            <th scope="col">Target</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((option) => {
            const spam = suspiciousReason(option.sender);
            return (
              <tr key={option.id} className={spam ? "row-warn" : undefined}>
                <td className="col-check">
                  <input
                    type="checkbox"
                    checked={selected.has(option.id)}
                    disabled={option.type === "body" || Boolean(spam)}
                    onChange={() => onToggle(option.id)}
                    aria-label={`Select ${option.sender}`}
                  />
                </td>
                <td>
                  <span className="sender">{option.sender}</span>
                </td>
                <td>
                  <span className={`pill pill-${option.type}`}>{typeLabel[option.type]}</span>
                </td>
                <td className="target" title={option.target}>
                  {shorten(option.target)}
                </td>
                <td className="note">
                  {spam ?? option.note ?? (option.oneClick ? "One-click ready" : "—")}
                </td>
              </tr>
            );
          })}
          {visible.length === 0 && (
            <tr>
              <td colSpan={5} className="empty">
                No options of this type in this scan.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
