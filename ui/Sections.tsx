import type { AnyDiagram } from "../engine/types";

interface Props { diagram: AnyDiagram; onLink: (story: string, step: number) => void }

/** Decision lists, open items and similar reference sections below the diagram. */
export function Sections({ diagram, onLink }: Props) {
  if (!diagram.sections?.length) return null;
  return (
    <div className="sections">
      {diagram.sections.map(sec => (
        <section key={sec.id} className="panel section">
          <h2>{sec.title}</h2>
          {sec.description && <p className="muted">{sec.description}</p>}
          <div className="items">
            {sec.items.map((item, i) => (
              <div key={`${i}:${item.title}`} className="item">
                <div className="item-text">
                  {item.badge && <span className={`badge b-${item.badgeKind ?? "component"}`}>{item.badge}</span>}
                  <h3>{item.title}</h3>
                  <p className="muted">{item.text}</p>
                </div>
                {item.link && (
                  <button type="button" className="btn see" onClick={() => onLink(item.link!.story, item.link!.step)}>See it</button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
