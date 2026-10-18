import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import type { BoxData } from "../layout";
import { useRuntime } from "../runtime";

const TAG: Record<string, string> = { new: "NEW", changed: "CHANGED", existing: "EXISTING", removed: "MOVED OUT", planned: "LATER" };

function BoxNodeImpl({ id, data }: NodeProps<Node<BoxData>>) {
  const rt = useRuntime();
  const def = rt.diagram.nodes[data.nodeId];
  const kind = data.kind ?? def.kind ?? "component";
  const status = rt.diagram.state?.nodeStatus?.(rt.state, data.nodeId);
  const sub = status === "down" ? "Unavailable" : typeof def.sub === "function" ? def.sub(rt.state) : def.sub;
  const cls = [
    "box", `k-${kind}`,
    status ? `s-${status}` : "",
    rt.focus.has(id) ? "is-focus" : "",
    rt.selected === id ? "is-selected" : ""
  ].join(" ");
  const note = rt.notes[id];

  return (
    <div className={cls} title={def.name}>
      <Handle type="target" position={Position.Top} className="hidden-handle" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="hidden-handle" isConnectable={false} />
      {rt.showTags && TAG[kind] && <span className={`box-tag t-${kind}`}>{TAG[kind]}</span>}
      <div className="box-name">{data.label ?? def.name}</div>
      {sub && <div className="box-sub">{sub}</div>}
      {def.drill && <div className="box-drill">open components ›</div>}
      {note && <div className="box-note" role="status">{note}</div>}
    </div>
  );
}

export const BoxNode = memo(BoxNodeImpl);
