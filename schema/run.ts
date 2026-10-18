/**
 * Workflow files the archstory core writes in a project's work/ (AR-22): the source index, the run state
 * and the event log. Only archstory writes them (ingest the index; the dispatcher, through tools/run-log.ts,
 * the run files); nobody edits them by hand, so they are not exported to JSON Schema.
 */
import { z } from "zod";
import { SCHEMA_VERSION } from "./project";

/** A source id: names source/<id>.md and is the "<source>" in a ref such as "notes:s-2". */
export const SourceId = z.string().regex(/^[a-z][a-z0-9-]*$/).describe("Source id: lowercase letters, digits and hyphens, starting with a letter, e.g. 'notes'.");

/** What a source is: the design document, discussion notes, or a requirement. */
export const SourceKind = z.enum(["design", "notes", "requirement"]);
export type SourceKind = z.infer<typeof SourceKind>;

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/).describe("sha256 of the content, lowercase hex.");

/** One ingested source: source/<id>.md and every section in it, each with a hash of its content. */
export const SourceEntry = z.object({
  id: SourceId,
  kind: SourceKind,
  from: z.string().min(1).optional().describe("File name (no folder) the source was ingested from; absent for an entry made by migrate."),
  hash: Sha256.describe("sha256 of source/<id>.md as ingest wrote it."),
  sections: z.array(z.object({
    id: z.string().min(1).describe("Stable section id, e.g. 's-7-6-6'."),
    number: z.string().optional().describe("Section number as written in the source, e.g. '7.6.6'."),
    title: z.string().min(1),
    hash: Sha256.describe("sha256 of the section's body: the lines after its heading up to the next heading, blank edges trimmed.")
  }).strict())
}).strict();
export type SourceEntry = z.infer<typeof SourceEntry>;

/** work/source-index.json: every ingested source, sorted by id, so `validate` can check every `ref`. */
export const SourceIndex = z.object({
  version: z.literal(SCHEMA_VERSION).describe("Project file format version; `archstory migrate` updates it."),
  sources: z.array(SourceEntry).describe("One entry per source, sorted by id.")
}).strict();
export type SourceIndex = z.infer<typeof SourceIndex>;

/** A run id: UTC start time to the minute plus 4 hex digits, e.g. 20261016-0912-a3f0. */
export const RunId = z.string().regex(/^\d{8}-\d{4}-[0-9a-f]{4}$/).describe("Run id: <yyyymmdd-hhmm>-<4 hex>, UTC.");
export type RunId = z.infer<typeof RunId>;

/** work/state.json: which run the project's commands are logged under. */
export const RunState = z.object({
  version: z.literal(SCHEMA_VERSION).describe("Project file format version; `archstory migrate` updates it."),
  currentRun: RunId.optional().describe("The open run; events go to work/runs/<currentRun>/events.jsonl.")
}).strict();
export type RunState = z.infer<typeof RunState>;

/** One line of work/runs/<run>/events.jsonl: what a command did, never what the design says. */
export const RunEvent = z.object({
  command: z.string().min(1).describe("The command name, e.g. 'validate'."),
  page: z.string().min(1).optional().describe("The diagram id from --diagram, when given."),
  gate: z.string().min(1).optional().describe("The workflow gate the command ran under (Epic 3)."),
  ok: z.boolean().describe("False when the command reported an error."),
  problems: z.array(z.string().min(1)).describe("Problem codes, unique and sorted."),
  time: z.iso.datetime().describe("When the command finished, ISO 8601 UTC.")
}).strict();
export type RunEvent = z.infer<typeof RunEvent>;
