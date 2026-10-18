/**
 * Stable, compact JSON for diagram files: anything that fits on one line stays on one line,
 * so grids read as grids and small actions stay one per line. Keeps diffs small and readable.
 */
const WIDTH = 120;

export function formatJson(value: unknown): string {
  return fmt(value, "") + "\n";
}

function fmt(v: unknown, indent: string): string {
  if (v === undefined) return "null";
  const flat = JSON.stringify(v);
  if (v === null || typeof v !== "object" || indent.length + flat.length <= WIDTH && !hasDeepObjects(v)) return flatten(v);
  const inner = indent + "  ";
  if (Array.isArray(v)) {
    return `[\n${v.map(x => inner + fmt(x, inner)).join(",\n")}\n${indent}]`;
  }
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
  return `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${fmt(x, inner)}`).join(",\n")}\n${indent}}`;
}

/** One line with a space after separators, e.g. { "a": 1, "b": [1, 2] }. */
function flatten(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(flatten).join(", ")}]`;
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
  return entries.length ? `{ ${entries.map(([k, x]) => `${JSON.stringify(k)}: ${flatten(x)}`).join(", ")} }` : "{}";
}

/** Objects nested two levels deep read better expanded, even when short. */
function hasDeepObjects(v: object): boolean {
  const kids = Object.values(v).filter(x => x && typeof x === "object");
  return kids.some(k => Object.values(k as object).some(x => x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length > 2));
}
