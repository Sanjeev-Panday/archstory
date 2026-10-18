/**
 * A design reason ("why") always says where it came from. Never invent one:
 * if the source does not state it, tag it inferred (with a basis) or missing (with a question).
 */
import { z } from "zod";
import { Id } from "./common";

export const Provenance = z.enum(["sourced", "confirmed", "inferred", "missing"]);
export type Provenance = z.infer<typeof Provenance>;

const Text = z.string().min(1).describe("The reason, in plain language, one or two sentences.");

export const SourcedWhy = z.object({
  provenance: z.literal("sourced").describe("Stated in the source document."),
  text: Text,
  ref: z.string().min(1).describe("Source or section that states it: a section number or id of the design ('7.6.6', 's-7-6-6'), '<source>:<section>' ('notes:2'), or a whole source ('notes').")
}).strict();

export const ConfirmedWhy = z.object({
  provenance: z.literal("confirmed").describe("The user confirmed it."),
  text: Text,
  confirmedBy: z.string().optional().describe("The user's own wording, when it adds something."),
  ref: z.string().optional()
}).strict();

export const InferredWhy = z.object({
  provenance: z.literal("inferred").describe("Best reading, not stated in the source. Not allowed in a release build until accepted."),
  text: Text,
  basis: z.string().min(1).describe("What the inference is based on."),
  accepted: z.boolean().optional().describe("Set only when the user has accepted the inference."),
  ref: z.string().optional()
}).strict();

export const MissingWhy = z.object({
  provenance: z.literal("missing").describe("Unknown. Holds a question for the user. Fails a release build."),
  text: z.string().optional(),
  question: z.string().min(1).describe("The question to ask the user.")
}).strict();

export const InlineWhy = z.discriminatedUnion("provenance", [SourcedWhy, ConfirmedWhy, InferredWhy, MissingWhy]);
export type InlineWhy = z.infer<typeof InlineWhy>;

export const DecisionWhy = z.object({
  decision: Id.describe("Id of a decision in decisions.json. Prefer this over inline text when a decision explains the step.")
}).strict();

export const Why = z.union([DecisionWhy, InlineWhy]).describe("Design reason with provenance, or a reference to a decision.");
export type Why = z.infer<typeof Why>;

/** A why after decision references are resolved: what the UI shows. */
export type ResolvedWhy = InlineWhy & { decision?: string };
