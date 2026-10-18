/** Legend presets. JSON diagrams name one ("deep", "change", "packet") or list their own items. */
import type { LegendItem } from "./types";

export const LEGENDS: Record<"deep" | "change" | "packet", LegendItem[]> = {
  /** Deep-dive diagrams. */
  deep: [
    { label: "New", swatch: "sw-new" },
    { label: "Existing, changed or reused", swatch: "sw-changed" },
    { label: "Existing", swatch: "sw-existing" },
    { label: "Outside this component", swatch: "sw-external" },
    { label: "Later phase", swatch: "sw-planned" }
  ],
  /** C4 views with change status. */
  change: [
    { label: "Existing, unchanged", swatch: "sw-existing" },
    { label: "Existing, changed", swatch: "sw-changed" },
    { label: "New", swatch: "sw-new" },
    { label: "Moved out", swatch: "sw-removed" },
    { label: "Outside this view", swatch: "sw-external" }
  ],
  /** Packet colours. */
  packet: [
    { label: "Data", swatch: "sw-packet-data" },
    { label: "Success / ack", swatch: "sw-packet-ack" },
    { label: "Signal / control", swatch: "sw-packet-signal" },
    { label: "Failure", swatch: "sw-packet-error" }
  ]
};
