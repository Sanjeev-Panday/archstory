import { diagrams, project } from "./registry";
import type { AnyDiagram } from "../engine/types";

/** Diagrams grouped by their `group`, in registry order. Diagrams without a group go under "Diagrams". */
function grouped(): [string, AnyDiagram[]][] {
  const out = new Map<string, AnyDiagram[]>();
  for (const d of diagrams) {
    const g = d.group ?? "Diagrams";
    out.set(g, [...(out.get(g) ?? []), d]);
  }
  return [...out.entries()];
}

/** Index page listing every diagram. */
export function Home() {
  return (
    <div className="page">
      <header className="top">
        {project.eyebrow && <span className="eyebrow">{project.eyebrow}</span>}
        <h1>{project.title}</h1>
        <p className="lede">{project.description ?? "Interactive, step-by-step views of the design. Each diagram explains what happens, where, and why."}</p>
      </header>
      {diagrams.length === 0 && <p className="muted">No diagrams yet. Add one under <span className="mono">diagrams/</span>.</p>}
      {grouped().map(([group, list]) => (
        <section key={group} className="home-group">
          <h2>{group}</h2>
          <div className="cards">
            {list.map(d => (
              <a key={d.id} className="panel card-link" href={`#/${d.id}`}>
                {d.eyebrow && <span className="eyebrow">{d.eyebrow}</span>}
                <h2>{d.title}</h2>
                <p className="muted">{d.description}</p>
                <span className="mono muted small">{d.stories.length} {d.storiesLabel === "Trace a flow" ? "flows" : "scenarios"} · {d.views.length} {d.views.length === 1 ? "view" : "views"}</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
