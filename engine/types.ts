/**
 * The diagram data model. A diagram is pure data: boxes (nodes), views that place
 * them on a grid, and stories (scenarios or flow traces) made of steps.
 * The engine and UI read this; diagram folders never contain rendering code
 * (except an optional state panel).
 */
import type { ComponentType } from "react";
import type { Cell, CellDef, LegendItem, LintIgnore, NodeDetails, NodeKind, NoteAction, ResolvedWhy, SectionDef, SendAction, ViewDef, WaitAction } from "../schema";

// Data shapes come from the schema (schema/*.ts), so the engine and the JSON format cannot drift.
export type { CellDef, Cell, EdgeDef, LegendItem, NodeDetails, NodeKind, NoteAction, PacketKind, ResolvedWhy, SectionDef, SectionItem, SendAction, ViewDef, WaitAction, ZoneDef } from "../schema";

export interface NodeDef<S = unknown> {
  name: string;
  /** Second line in the box. A function lets the box show live state, e.g. a role or circuit state. */
  sub?: string | ((state: S) => string);
  kind?: NodeKind;
  /** Shown in the detail panel when the box is selected. */
  details?: NodeDetails;
  /** Id of another view to open from this box ("drill down"). */
  drill?: string;
}

/** Run several actions at the same time. */
export interface ParallelAction<A> { type: "parallel"; actions: Action<A>[] }

export type EngineAction<A> = SendAction | NoteAction | WaitAction | ParallelAction<A>;
/** A step action is either an engine action or a diagram-specific state action. */
export type Action<A> = EngineAction<A> | A;

export interface StepDef<A = never> {
  title: string;
  text: string;
  /** The design reason, shown in the "Why this design" box, with its provenance. */
  why?: ResolvedWhy;
  ref?: string;
  /** View to show for this step. Defaults to the previous step's view. */
  view?: string;
  /** Boxes to highlight. Defaults to the from/to boxes of the step's sends. */
  focus?: string[];
  actions: Action<A>[];
}

export interface StoryDef<S = unknown, A = never> {
  id: string;
  name: string;
  summary?: string;
  /** Starting state for this story (merged into the state model's defaults). */
  init?: Partial<S>;
  steps: StepDef<A>[];
}

/** Optional live state a diagram can carry through its steps, e.g. an outbox table. */
export interface StateModel<S, A> {
  initial(init?: Partial<S>): S;
  reduce(state: S, action: A): S;
  /** Lets state change how a box looks. */
  nodeStatus?(state: S, nodeId: string): "down" | "warn" | undefined;
  /** Small status line above the canvas. */
  Strip?: ComponentType<{ state: S }>;
  /** Panel below the canvas. */
  Panel?: ComponentType<{ state: S }>;
  /** Alerts shown in the step card. */
  alerts?(state: S): { level: "warn" | "crit"; text: string }[];
}

export interface Diagram<S = unknown, A extends { type: string } = never> {
  id: string;
  title: string;
  /** Heading the diagram is listed under on the index page, e.g. "Overview" or "Deep dives". */
  group?: string;
  eyebrow?: string;
  description: string;
  nodes: Record<string, NodeDef<S>>;
  views: ViewDef[];
  /** Label for the story selector, e.g. "Scenario" or "Trace a flow". */
  storiesLabel?: string;
  stories: StoryDef<S, A>[];
  state?: StateModel<S, A>;
  sections?: SectionDef[];
  /** Layout lint rules that do not apply to this diagram, with the reason. */
  lintIgnore?: LintIgnore[];
  legend?: LegendItem[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDiagram = Diagram<any, any>;

/** Normalise a cell to a CellDef (or null). */
export function cellOf(c: Cell): CellDef | null {
  if (c === null) return null;
  return typeof c === "string" ? { id: c } : c;
}

export const ENGINE_ACTIONS = ["send", "note", "wait", "parallel"] as const;
export function isEngineAction<A>(a: Action<A>): a is EngineAction<A> {
  return typeof a === "object" && a !== null && (ENGINE_ACTIONS as readonly string[]).includes((a as { type: string }).type);
}
