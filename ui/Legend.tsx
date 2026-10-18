import type { LegendItem } from "../engine/types";

export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="legend">
      {items.map(i => <span key={i.label}><i className={i.swatch} />{i.label}</span>)}
    </div>
  );
}
