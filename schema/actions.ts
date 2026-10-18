/**
 * Step actions as plain objects. Engine actions animate (send, note, wait, parallel);
 * state actions change the built-in live state: chips, box status, alerts and the live table.
 */
import { z } from "zod";
import { Id, Tone } from "./common";
import { TableRow } from "./state";

export const PacketKind = z.enum(["data", "ack", "signal", "error"])
  .describe("Packet colour: data (a record), ack (success), signal (control), error (failure).");
export type PacketKind = z.infer<typeof PacketKind>;

export const SendAction = z.object({
  type: z.literal("send"),
  from: Id.describe("Cell id in the step's view."),
  to: Id.describe("Cell id in the step's view. The view needs an edge between from and to (in either direction)."),
  label: z.string().describe("Short packet label, a few words."),
  kind: PacketKind,
  drop: z.boolean().optional().describe("Packet fades halfway: a failed call.")
}).strict().describe("Animate a packet along an edge.");
export type SendAction = z.infer<typeof SendAction>;

export const NoteAction = z.object({
  type: z.literal("note"),
  node: Id.describe("Cell id in the step's view."),
  text: z.string().min(1)
}).strict().describe("Short callout above a box.");
export type NoteAction = z.infer<typeof NoteAction>;

export const WaitAction = z.object({
  type: z.literal("wait"),
  ms: z.number().int().positive().max(10_000)
}).strict().describe("Pause.");
export type WaitAction = z.infer<typeof WaitAction>;

// ---- State actions ----
export const FactAction = z.object({
  type: z.literal("fact"), label: z.string().min(1), value: z.string(), tone: Tone
}).strict().describe("Set a status chip. A new label is added at the end; an existing one keeps its place.");
const NodeRef = Id.describe("Node id (from the node catalogue): every cell showing that node changes.");
export const DownAction = z.object({ type: z.literal("down"), node: NodeRef }).strict().describe("Show a box as unavailable.");
export const UpAction = z.object({ type: z.literal("up"), node: NodeRef }).strict().describe("Show a box as available again.");
export const WarnOnAction = z.object({ type: z.literal("warnOn"), node: NodeRef }).strict().describe("Show a box with a warning colour.");
export const WarnOffAction = z.object({ type: z.literal("warnOff"), node: NodeRef }).strict().describe("Clear a box's warning colour.");
export const AlertAction = z.object({
  type: z.literal("alert"), level: z.enum(["warn", "crit"]), text: z.string().min(1)
}).strict().describe("Show an alert in the step card.");
export const ClearAlertsAction = z.object({ type: z.literal("clearAlerts") }).strict().describe("Clear all alerts.");

export const AddRowAction = z.object({
  type: z.literal("addRow"), ...TableRow.shape
}).strict().describe("Add a row to the live table.");
export const SetCellAction = z.object({
  type: z.literal("setCell"), row: z.string().min(1).describe("Row id."), column: Id.describe("Column key."), value: z.string()
}).strict().describe("Change one cell, e.g. a status moving from PENDING to SENT.");
export const RemoveRowAction = z.object({
  type: z.literal("removeRow"), row: z.string().min(1).describe("Row id.")
}).strict().describe("Remove a row from the live table.");

export const StateAction = z.discriminatedUnion("type", [FactAction, DownAction, UpAction, WarnOnAction, WarnOffAction, AlertAction, ClearAlertsAction, AddRowAction, SetCellAction, RemoveRowAction]);
export type StateAction = z.infer<typeof StateAction>;
export const STATE_ACTIONS = StateAction.options.map(o => o.shape.type.value);

export const ParallelAction = z.object({
  type: z.literal("parallel"),
  get actions(): z.ZodArray<typeof Action> { return z.array(Action).min(1); }
}).strict().describe("Run several actions at the same time.");

export const Action = z.discriminatedUnion("type", [
  SendAction, NoteAction, WaitAction, ParallelAction,
  FactAction, DownAction, UpAction, WarnOnAction, WarnOffAction, AlertAction, ClearAlertsAction,
  AddRowAction, SetCellAction, RemoveRowAction
]);
export type ActionDoc = z.infer<typeof Action>;
