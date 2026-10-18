import { cellOf, type AnyDiagram, type NodeKind } from "../engine/types";

const KIND_LABEL: Record<NodeKind, string> = {
  component: "Component", existing: "Existing, unchanged", changed: "Existing, changed",
  new: "New", external: "Outside this view", removed: "Moved out", planned: "Later phase"
};

interface Props {
  diagram: AnyDiagram;
  viewId: string;
  selected: string | null;
  onOpenView: (viewId: string) => void;
}

/** Shows what the selected box does, or a hint when nothing is selected. */
export function DetailPanel({ diagram, viewId, selected, onOpenView }: Props) {
  const view = diagram.views.find(v => v.id === viewId)!;
  const cell = view.rows.flat().map(cellOf).find(c => c?.id === selected);
  const def = cell ? diagram.nodes[cell.node ?? cell.id] : undefined;

  if (!def) {
    return (
      <section className="panel detail">
        <h2>{view.title}</h2>
        {view.description && <p className="muted">{view.description}</p>}
        <p className="muted small">Select any box to see what it does.</p>
      </section>
    );
  }
  const kind = def.kind ?? "component";
  return (
    <section className="panel detail">
      {kind !== "component" && <div><span className={`badge b-${kind}`}>{KIND_LABEL[kind]}</span></div>}
      <h2>{def.name}</h2>
      {def.details?.runs && <p className="muted">{def.details.runs}</p>}
      {def.details?.does && <ul>{def.details.does.map(d => <li key={d}>{d}</li>)}</ul>}
      {def.details?.ref && <span className="mono muted small">Ref: {def.details.ref}</span>}
      {def.drill && <div><button className="btn" type="button" onClick={() => onOpenView(def.drill!)}>Open {def.name} components</button></div>}
    </section>
  );
}
