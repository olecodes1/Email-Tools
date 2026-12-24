import type { HelpTopic } from "../lib/help";
import { appPasswordHelp, howItWorksHelp } from "../lib/help";

function Topic({ topic }: { topic: HelpTopic }) {
  return (
    <article className="help-topic">
      <h3>{topic.name}</h3>
      <p className="muted">{topic.summary}</p>
      <ol>
        {topic.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {topic.link && (
        <a className="link" href={topic.link} target="_blank" rel="noreferrer">
          {topic.linkLabel ?? topic.link}
        </a>
      )}
      {topic.note && <p className="note-text">{topic.note}</p>}
    </article>
  );
}

export default function HelpPanel() {
  return (
    <>
      <section className="card">
        <h2>Connect your mailbox</h2>
        <p className="muted">
          The hosted app will use OAuth sign-in. For a local scan you can use an app password
          from your provider. These are the steps.
        </p>
        <div className="help-grid">
          {appPasswordHelp.map((topic) => (
            <Topic key={topic.id} topic={topic} />
          ))}
        </div>
      </section>

      <section className="card">
        <h2>How the tools behave</h2>
        <div className="help-grid">
          {howItWorksHelp.map((topic) => (
            <Topic key={topic.id} topic={topic} />
          ))}
        </div>
      </section>
    </>
  );
}
