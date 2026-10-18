/**
 * The diagram file format. A diagram is a folder:
 *   diagrams/<id>/diagram.json         meta, nodes, views, sections; `stories` lists story ids in order
 *   diagrams/<id>/stories/<story>.json one story each
 * The loader combines them into a DiagramBundle, which is what the validator and engine read.
 */
import { z } from "zod";
import { Action } from "./actions";
import { Id, NodeKind } from "./common";
import { StateDoc, StateInit, SubBinding } from "./state";
import { Why } from "./why";

const SchemaRef = z.string().optional().describe("Path to the JSON Schema, for editor completion.");

export const NodeDetails = z.object({
  runs: z.string().optional().describe("One line: where or how it runs."),
  does: z.array(z.string().min(1)).describe("Responsibilities, one per bullet."),
  ref: z.string().optional().describe("Source section: a section number or id of the design ('7.6.6', 's-7-6-6'), '<source>:<section>' ('notes:2'), or a whole source ('notes').")
}).strict();
export type NodeDetails = z.infer<typeof NodeDetails>;

export const Node = z.object({
  name: z.string().min(1),
  sub: z.union([z.string(), SubBinding]).optional().describe("Second line in the box: fixed text, or bound to a status chip."),
  kind: NodeKind.optional(),
  details: NodeDetails.optional().describe("Shown when the box is selected."),
  drill: Id.optional().describe("Id of another view to open from this box.")
}).strict();
export type NodeDoc = z.infer<typeof Node>;

export const CellDef = z.object({
  id: Id.describe("Unique within the view. Stories refer to this id."),
  node: Id.optional().describe("Node id when it differs from the cell id (same node shown twice)."),
  label: z.string().optional().describe("Overrides the node name in this cell. '\\n' breaks the line."),
  span: z.number().int().min(2).max(4).optional().describe("Columns to span."),
  kind: NodeKind.optional().describe("Overrides the node's kind in this view.")
}).strict();
export type CellDef = z.infer<typeof CellDef>;

export const Cell = z.union([Id, CellDef, z.null()]).describe("A node id, a richer cell, or null for an empty cell.");
export type Cell = z.infer<typeof Cell>;

export const Edge = z.object({
  from: Id,
  to: Id,
  label: z.string().optional().describe("Leave out on short edges between neighbouring cells."),
  style: z.literal("wan").optional().describe("Dashed line, e.g. a WAN link."),
  hidden: z.boolean().optional().describe("Only drawn while a packet travels along it.")
}).strict();
export type EdgeDef = z.infer<typeof Edge>;

export const Zone = z.object({
  id: Id,
  label: z.string().min(1),
  contains: z.array(Id).min(1).describe("Cell ids, or ids of zones listed earlier (inner zones first)."),
  inner: z.boolean().optional().describe("Lighter, dashed style for a zone inside another.")
}).strict();
export type ZoneDef = z.infer<typeof Zone>;

const Grid = z.array(z.array(Cell)).min(1);

export const View = z.object({
  id: Id,
  title: z.string().min(1).describe("Tab label."),
  level: z.string().optional().describe("e.g. 'L2', 'L3' for C4 levels."),
  description: z.string().optional(),
  rows: Grid.describe("Rows of cells on one shared column grid. Aim for at most 3 columns and 6 rows."),
  compactRows: Grid.optional().describe("Alternative grid for phones; required above 3 columns."),
  edges: z.array(Edge),
  zones: z.array(Zone).optional(),
  arrows: z.boolean().optional().describe("Draw arrowheads (call direction).")
}).strict();
export type ViewDef = z.infer<typeof View>;

export const Step = z.object({
  title: z.string().min(1),
  text: z.string().min(1).describe("What happens, in plain language. One idea per step."),
  why: Why.optional(),
  ref: z.string().optional().describe("Source section for the step as a whole: '7.6.6', 's-7-6-6', '<source>:<section>' ('notes:2') or a whole source ('notes')."),
  view: Id.optional().describe("View to show. Defaults to the previous step's view."),
  focus: z.array(Id).optional().describe("Boxes to highlight. Defaults to the boxes the sends touch."),
  actions: z.array(Action).describe("Played in order. 1-4 packets per step.")
}).strict();
export type StepDoc = z.infer<typeof Step>;

export const Story = z.object({
  $schema: SchemaRef,
  id: Id,
  name: z.string().min(1).describe("Button label."),
  summary: z.string().optional(),
  init: StateInit.optional(),
  steps: z.array(Step).min(1)
}).strict();
export type StoryDoc = z.infer<typeof Story>;

export const SectionItem = z.object({
  title: z.string().min(1),
  text: z.string().min(1),
  badge: z.string().optional(),
  badgeKind: z.union([NodeKind, z.enum(["warn", "crit", "ok"])]).optional(),
  link: z.object({ story: Id, step: z.number().int().min(0).describe("Zero-based.") }).strict().optional().describe("'See it' jump to a story step.")
}).strict();
export type SectionItem = z.infer<typeof SectionItem>;

export const Section = z.object({
  id: Id,
  title: z.string().min(1),
  description: z.string().optional(),
  items: z.array(SectionItem).min(1)
}).strict();
export type SectionDef = z.infer<typeof Section>;

export const LegendItem = z.object({ label: z.string().min(1), swatch: z.string().min(1) }).strict();
export type LegendItem = z.infer<typeof LegendItem>;
export const LegendPreset = z.enum(["deep", "change", "packet"]);
export const Legend = z.union([LegendPreset, z.array(LegendItem)]).describe("A preset name or an explicit list.");

export const LintIgnore = z.object({
  code: z.string().min(1),
  path: z.string().optional().describe("Limit to one path; omit for the whole diagram."),
  reason: z.string().min(1).describe("Why the rule does not apply here.")
}).strict();
export type LintIgnore = z.infer<typeof LintIgnore>;

const diagramFields = {
  $schema: SchemaRef,
  id: Id.describe("Also the folder name and URL route."),
  title: z.string().min(1),
  group: z.string().optional().describe("Heading on the index page, e.g. 'Overview' or 'Deep dives'."),
  eyebrow: z.string().optional(),
  description: z.string().min(1),
  nodes: z.record(Id, Node).describe("Node catalogue, keyed by node id."),
  views: z.array(View).min(1),
  storiesLabel: z.string().optional().describe("e.g. 'Scenario' or 'Trace a flow'."),
  state: StateDoc.optional(),
  sections: z.array(Section).optional(),
  legend: Legend.optional(),
  lintIgnore: z.array(LintIgnore).optional()
};

/** diagram.json */
export const DiagramDoc = z.object({
  ...diagramFields,
  stories: z.array(Id).min(1).describe("Story ids in button order; each is stories/<id>.json.")
}).strict();
export type DiagramDoc = z.infer<typeof DiagramDoc>;

/** diagram.json with its stories loaded. */
export const DiagramBundle = z.object({
  ...diagramFields,
  stories: z.array(Story).min(1)
}).strict();
export type DiagramBundle = z.infer<typeof DiagramBundle>;
