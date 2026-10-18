import type { Player } from "../engine/usePlayer";
import type { AnyDiagram, StepDef } from "../engine/types";

interface Props { diagram: AnyDiagram; player: Player }

/** The narration card: where, what, why, and playback controls. */
export function StepPanel({ diagram, player }: Props) {
  const { story, index, step, playing, speed } = player;
  const view = diagram.views.find(v => v.id === player.view);
  const where = [...new Set([...player.focus]
    .map(id => {
      const cell = view?.rows.flat().find(c => c && (typeof c === "string" ? c === id : c.id === id));
      const nodeId = cell && typeof cell !== "string" ? cell.node ?? cell.id : id;
      const label = cell && typeof cell !== "string" && cell.label ? cell.label.replace("\n", " ") : diagram.nodes[nodeId]?.name;
      return label;
    })
    .filter(Boolean))];
  const last = story.steps.length - 1;
  const why = whyView(step);

  return (
    <section className="panel step-card" aria-live="polite">
      <div className="step-meta">
        <span className="mono muted">Step {index + 1} of {story.steps.length}</span>
        {diagram.views.length > 1 && view && <span className="chip c-muted">{view.title}</span>}
        {where.map(w => <span key={w} className="where">{w}</span>)}
      </div>
      <h2>{step.title}</h2>
      <p>{step.text}</p>
      {why && (
        <div className="why">
          <span className="why-k">Why this design</span>
          {why.badge && <span className={`chip ${why.badge.tone}`} title={why.badge.title}>{why.badge.label}</span>}
          {why.text && <p>{why.text}</p>}
          {why.ref && <span className="mono muted small">Ref: {why.ref}</span>}
        </div>
      )}
      {!why && step.ref && <span className="mono muted small">Ref: {step.ref}</span>}
      {player.alerts.length > 0 && (
        <div className="alerts">
          {player.alerts.map((a, i) => (
            <div key={i} className={`alert ${a.level}`}><b>{a.level === "crit" ? "Critical" : "Warning"}</b><span>{a.text}</span></div>
          ))}
        </div>
      )}
      <div className="dots" aria-label="Steps">
        {story.steps.map((s, k) => (
          <button key={k} type="button" className={`dot${k < index ? " done" : ""}${k === index ? " cur" : ""}`}
            onClick={() => player.goTo(k)} aria-label={`Step ${k + 1}: ${s.title}`} title={s.title}>{k + 1}</button>
        ))}
      </div>
      <div className="controls dock">
        <button className="btn" type="button" onClick={() => player.goTo(index - 1)} disabled={index === 0}>Back</button>
        <button className="btn primary" type="button" onClick={player.togglePlay}>{playing ? "Pause" : "Play"}</button>
        <button className="btn" type="button" onClick={() => player.goTo(index + 1)} disabled={index === last}>Next</button>
        <button className="btn" type="button" onClick={player.replay} title="Replay this step">Replay</button>
        <span className="count mono">{index + 1} / {story.steps.length}</span>
        <select className="speed" aria-label="Animation speed" value={speed} onChange={e => player.setSpeed(parseFloat(e.target.value))}>
          <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
        </select>
      </div>
    </section>
  );
}

/** What the why box shows. Unconfirmed reasons get a badge so readers can tell them from sourced ones. */
function whyView(step: StepDef<unknown>) {
  const w = step.why;
  if (!w) return null;
  const ref = ("ref" in w ? w.ref : undefined) ?? step.ref;
  switch (w.provenance) {
    case "inferred":
      return { text: w.text, ref, badge: w.accepted ? null : { label: "Inferred", tone: "c-warn", title: `Not stated in the source. Basis: ${w.basis}` } };
    case "missing":
      return { text: w.text ?? w.question, ref, badge: { label: "Open question", tone: "c-crit", title: w.question } };
    default:
      return { text: w.text, ref, badge: null };
  }
}
