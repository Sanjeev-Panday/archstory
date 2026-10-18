/** Renders one view of a diagram with React Flow. */
import { Background, Controls, ReactFlow, ReactFlowProvider, type NodeMouseHandler } from "@xyflow/react";
import { useMemo } from "react";
import { FloatingEdge } from "./edges/FloatingEdge";
import { layoutView } from "./layout";
import { BoxNode } from "./nodes/BoxNode";
import { ZoneNode } from "./nodes/ZoneNode";
import type { AnyDiagram } from "./types";

const nodeTypes = { box: BoxNode, zone: ZoneNode };
const edgeTypes = { floating: FloatingEdge };

interface Props {
  diagram: AnyDiagram;
  viewId: string;
  compact: boolean;
  onBoxClick?: (cellId: string) => void;
}

export function DiagramCanvas({ diagram, viewId, compact, onBoxClick }: Props) {
  const view = diagram.views.find(v => v.id === viewId) ?? diagram.views[0];
  const { nodes, edges } = useMemo(() => layoutView(view, diagram.nodes, compact), [view, diagram, compact]);
  const onNodeClick: NodeMouseHandler = (_, n) => { if (n.type === "box") onBoxClick?.(n.id); };

  return (
    <ReactFlowProvider>
      <ReactFlow
        key={`${view.id}:${compact}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        fitView
        fitViewOptions={{ padding: 0.05 }}
        minZoom={0.2}
        maxZoom={2.5}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        panOnScroll={false}
        proOptions={{ hideAttribution: false }}
        aria-label={`${diagram.title}: ${view.title}`}
      >
        <Background gap={24} size={1} className="canvas-bg" />
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>
    </ReactFlowProvider>
  );
}
