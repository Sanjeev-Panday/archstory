/**
 * The project file format version and project.json. The work files archstory writes (the source index,
 * the run state and log) are in schema/run.ts.
 */
import { z } from "zod";

/**
 * The version of the project file format: project.json `schemaVersion` and every work/*.json `version`.
 * An integer, apart from the package version; `archstory migrate` steps it up one at a time (tools/migrate.ts).
 */
export const SCHEMA_VERSION = 2;

/** project.json: what the site's index page says, and the order diagrams are listed in. */
export const ProjectInfo = z.object({
  $schema: z.string().optional(),
  schemaVersion: z.literal(SCHEMA_VERSION).describe("Project file format version; `archstory migrate` updates it."),
  title: z.string().min(1).describe("Site title, e.g. 'Order Platform: Design Diagrams'."),
  eyebrow: z.string().optional().describe("Small line above the title."),
  description: z.string().optional().describe("One or two sentences on the index page."),
  order: z.array(z.string()).optional().describe("Diagram ids in index order; unlisted diagrams come after, by title.")
}).strict();
export type ProjectInfo = z.infer<typeof ProjectInfo>;
