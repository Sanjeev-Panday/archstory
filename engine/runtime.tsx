/** Shared live state that boxes and edges read while a story plays. */
import { createContext, useContext } from "react";
import type { AnyDiagram, PacketKind } from "./types";

export interface Packet {
  id: number;
  from: string;
  to: string;
  label: string;
  kind: PacketKind;
  drop?: boolean;
  /** performance.now() when it started. */
  start: number;
  duration: number;
}

export interface Runtime {
  diagram: AnyDiagram;
  state: unknown;
  focus: Set<string>;
  notes: Record<string, string>;
  packets: Packet[];
  selected: string | null;
  /** Show NEW / CHANGED tags on boxes. */
  showTags: boolean;
}

export const RuntimeContext = createContext<Runtime | null>(null);

export function useRuntime(): Runtime {
  const rt = useContext(RuntimeContext);
  if (!rt) throw new Error("useRuntime must be used inside RuntimeContext");
  return rt;
}
