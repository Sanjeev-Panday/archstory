import type { Node, NodeProps } from "@xyflow/react";
import { memo } from "react";
import type { ZoneData } from "../layout";

function ZoneNodeImpl({ data }: NodeProps<Node<ZoneData>>) {
  return (
    <div className={`zone${data.inner ? " zone-inner" : ""}`}>
      <span className="zone-label">{data.label}</span>
    </div>
  );
}

export const ZoneNode = memo(ZoneNodeImpl);
