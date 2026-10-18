/**
 * The built-in live state for JSON diagrams, built from a diagram's `state` block:
 *  - facts: status chips above the canvas; boxes shown down or warning; alerts in the step card
 *  - table: an optional live table under the canvas whose rows change as the story plays
 * Steps change it with state actions (fact, down, up, warnOn, warnOff, alert, clearAlerts, addRow, setCell, removeRow).
 */
import type { Fact, StateAction, StateDoc, SubBinding, TableDef, TableRow } from "../../schema";
import type { StateModel } from "../types";

export interface LiveState {
  facts: Fact[];
  /** Node ids shown as unavailable. */
  down: string[];
  /** Node ids shown with a warning colour. */
  warn: string[];
  alerts: { level: "warn" | "crit"; text: string }[];
  rows: TableRow[];
}

/** Read a fact's value, e.g. for a box's second line. */
export function factValue(s: LiveState | undefined, label: string, fallback = ""): string {
  return s?.facts?.find(f => f.label === label)?.value ?? fallback;
}

/** Turn a JSON sub binding into the box's second-line function. */
export function bindSub(b: SubBinding): (s: LiveState) => string {
  return s => {
    const v = factValue(s, b.fact, b.fallback ?? "");
    const shown = b.cases ? b.cases[v] ?? b.otherwise ?? v : v;
    return b.template ? b.template.replace("{value}", shown) : shown;
  };
}

function FactsStrip({ state }: { state: LiveState }) {
  if (!state.facts.length) return null;
  return (
    <div className="strip">
      {state.facts.map(f => (
        <span key={f.label} className="strip-grp">
          <span className="strip-label">{f.label}</span>
          <span className={`chip c-${f.tone}`}>{f.value}</span>
        </span>
      ))}
    </div>
  );
}

function TablePanel({ table, rows }: { table: TableDef; rows: TableRow[] }) {
  const counted = table.columns.filter(c => c.count && c.tones);
  return (
    <section className="panel state-panel">
      <h2>{table.title}</h2>
      {counted.map(c => (
        <div key={c.key} className="counters" aria-label={`${c.label} counts`}>
          {Object.entries(c.tones!).map(([value, tone]) => (
            <span key={value} className={`chip c-${tone}`}>{value} {rows.filter(r => r.values[c.key] === value).length}</span>
          ))}
        </div>
      ))}
      {rows.length === 0 ? (
        <p className="muted small">{table.empty ?? "No rows yet."}</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead><tr>{table.columns.map(c => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  {table.columns.map(c => {
                    const v = r.values[c.key] ?? "";
                    const tone = c.tones?.[v];
                    return <td key={c.key} className={c.mono ? "mono" : undefined}>{tone ? <span className={`chip c-${tone}`}>{v}</span> : v}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Build the live state model for a diagram. A story's init overrides facts by label and sets the starting rows. */
export function liveModel(doc: StateDoc): StateModel<LiveState, StateAction> {
  const defaults = doc.facts ?? [];
  const table = doc.table;
  return {
    initial(init = {}) {
      const facts = defaults.map(f => ({ ...f }));
      for (const f of init.facts ?? []) {
        const i = facts.findIndex(x => x.label === f.label);
        if (i >= 0) facts[i] = { ...f }; else facts.push({ ...f });
      }
      return {
        facts,
        down: [...(init.down ?? [])],
        warn: [...(init.warn ?? [])],
        alerts: (init.alerts ?? []).map(a => ({ ...a })),
        rows: (init.rows ?? []).map(r => ({ id: r.id, values: { ...r.values } }))
      };
    },
    reduce(s, a) {
      switch (a.type) {
        case "fact": {
          const i = s.facts.findIndex(f => f.label === a.label);
          const next = { label: a.label, value: a.value, tone: a.tone };
          return { ...s, facts: i >= 0 ? s.facts.map((f, j) => (j === i ? next : f)) : [...s.facts, next] };
        }
        case "down": return s.down.includes(a.node) ? s : { ...s, down: [...s.down, a.node] };
        case "up": return { ...s, down: s.down.filter(d => d !== a.node) };
        case "warnOn": return s.warn.includes(a.node) ? s : { ...s, warn: [...s.warn, a.node] };
        case "warnOff": return { ...s, warn: s.warn.filter(d => d !== a.node) };
        case "alert": return { ...s, alerts: [...s.alerts, { level: a.level, text: a.text }] };
        case "clearAlerts": return { ...s, alerts: [] };
        case "addRow": return { ...s, rows: [...s.rows, { id: a.id, values: { ...a.values } }] };
        case "setCell": return { ...s, rows: s.rows.map(r => (r.id === a.row ? { ...r, values: { ...r.values, [a.column]: a.value } } : r)) };
        case "removeRow": return { ...s, rows: s.rows.filter(r => r.id !== a.row) };
      }
    },
    nodeStatus(s, id) {
      if (s.down.includes(id)) return "down";
      if (s.warn.includes(id)) return "warn";
      return undefined;
    },
    alerts: s => s.alerts,
    Strip: FactsStrip,
    Panel: table ? ({ state }) => <TablePanel table={table} rows={state.rows} /> : undefined
  };
}
