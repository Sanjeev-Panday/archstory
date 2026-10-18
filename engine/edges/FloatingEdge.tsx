/**
 * A straight edge between box borders, plus any packets currently travelling on it.
 */
import { EdgeLabelRenderer, useInternalNode, type Edge, type EdgeProps, type InternalNode } from "@xyflow/react";
import { useEffect, useState } from "react";
import { clipLine, type EdgeData, type Rect } from "../layout";
import { useRuntime, type Packet } from "../runtime";

function rectOf(n: InternalNode): Rect {
  return {
    x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y,
    w: n.measured.width ?? n.width ?? 0, h: n.measured.height ?? n.height ?? 0
  };
}

export function FloatingEdge({ id, source, target, markerEnd, data }: EdgeProps<Edge<EdgeData>>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  const rt = useRuntime();
  if (!s || !t) return null;

  const [p, q] = clipLine(rectOf(s), rectOf(t));
  const packets = rt.packets.filter(pk => (pk.from === source && pk.to === target) || (pk.from === target && pk.to === source));
  const status = rt.diagram.state?.nodeStatus;
  const down = status && (status(rt.state, nodeIdOf(s)) === "down" || status(rt.state, nodeIdOf(t)) === "down");
  const active = packets.length > 0;
  if (data?.hidden && !active) return null;

  const cls = ["edge", data?.wan ? "edge-wan" : "", down ? "edge-down" : "", active ? "edge-active" : "", data?.hidden ? "edge-hidden" : ""].join(" ");
  const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;

  return (
    <>
      <path id={id} className={cls} d={`M ${p.x} ${p.y} L ${q.x} ${q.y}`} markerEnd={markerEnd} fill="none" />
      {data?.label && (
        <EdgeLabelRenderer>
          <div className="edge-label" style={{ transform: `translate(-50%, -50%) translate(${mx}px, ${my - 10}px)` }}>{data.label}</div>
        </EdgeLabelRenderer>
      )}
      {packets.map(pk => (
        <PacketPill key={pk.id} pk={pk} a={pk.from === source ? p : q} b={pk.from === source ? q : p} />
      ))}
    </>
  );
}

function nodeIdOf(n: InternalNode): string {
  return (n.data as { nodeId?: string }).nodeId ?? n.id;
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

function PacketPill({ pk, a, b }: { pk: Packet; a: { x: number; y: number }; b: { x: number; y: number } }) {
  const [k, setK] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = Math.min(1, (performance.now() - pk.start) / pk.duration);
      setK(v);
      if (v < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pk]);
  const d = ease(k) * (pk.drop ? 0.55 : 1);
  const x = a.x + (b.x - a.x) * d, y = a.y + (b.y - a.y) * d;
  const opacity = pk.drop && k > 0.85 ? (1 - k) / 0.15 : 1;
  return (
    <EdgeLabelRenderer>
      <div className={`packet k-${pk.kind}`} style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`, opacity }}>
        {pk.label}
      </div>
    </EdgeLabelRenderer>
  );
}
