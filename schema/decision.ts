/** A design decision, referenced from many steps so its wording stays the same everywhere. */
import { z } from "zod";
import { Id } from "./common";
import { InlineWhy } from "./why";

export const Decision = z.object({
  id: Id,
  title: z.string().min(1).describe("Short name, e.g. 'Outbox table instead of a message queue'."),
  choice: z.string().min(1).describe("What was decided."),
  why: InlineWhy.describe("Why, with provenance."),
  alternatives: z.array(z.object({
    option: z.string().min(1),
    rejectedBecause: z.string().min(1)
  }).strict()).optional().describe("Options considered and rejected.")
}).strict();
export type Decision = z.infer<typeof Decision>;

export const DecisionsFile = z.object({
  $schema: z.string().optional(),
  decisions: z.array(Decision)
}).strict();
export type DecisionsFile = z.infer<typeof DecisionsFile>;
