/**
 * Layout linter: pure geometry on the rectangles layoutView() produces, in both desktop and compact sizes.
 * One function per rule; each returns Problems with a path to the edge, zone or grid at fault.
 *
 * Label sizes are estimates from the CSS (11px mono edge labels, 11.5px uppercase zone labels);
 * they are deliberately a little generous so a pass here means a clean render.
 */
import { layoutView, rowsFor, SIZES, type Rect } from "../engine/layout";
import { clipLine } from "../engine/layout";
import { cellOf, type AnyDiagram, type ViewDef } from "../engine/types";
import { problem, type Problem } from "../schema/problem";

const EDGE_CHAR = 6.7, EDGE_PAD = 10, EDGE_H = 16, EDGE_LIFT = 10;
const ZONE_CHAR = 8.2, ZONE_PAD_X = 12;
const MAX_COLS = 3, MAX_ROWS = 6;
/** Edges render behind boxes, so a line that only grazes a corner is invisible: ignore the outer few pixels. */
const GRAZE = 8;

type SizeName = "desktop" | "compact";
interface Geo {
  view: ViewDef;
  size: SizeName;
  boxes: Map<string, Rect>;
  zones: Map<string, Rect>;
  /** Grid position of each cell: row, first column, last column. */
  pos: Map<string, { r: number; c0: number; c1: number }>;
  kinds: Map<string, string | undefined>;
}

// ---------- geometry ----------

const overlap = (a: Rect, b: Rect, m = 0) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
const inset = (r: Rect, m: number): Rect => ({ x: r.x + m, y: r.y + m, w: r.w - 2 * m, h: r.h - 2 * m });

