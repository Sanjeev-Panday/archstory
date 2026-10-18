/**
 * What every check returns: validator, linter, and (later) the reviewer and visual QA.
 * The agent fixes problems from these, so `hint` should name the fix, not restate the problem.
 */
export interface Problem {
  /** Stable code, e.g. SEND_NO_EDGE. Tests and lintIgnore match on it. */
  code: string;
  severity: "error" | "warn";
  /** File the problem is in, relative to the project root, when known. */
  file?: string;
  /** JSON-pointer-like path inside the diagram, e.g. /stories/run/steps/2/actions/0. Stories are addressed by id. */
  path: string;
  message: string;
  hint?: string;
}

export const problem = (code: string, path: string, message: string, hint?: string, severity: Problem["severity"] = "error"): Problem =>
  ({ code, severity, path, message, ...(hint ? { hint } : {}) });

export const formatProblem = (p: Problem) =>
  `${p.severity === "error" ? "✗" : "!"} ${p.code} ${p.file ? p.file + " " : ""}${p.path}\n    ${p.message}${p.hint ? `\n    → ${p.hint}` : ""}`;
