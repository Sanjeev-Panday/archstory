/**
 * Live state in JSON diagrams is declarative, and has two optional parts:
 *  - facts: status chips above the canvas (e.g. Circuit: open), plus boxes shown down or warning and alerts
 *  - table: a live table under the canvas whose rows change as the story plays (e.g. records moving through statuses)
 */
import { z } from "zod";
import { Id, Tone } from "./common";

export const Fact = z.object({
  label: z.string().min(1),
  value: z.string(),
  tone: Tone
}).strict().describe("A status chip above the canvas, e.g. Circuit: closed.");
export type Fact = z.infer<typeof Fact>;

export const TableColumn = z.object({
  key: Id.describe("Used by addRow values and setCell."),
  label: z.string().min(1).describe("Column heading, e.g. 'status' or 'order_id'."),
  mono: z.boolean().optional().describe("Monospace, for ids and timestamps."),
  tones: z.record(z.string(), Tone).optional().describe("Show values as coloured chips, e.g. { \"SENT\": \"ok\", \"FAILED\": \"crit\" }."),
  count: z.boolean().optional().describe("Show a count per value above the table (needs tones).")
}).strict();
export type TableColumn = z.infer<typeof TableColumn>;

export const TableDef = z.object({
  title: z.string().min(1).describe("Usually the table or store name, e.g. 'notification_outbox'."),
  columns: z.array(TableColumn).min(1),
  empty: z.string().optional().describe("Shown when there are no rows.")
}).strict();
export type TableDef = z.infer<typeof TableDef>;

export const TableRow = z.object({
  id: z.string().min(1).describe("Unique row id; setCell and removeRow refer to it."),
  values: z.record(Id, z.string()).describe("Cell values by column key.")
}).strict();
export type TableRow = z.infer<typeof TableRow>;

export const StateDoc = z.object({
  facts: z.array(Fact).optional().describe("Chips every story starts with."),
  table: TableDef.optional()
}).strict();
export type StateDoc = z.infer<typeof StateDoc>;

export const StateInit = z.object({
  facts: z.array(Fact).optional().describe("Chips that override the defaults by label, or are added."),
  down: z.array(Id).optional().describe("Nodes shown unavailable at the start."),
  warn: z.array(Id).optional().describe("Nodes shown with a warning colour at the start."),
  alerts: z.array(z.object({ level: z.enum(["warn", "crit"]), text: z.string().min(1) }).strict()).optional(),
  rows: z.array(TableRow).optional().describe("Table rows at the start.")
}).strict().describe("Starting state for a story.");
export type StateInit = z.infer<typeof StateInit>;

/**
 * A box's second line that follows a chip. Value = the chip's value (or fallback),
 * then mapped through cases (else otherwise), then put into template at {value}.
 * Example: { fact: "Database primary", fallback: "VM 1", cases: { "VM 1": "Primary" }, otherwise: "Sync standby" }
 */
export const SubBinding = z.object({
  fact: z.string().min(1).describe("Chip label to read."),
  fallback: z.string().optional().describe("Used when the chip is not set."),
  cases: z.record(z.string(), z.string()).optional().describe("Map a chip value to the text shown."),
  otherwise: z.string().optional().describe("Shown when cases has no entry for the value."),
  template: z.string().regex(/\{value\}/, "template must contain {value}").optional().describe("Text around the value, e.g. 'store {value} of limit'.")
}).strict();
export type SubBinding = z.infer<typeof SubBinding>;
