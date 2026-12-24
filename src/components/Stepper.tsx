const STEPS = ["Address", "Review", "Confirm", "Results"] as const;

export type Step = (typeof STEPS)[number];

export default function Stepper({ step }: { step: Step }) {
  const index = STEPS.indexOf(step);
  return (
    <ol className="stepper" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li
          key={label}
          className={i === index ? "active" : i < index ? "complete" : undefined}
          aria-current={i === index ? "step" : undefined}
        >
          <span className="dot">{i < index ? "✓" : i + 1}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
