/**
 * Turns a view's grid into positioned React Flow nodes and edges.
 * Zones are computed as boxes around their members, so moving a node in the
 * grid automatically resizes the zones around it.
 */
import { MarkerType, type Edge, type Node } from "@xyflow/react";
import { cellOf, type Cell, type NodeDef, type NodeKind, type ViewDef } from "./types";

export const SIZES = {
  normal: { w: 200, h: 76, cw: 250, ch: 136, pad: 14, label: 24 },
  compact: { w: 150, h: 66, cw: 168, ch: 116, pad: 10, label: 22 }
} as const;

export interface Rect { x: number; y: number; w: number; h: number }

export interface BoxData extends Record<string, unknown> {
  cellId: string;
  nodeId: string;
  label?: string;
  kind?: NodeKind;
}
export interface ZoneData extends Record<string, unknown> {
  label: string;
  inner: boolean;
}
export interface EdgeData extends Record<string, unknown> {
  label?: string;
  wan?: boolean;
  hidden?: boolean;
}

export function rowsFor(view: ViewDef, compact: boolean): Cell[][] {
  return compact && view.compactRows ? view.compactRows : view.rows;
}

export function layoutView(view: ViewDef, catalogue: Record<string, NodeDef<unknown>>, compact: boolean) {
  const S = compact ? SIZES.compact : SIZES.normal;
  const rects: Record<string, Rect> = {};
  const boxes: Node<BoxData>[] = [];

  rowsFor(view, compact).forEach((row, ri) =>
    row.forEach((raw, ci) => {
      const c = cellOf(raw);
      if (!c) return;
      const span = c.span ?? 1;
      const w = S.w + (span - 1) * S.cw;
      const r = { x: ci * S.cw + (S.cw - S.w) / 2, y: ri * S.ch, w, h: S.h };
      rects[c.id] = r;
      const nodeId = c.node ?? c.id;
      if (!catalogue[nodeId]) throw new Error(`View "${view.id}": no node "${nodeId}" in the catalogue`);
      boxes.push({
        id: c.id, type: "box", position: { x: r.x, y: r.y },
        data: { cellId: c.id, nodeId, label: c.label, kind: c.kind },
        style: { width: r.w, height: r.h }, width: r.w, height: r.h,
        draggable: false, selectable: true, connectable: false
      });
    })
  );

  const zones: Node<ZoneData>[] = [];
  for (const z of view.zones ?? []) {
    const members = z.contains.map(id => rects[id]).filter(Boolean);
    if (!members.length) continue;
    const x1 = Math.min(...members.map(m => m.x)) - S.pad;
    const y1 = Math.min(...members.map(m => m.y)) - S.pad - S.label;
    const x2 = Math.max(...members.map(m => m.x + m.w)) + S.pad;
    const y2 = Math.max(...members.map(m => m.y + m.h)) + S.pad;
    const r = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    rects[z.id] = r;
    zones.push({
      id: "zone:" + z.id, type: "zone", position: { x: r.x, y: r.y },
      data: { label: z.label, inner: !!z.inner },
      style: { width: r.w, height: r.h }, width: r.w, height: r.h,
      draggable: false, selectable: false, connectable: false, zIndex: -1
    });
  }
  // Larger zones first so inner zones paint on top.
  zones.sort((a, b) => (b.width! * b.height!) - (a.width! * a.height!));

  const edges: Edge<EdgeData>[] = view.edges.map((e, i) => ({
    id: `${view.id}:${i}:${e.from}-${e.to}`,
    source: e.from, target: e.to, type: "floating",
    data: { label: e.label, wan: e.style === "wan", hidden: e.hidden },
    markerEnd: view.arrows ? { type: MarkerType.ArrowClosed, width: 16, height: 16 } : undefined,
    selectable: false, focusable: false
  }));

  return { nodes: [...zones, ...boxes] as Node[], edges: edges as Edge[], rects };
}

/** Straight line between two rectangles, clipped to their borders. */
export function clipLine(a: Rect, b: Rect): [{ x: number; y: number }, { x: number; y: number }] {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = cb.x - ca.x, dy = cb.y - ca.y;
  const t = (r: Rect) => Math.min(dx ? (r.w / 2) / Math.abs(dx) : Infinity, dy ? (r.h / 2) / Math.abs(dy) : Infinity);
  const ta = t(a), tb = t(b);
  return [{ x: ca.x + dx * ta, y: ca.y + dy * ta }, { x: cb.x - dx * tb, y: cb.y - dy * tb }];
}