/** Does segment p→q pass through rectangle r? (Liang–Barsky clipping.) */
function segmentHits(p: { x: number; y: number }, q: { x: number; y: number }, r: Rect): boolean {
  const dx = q.x - p.x, dy = q.y - p.y;
  let t0 = 0, t1 = 1;
  for (const [pk, qk] of [[-dx, p.x - r.x], [dx, r.x + r.w - p.x], [-dy, p.y - r.y], [dy, r.y + r.h - p.y]]) {
    if (pk === 0) { if (qk < 0) return false; continue; }
    const t = qk / pk;
    if (pk < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-6;
}

function labelRect(a: Rect, b: Rect, text: string): Rect {
  const [p, q] = clipLine(a, b);
  const w = text.length * EDGE_CHAR + EDGE_PAD, mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 - EDGE_LIFT;
  return { x: mx - w / 2, y: my - EDGE_H / 2, w, h: EDGE_H };
}

function zoneLabelRect(z: Rect, label: string, compact: boolean): Rect {
  const S = compact ? SIZES.compact : SIZES.normal;
  return { x: z.x + ZONE_PAD_X / 2, y: z.y, w: label.length * ZONE_CHAR + ZONE_PAD_X, h: S.label };
}

function geometry(d: AnyDiagram, view: ViewDef, compact: boolean): Geo {
  const { rects } = layoutView(view, d.nodes, compact);
  const zoneIds = new Set((view.zones ?? []).map(z => z.id));
  const boxes = new Map<string, Rect>(), zones = new Map<string, Rect>();
  for (const [id, r] of Object.entries(rects)) (zoneIds.has(id) ? zones : boxes).set(id, r);
  const pos = new Map<string, { r: number; c0: number; c1: number }>();
  const kinds = new Map<string, string | undefined>();
  rowsFor(view, compact).forEach((row, r) => row.forEach((raw, c) => {
    const cell = cellOf(raw);
    if (!cell) return;
    pos.set(cell.id, { r, c0: c, c1: c + (cell.span ?? 1) - 1 });
    kinds.set(cell.id, cell.kind ?? d.nodes[cell.node ?? cell.id]?.kind);
  }));
  return { view, size: compact ? "compact" : "desktop", boxes, zones, pos, kinds };
}

/** Every cell a zone contains, directly or through inner zones. */
function members(view: ViewDef, zoneId: string, seen = new Set<string>()): Set<string> {
  const z = view.zones?.find(x => x.id === zoneId);
  if (!z || seen.has(zoneId)) return new Set();
  seen.add(zoneId);
  const out = new Set<string>();
  for (const m of z.contains) {
    if (view.zones?.some(x => x.id === m)) members(view, m, seen).forEach(x => out.add(x));
    else out.add(m);
  }
  return out;
}

const tag = (g: Geo) => `view "${g.view.id}" (${g.size})`;

// ---------- rules ----------

/** An edge drawn through a box that is not one of its ends. */
function edgeCrossesBox(g: Geo): Problem[] {
  const out: Problem[] = [];
  g.view.edges.forEach((e, i) => {
    const a = g.boxes.get(e.from), b = g.boxes.get(e.to);
    if (!a || !b) return;
    const [p, q] = clipLine(a, b);
    for (const [id, r] of g.boxes) {
      if (id === e.from || id === e.to) continue;
      if (segmentHits(p, q, inset(r, GRAZE)))
        out.push(problem("LAYOUT_EDGE_CROSSES_BOX", `/views/${g.view.id}/edges/${i}`, `${tag(g)}: edge ${e.from} → ${e.to} is drawn through box "${id}".`, `Move "${id}" or one end so the line is clear, or show ${e.from === id || e.to === id ? "it" : `"${e.to}"`} a second time next to "${e.from}" (a cell with its own id and "node").`));
    }
  });
  return out;
}

/** A diagonal edge that skips a row. Usually clips a box or reads badly even when it doesn't. */
function diagonalSkip(g: Geo): Problem[] {
  const out: Problem[] = [];
  g.view.edges.forEach((e, i) => {
    const a = g.pos.get(e.from), b = g.pos.get(e.to);
    if (!a || !b) return;
    const sameCol = a.c0 <= b.c1 && b.c0 <= a.c1;
    if (Math.abs(a.r - b.r) > 1 && !sameCol)
      out.push(problem("LAYOUT_DIAGONAL_SKIP", `/views/${g.view.id}/edges/${i}`, `${tag(g)}: diagonal edge ${e.from} → ${e.to} spans ${Math.abs(a.r - b.r)} rows.`, "Keep diagonal edges between adjacent rows: move one end, or put them in the same column.", "warn"));
  });
  return out;
}

/** An edge label that covers a box: usually a label on a short edge between neighbouring cells. */
function labelOverlapsBox(g: Geo): Problem[] {
  const out: Problem[] = [];
  g.view.edges.forEach((e, i) => {
    const a = g.boxes.get(e.from), b = g.boxes.get(e.to);
    if (!a || !b || !e.label || e.hidden) return;
    const lr = labelRect(a, b, e.label);
    const hit = [...g.boxes].find(([, r]) => overlap(lr, r, 1));
    if (hit) out.push(problem("LAYOUT_LABEL_OVERLAPS_BOX", `/views/${g.view.id}/edges/${i}/label`, `${tag(g)}: label "${e.label}" on ${e.from} → ${e.to} overlaps box "${hit[0]}" (the edge is too short for it).`, "Remove the label and say it in the step text, or shorten it."));
  });
  return out;
}

/** Two edge labels on top of each other. */
function labelCollision(g: Geo): Problem[] {
  const out: Problem[] = [];
  const labels = g.view.edges.map((e, i) => {
    const a = g.boxes.get(e.from), b = g.boxes.get(e.to);
    return a && b && e.label && !e.hidden ? { i, e, r: labelRect(a, b, e.label) } : null;
  }).filter(x => !!x);
  for (let x = 0; x < labels.length; x++) for (let y = x + 1; y < labels.length; y++) {
    const A = labels[x]!, B = labels[y]!;
    if (overlap(A.r, B.r)) out.push(problem("LAYOUT_LABEL_COLLISION", `/views/${g.view.id}/edges/${B.i}/label`, `${tag(g)}: labels "${A.e.label}" (${A.e.from} → ${A.e.to}) and "${B.e.label}" (${B.e.from} → ${B.e.to}) overlap.`, "Label only one of the two edges, and say the other in the step text."));
  }
  return out;
}

/** An edge label over a zone's title. */
function labelOverZoneTitle(g: Geo): Problem[] {
  const out: Problem[] = [];
  g.view.edges.forEach((e, i) => {
    const a = g.boxes.get(e.from), b = g.boxes.get(e.to);
    if (!a || !b || !e.label || e.hidden) return;
    const lr = labelRect(a, b, e.label);
    for (const z of g.view.zones ?? []) {
      const zr = g.zones.get(z.id);
      if (zr && overlap(lr, zoneLabelRect(zr, z.label, g.size === "compact"), 1))
        out.push(problem("LAYOUT_LABEL_OVER_ZONE_TITLE", `/views/${g.view.id}/edges/${i}/label`, `${tag(g)}: label "${e.label}" on ${e.from} → ${e.to} sits on the title of zone "${z.id}".`, "Remove or shorten the label, or move a box so the edge crosses the zone border away from its title.", "warn"));
    }
  });
  return out;
}

/** A box that a zone's rectangle covers without the zone containing it. External boxes must sit outside every zone. */
function zoneCoversBox(g: Geo): Problem[] {
  const out: Problem[] = [];
  for (const z of g.view.zones ?? []) {
    const zr = g.zones.get(z.id);
    if (!zr) continue;
    const inside = members(g.view, z.id);
    for (const [id, r] of g.boxes) {
      if (inside.has(id) || !overlap(zr, r, 1)) continue;
      const ext = g.kinds.get(id) === "external";
      out.push(problem(ext ? "LAYOUT_EXTERNAL_IN_ZONE" : "LAYOUT_ZONE_COVERS_BOX", `/views/${g.view.id}/zones/${z.id}`,
        `${tag(g)}: zone "${z.id}" (${z.label}) covers ${ext ? "external " : ""}box "${id}", which it does not contain.`,
        ext ? `Move "${id}" outside the zone's rectangle (a zone spans every row and column between its members).`
          : `Add "${id}" to the zone's contains if it belongs there; otherwise move it out of the zone's rectangle.`));
    }
  }
  return out;
}

/** Zones whose borders overlap, where neither contains the other. Nested zones need room between their borders. */
function zonesOverlap(g: Geo): Problem[] {
  const out: Problem[] = [];
  const zs = g.view.zones ?? [];
  const within = (inner: string, outer: string): boolean => {
    const o = zs.find(z => z.id === outer);
    return !!o && (o.contains.includes(inner) || o.contains.some(m => within(inner, m)));
  };
  for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) {
    const a = zs[i], b = zs[j];
    if (within(a.id, b.id) || within(b.id, a.id)) continue;
    const ra = g.zones.get(a.id), rb = g.zones.get(b.id);
    if (ra && rb && overlap(ra, rb))
      out.push(problem("LAYOUT_ZONES_OVERLAP", `/views/${g.view.id}/zones/${b.id}`, `${tag(g)}: zones "${a.id}" and "${b.id}" overlap.`, "Leave an empty row or column between them, or nest one inside the other (inner zone listed first)."));
  }
  return out;
}

/** Grid size: 3 columns × 6 rows fill a laptop canvas; wider grids need a phone layout. */
function gridSize(d: AnyDiagram, view: ViewDef): Problem[] {
  const out: Problem[] = [];
  const cols = (rows: ViewDef["rows"]) => Math.max(...rows.map(r => r.reduce((n, c) => n + (cellOf(c)?.span ?? 1), 0)));
  const c = cols(view.rows);
  if (c > MAX_COLS && !view.compactRows) out.push(problem("LAYOUT_GRID_TOO_WIDE", `/views/${view.id}/rows`, `View "${view.id}" has ${c} columns and no compactRows, so it is unreadable on a phone.`, `Add compactRows with at most ${MAX_COLS} columns, or rearrange to ${MAX_COLS} columns.`));
  if (view.compactRows && cols(view.compactRows) > MAX_COLS) out.push(problem("LAYOUT_GRID_TOO_WIDE", `/views/${view.id}/compactRows`, `compactRows of view "${view.id}" has ${cols(view.compactRows)} columns.`, `Use at most ${MAX_COLS} columns in compactRows.`));
  if (view.rows.length > MAX_ROWS) out.push(problem("LAYOUT_GRID_TOO_TALL", `/views/${view.id}/rows`, `View "${view.id}" has ${view.rows.length} rows.`, `Aim for at most ${MAX_ROWS} rows: split the view, or drill down from a box.`, "warn"));
  if (view.compactRows) {
    const compactIds = new Set(view.compactRows.flat().map(cellOf).filter(Boolean).map(c => c!.id));
    for (const cell of view.rows.flat().map(cellOf)) if (cell && !compactIds.has(cell.id))
      out.push(problem("LAYOUT_COMPACT_MISSING_CELL", `/views/${view.id}/compactRows`, `Box "${cell.id}" is in rows but not in compactRows, so it disappears on phones.`, `Add "${cell.id}" to compactRows.`, "warn"));
  }
  void d;
  return out;
}

const GEO_RULES = [edgeCrossesBox, diagonalSkip, labelOverlapsBox, labelCollision, labelOverZoneTitle, zoneCoversBox, zonesOverlap];

export function lintDiagram(d: AnyDiagram): Problem[] {
  const out: Problem[] = [];
  for (const view of d.views) {
    out.push(...gridSize(d, view));
    const seen = new Map<string, Problem>();
    for (const compact of [false, true]) {
      const g = geometry(d, view, compact);
      for (const rule of GEO_RULES) for (const p of rule(g)) {
        // The same fault in both sizes is reported once, with both sizes named.
        const key = p.code + p.path + p.message.replace(/ \((desktop|compact)\)/, "");
        const first = seen.get(key);
        if (first) { first.message = first.message.replace("(desktop)", "(desktop and compact)"); continue; }
        seen.set(key, p);
        out.push(p);
      }
    }
  }
  const ignore = d.lintIgnore ?? [];
  return out.filter(p => !ignore.some(i => i.code === p.code && (!i.path || p.path === i.path || p.path.startsWith(i.path + "/"))));
}
