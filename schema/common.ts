/** Building blocks shared by every schema file. */
import { z } from "zod";

/** Ids are used in JSON paths, URLs and error messages, so keep them simple. */
export const Id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/, "Use letters, digits, '-' or '_', starting with a letter")
  .describe("Identifier: letters, digits, '-' or '_', starting with a letter. Unique in its scope.");

export const NodeKind = z.enum(["component", "existing", "changed", "new", "external", "removed", "planned"])
  .describe("Box style. 'component' is neutral; the others are change-status styles: existing, changed, new, external (outside this view), removed (moved out), planned (designed but deferred).");
export type NodeKind = z.infer<typeof NodeKind>;

export const Tone = z.enum(["ok", "warn", "crit", "info", "muted"])
  .describe("Chip colour: ok green, warn amber, crit red, info blue, muted grey.");
export type Tone = z.infer<typeof Tone>;
