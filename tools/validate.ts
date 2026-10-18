/**
 * Validates a diagram project on disk, in three stages:
 *   1. schema    every file parses and matches schema/ (SCHEMA_*), story files match diagram.json (STORY_FILE_*)
 *   2. references every id a view, step or link uses exists (engine/validate.ts)
 *   3. state      state actions name real nodes, table columns and rows (replaying each story's table)
 *   4. provenance every why's decision and source ref resolves; release builds allow no missing or unaccepted inferred whys
 * Stages 2-4 run only on diagrams that pass stage 1.
 *
 * Paths address array items that have an id by that id: /views/purge/edges/2, /stories/run/steps/0/why.
 */
import { basename } from "node:path";
import type { z } from "zod";
import { bundle } from "../engine/bundle";
import { fromJson } from "../engine/fromJson";
import type { AnyDiagram } from "../engine/types";
import { validateDiagram } from "../engine/validate";
import { DecisionsFile, DiagramDoc, ProjectInfo, SourceIndex, Story, problem, type ActionDoc, type Decision, type DiagramBundle, type Problem, type StoryDoc, type Why } from "../schema";
import type { RawFile, RawProject } from "./project";
import { CLASH_HINT, REF_FORMS, refKnown, sourceClashes } from "./sources";

export interface ValidateOptions { release?: boolean }
export interface DiagramResult { id: string; problems: Problem[]; bundle?: DiagramBundle; /** The runtime diagram, when the files are schema-valid. */ diagram?: AnyDiagram }
export interface ProjectResult { ok: boolean; problems: Problem[]; diagrams: DiagramResult[] }

// ---------- Stage 1: schema ----------

type Issue = z.core.$ZodIssue;

/** Turn a Zod path into ours, naming array items by their id where they have one. */
function idPath(raw: unknown, path: PropertyKey[], prefix = ""): string {
  let node: unknown = raw;
  let out = prefix;
  for (const seg of path) {
    const next = (node as Record<PropertyKey, unknown> | undefined)?.[seg as string];
    const id = typeof seg === "number" && next && typeof next === "object" && typeof (next as { id?: unknown }).id === "string" ? (next as { id: string }).id : undefined;
    out += "/" + (id ?? String(seg));
    node = next;
  }
  return out || "/";
}

function closest(word: string, options: readonly string[]): string | undefined {
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
    return d[a.length][b.length];
  };
  const best = options.map(o => [o, dist(word, o)] as const).sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= Math.max(2, Math.floor(word.length / 3)) ? best[0] : undefined;
}

const WHY_SHAPES = `{ "provenance": "sourced", "text", "ref" } | { "provenance": "confirmed", "text" } | { "provenance": "inferred", "text", "basis" } | { "provenance": "missing", "question" } | { "decision": "<id>" }`;

/** For a failed union, the branch the author most likely meant: no whole-object mismatch, then fewest issues. */
function likelyBranch(errors: Issue[][]): Issue[] | undefined {
  const score = (issues: Issue[]) => issues.some(i => i.path.length === 0 && (i.code === "invalid_type" || i.code === "unrecognized_keys")) ? 1000 + issues.length : issues.length;
  return [...errors].sort((a, b) => score(a) - score(b))[0];
}

function issueToProblems(issue: Issue, raw: unknown, base: PropertyKey[], prefix: string): Problem[] {
  const full = [...base, ...issue.path];
  const path = idPath(raw, full, prefix);
  const value = full.reduce<unknown>((n, k) => (n as Record<PropertyKey, unknown> | undefined)?.[k as string], raw);
  const field = String(full[full.length - 1] ?? "value");
  const isWhy = full.includes("why");

  switch (issue.code) {
    case "invalid_union": {
      const disc = (issue as { discriminator?: string; options?: string[] });
      if (disc.discriminator && disc.options) {
        const guess = typeof value === "string" ? closest(value, disc.options) : undefined;
        return [problem("SCHEMA_UNKNOWN_TYPE", path, `"${field}" is ${JSON.stringify(value)}; it must be one of: ${disc.options.join(", ")}.`, guess ? `Did you mean "${guess}"?` : `Use one of: ${disc.options.join(", ")}.`)];
      }
      if (isWhy && (typeof value !== "object" || value === null))
        return [problem("SCHEMA_WHY", path, `why must be an object with provenance, not ${JSON.stringify(value)}.`, `Use one of: ${WHY_SHAPES}. Never invent a reason: use "inferred" with a basis, or "missing" with a question.`)];
      const branch = likelyBranch(issue.errors as Issue[][]);
      if (branch) return branch.flatMap(i => issueToProblems(i, raw, full, prefix));
      return [problem("SCHEMA_INVALID", path, issue.message)];
    }
    case "invalid_type":
      if (value === undefined) {
        const extra = isWhy && field === "ref" ? ` A "sourced" why must say which section states it; if you cannot point to one, use "inferred" with a basis.`
          : isWhy && field === "basis" ? ` An "inferred" why must say what it is based on.`
          : isWhy && field === "question" ? ` A "missing" why holds the question to ask the user.` : "";
        return [problem("SCHEMA_REQUIRED", path, `Missing required field "${field}" (${issue.expected}).`, `Add "${field}".${extra}`)];
      }
      return [problem("SCHEMA_TYPE", path, `"${field}" should be ${issue.expected}, not ${value === null ? "null" : Array.isArray(value) ? "an array" : typeof value}.`)];
    case "invalid_value": {
      const opts = issue.values.map(String);
      const guess = typeof value === "string" ? closest(value, opts) : undefined;
      return [problem("SCHEMA_ENUM", path, `"${field}" is ${JSON.stringify(value)}; allowed: ${opts.join(", ")}.`, guess ? `Did you mean "${guess}"?` : `Use one of: ${opts.join(", ")}.`)];
    }
    case "unrecognized_keys":
      return issue.keys.map(k => problem("SCHEMA_UNKNOWN_FIELD", `${path}/${k}`, `Unknown field "${k}".`, `Remove it, or check the spelling against schema/json/.`));
    case "too_small":
      return [problem("SCHEMA_TOO_SMALL", path, `"${field}" ${issue.origin === "array" ? `needs at least ${issue.minimum} item(s)` : issue.origin === "string" ? "must not be empty" : `must be at least ${issue.minimum}`}.`)];
    case "too_big":
      return [problem("SCHEMA_TOO_BIG", path, `"${field}" must be at most ${issue.maximum}.`)];
    case "invalid_format":
      return [problem("SCHEMA_FORMAT", path, `${JSON.stringify(value)} is not a valid ${field === "id" || /Id|^(from|to|node|view|drill)$/.test(field) ? "id" : issue.format}: ${issue.message}.`)];
    default:
      return [problem("SCHEMA_INVALID", path, issue.message)];
  }
}

function parseFile<T>(schema: z.ZodType<T>, f: RawFile, prefix = ""): { value?: T; problems: Problem[] } {
  if (f.parseError) return { problems: [{ ...problem("JSON_SYNTAX", "/", `Not valid JSON: ${f.parseError}`, "Fix the syntax; the file must be one JSON object."), file: f.file }] };
  const r = schema.safeParse(f.json);
  if (r.success) return { value: r.data, problems: [] };
  return { problems: r.error.issues.flatMap(i => issueToProblems(i, f.json, [], prefix)).map(p => ({ ...p, file: f.file })) };
}

// ---------- Stage 3: state ----------

function stateProblems(b: DiagramBundle): Problem[] {
  const out: Problem[] = [];
  const table = b.state?.table;
  const columns = new Map((table?.columns ?? []).map(c => [c.key, c]));
  const colList = [...columns.keys()].join(", ");
  const nodeIds = Object.keys(b.nodes);
  const setFacts = new Set((b.state?.facts ?? []).map(f => f.label));

  const checkNode = (node: string, path: string) => {
    if (!b.nodes[node]) {
      const guess = closest(node, nodeIds);
      out.push(problem("STATE_UNKNOWN_NODE", path, `"${node}" is not a node id.`, `Use a node id from the catalogue${guess ? `; did you mean "${guess}"?` : "."} (State refers to nodes, not cell ids.)`));
    }
  };
  const checkValues = (values: Record<string, string>, path: string) => {
    for (const [k, v] of Object.entries(values)) {
      const col = columns.get(k);
      if (!col) out.push(problem("TABLE_UNKNOWN_COLUMN", `${path}/${k}`, `Column "${k}" is not in the table.`, `Use one of: ${colList}.`));
      else if (col.tones && !(v in col.tones)) out.push(problem("TABLE_VALUE_NO_TONE", `${path}/${k}`, `"${v}" is not one of the coloured values of column "${k}", so it shows as plain text.`, `Add "${v}" to the column's tones, or use one of: ${Object.keys(col.tones).join(", ")}.`, "warn"));
    }
  };

  for (const s of b.stories) {
    const sp = `/stories/${s.id}`;
    const rows = new Set<string>();
    (s.init?.down ?? []).forEach((n, i) => checkNode(n, `${sp}/init/down/${i}`));
    (s.init?.warn ?? []).forEach((n, i) => checkNode(n, `${sp}/init/warn/${i}`));
    (s.init?.facts ?? []).forEach(f => setFacts.add(f.label));
    (s.init?.rows ?? []).forEach((r, i) => {
      if (!table) out.push(problem("TABLE_MISSING", `${sp}/init/rows`, "Story starts with table rows, but the diagram has no state.table.", "Define state.table in diagram.json, or remove the rows."));
      if (rows.has(r.id)) out.push(problem("TABLE_DUPLICATE_ROW", `${sp}/init/rows/${i}`, `Row "${r.id}" is listed twice.`, "Give each row its own id."));
      rows.add(r.id);
      if (table) checkValues(r.values, `${sp}/init/rows/${i}/values`);
    });

    const walk = (acts: ActionDoc[], path: string) => acts.forEach((a, j) => {
      const ap = `${path}/${j}`;
      switch (a.type) {
        case "parallel": walk(a.actions, `${ap}/actions`); return;
        case "send": case "note": case "wait": return;
        case "fact": setFacts.add(a.label); break;
        case "down": case "up": case "warnOn": case "warnOff": checkNode(a.node, `${ap}/node`); break;
        case "addRow":
          if (rows.has(a.id)) out.push(problem("TABLE_DUPLICATE_ROW", `${ap}/id`, `Row "${a.id}" already exists at this point in story "${s.id}".`, "Use setCell to change it, or give the new row its own id."));
          rows.add(a.id);
          if (table) checkValues(a.values, `${ap}/values`);
          break;
        case "setCell":
          if (table && !rows.has(a.row)) out.push(problem("TABLE_UNKNOWN_ROW", `${ap}/row`, `Row "${a.row}" does not exist at this point in story "${s.id}".`, rows.size ? `Rows so far: ${[...rows].join(", ")}. Add it first with addRow, or in the story's init.rows.` : "Add it first with addRow, or in the story's init.rows."));
          if (table) checkValues({ [a.column]: a.value }, `${ap}`);
          break;
        case "removeRow":
          if (table && !rows.delete(a.row)) out.push(problem("TABLE_UNKNOWN_ROW", `${ap}/row`, `Row "${a.row}" does not exist at this point in story "${s.id}".`, "Remove only rows that were added earlier."));
          break;
      }
      if (!b.state) out.push(problem("STATE_MISSING", ap, `"${a.type}" changes live state, but the diagram has no "state", so it does nothing.`, `Add "state": { "facts": [] } (and a "table" for row actions) to diagram.json.`));
      else if (!table && (a.type === "addRow" || a.type === "setCell" || a.type === "removeRow")) out.push(problem("TABLE_MISSING", ap, `"${a.type}" needs a live table, but the diagram has no state.table.`, "Define state.table in diagram.json with its columns."));
    });
    s.steps.forEach((st, i) => walk(st.actions, `${sp}/steps/${i}/actions`));
  }

  for (const [id, n] of Object.entries(b.nodes)) {
    if (typeof n.sub === "object" && !setFacts.has(n.sub.fact))
      out.push(problem("SUB_UNKNOWN_FACT", `/nodes/${id}/sub/fact`, `Box "${id}" shows chip "${n.sub.fact}", which no default, story init or step ever sets, so it always shows its fallback.`, `Use one of: ${[...setFacts].join(", ") || "(no chips defined)"}, or add the chip to state.facts.`, "warn"));
  }
  return out;
}

// ---------- Stage 4: provenance ----------

/** The parsed source index; without one (or with an invalid one) refs are not checked. */
interface RefCheck { index?: SourceIndex }

const refUnknown = (refs: RefCheck, ref: string | undefined) => !!ref && !!refs.index && !refKnown(refs.index, ref);
const refProblem = (code: string, path: string, ref: string) =>
  problem(code, path, `ref "${ref}" is not a source or a section in the source index.`, `Use ${REF_FORMS}.`);

function checkWhy(why: Why | undefined, path: string, decisions: Map<string, Decision>, refs: RefCheck, opt: ValidateOptions): Problem[] {
  if (!why) return [];
  const out: Problem[] = [];
  if ("decision" in why) {
    if (!decisions.has(why.decision)) out.push(problem("WHY_DECISION_UNKNOWN", `${path}/decision`, `why refers to decision "${why.decision}", which is not in decisions.json.`, decisions.size ? `Use one of: ${[...decisions.keys()].join(", ")}, or add the decision.` : "Add the decision to decisions.json, or write the why inline."));
    return out;
  }
  if ("ref" in why && refUnknown(refs, why.ref)) out.push(refProblem("WHY_REF_UNKNOWN", `${path}/ref`, why.ref!));
  if (why.provenance === "missing")
    out.push(problem(opt.release ? "WHY_MISSING_IN_RELEASE" : "WHY_MISSING", path, `Open question: ${why.question}`, "Ask the user; record the answer as provenance \"confirmed\".", opt.release ? "error" : "warn"));
  if (why.provenance === "inferred" && !why.accepted && opt.release)
    out.push(problem("WHY_INFERRED_UNACCEPTED", path, `Inferred why not accepted by the user: "${why.text}"`, "Confirm it with the user (provenance \"confirmed\"), or set \"accepted\": true if they accept the inference."));
  return out;
}

function provenanceProblems(b: DiagramBundle, decisions: Map<string, Decision>, refs: RefCheck, opt: ValidateOptions): Problem[] {
  const out: Problem[] = [];
  for (const s of b.stories) s.steps.forEach((st, i) => {
    out.push(...checkWhy(st.why, `/stories/${s.id}/steps/${i}/why`, decisions, refs, opt));
    if (refUnknown(refs, st.ref)) out.push(refProblem("STEP_REF_UNKNOWN", `/stories/${s.id}/steps/${i}/ref`, st.ref!));
  });
  for (const [id, n] of Object.entries(b.nodes)) {
    if (refUnknown(refs, n.details?.ref)) out.push(refProblem("NODE_REF_UNKNOWN", `/nodes/${id}/details/ref`, n.details!.ref!));
  }
  return out;
}

// ---------- Project ----------

const fileFor = (p: Problem, docFile: string, storyFiles: Map<string, string>) => {
  const m = /^\/stories\/([^/]+)/.exec(p.path);
  return p.file ?? (m && storyFiles.get(m[1])) ?? docFile;
};

export function validateProject(project: RawProject, opt: ValidateOptions = {}): ProjectResult {
  const top: Problem[] = [];

  let decisionList: Decision[] = [];
  if (project.decisions) {
    const r = parseFile(DecisionsFile, project.decisions, "");
    top.push(...r.problems);
    decisionList = r.value?.decisions ?? [];
  }
  const decisions = new Map(decisionList.map(d => [d.id, d]));

  let order: string[] = [];
  if (project.project) {
    const r = parseFile(ProjectInfo, project.project);
    top.push(...r.problems);
    order = r.value?.order ?? [];
  }

  const refs: RefCheck = {};
  if (project.sourceIndex) {
    const r = parseFile(SourceIndex, project.sourceIndex);
    top.push(...r.problems);
    if (r.value) {
      refs.index = r.value;
      // Ingest refuses a clash; a hand edit can still make one.
      for (const c of sourceClashes(r.value.sources)) top.push({ ...problem("SOURCE_ID_CLASH", `/sources/${c.id}`, c.message, CLASH_HINT), file: project.sourceIndex.file });
    }
  }
  if (project.decisions) decisionList.forEach(d => top.push(...checkWhy(d.why, `/decisions/${d.id}/why`, decisions, refs, opt).map(p => ({ ...p, file: project.decisions!.file }))));

  const diagrams: DiagramResult[] = project.diagrams.map(raw => {
    const problems: Problem[] = [];
    const doc = parseFile(DiagramDoc, raw.doc);
    problems.push(...doc.problems);

    const stories: Record<string, StoryDoc> = {};
    const storyFiles = new Map<string, string>();
    for (const f of raw.stories) {
      const fileId = basename(f.file, ".json");
      const r = parseFile(Story, f, `/stories/${fileId}`);
      problems.push(...r.problems);
      storyFiles.set(fileId, f.file);
      if (!r.value) continue;
      if (r.value.id !== fileId) problems.push({ ...problem("STORY_ID_MISMATCH", `/stories/${fileId}/id`, `Story id "${r.value.id}" does not match its file name "${fileId}.json".`, `Set "id": "${fileId}", or rename the file.`), file: f.file });
      stories[fileId] = r.value;
    }

    if (doc.value) {
      if (doc.value.id !== raw.dir) problems.push({ ...problem("DIAGRAM_ID_MISMATCH", "/id", `Diagram id "${doc.value.id}" does not match its folder "${raw.dir}".`, `Set "id": "${raw.dir}", or rename the folder.`), file: raw.doc.file });
      for (const id of Object.keys(stories)) if (!doc.value.stories.includes(id))
        problems.push({ ...problem("STORY_NOT_LISTED", `/stories/${id}`, `stories/${id}.json exists but diagram.json does not list it, so it is never shown.`, `Add "${id}" to "stories" in diagram.json, or delete the file.`, "warn"), file: storyFiles.get(id) });
    }

    const id = doc.value?.id ?? raw.dir;
    if (!doc.value || problems.some(p => p.severity === "error")) return { id, problems };

    const { bundle: b, missing } = bundle(doc.value, stories);
    for (const m of missing) {
      const failed = storyFiles.has(m);
      if (!failed) problems.push({ ...problem("STORY_FILE_MISSING", `/stories/${m}`, `diagram.json lists story "${m}" but stories/${m}.json does not exist.`, `Create stories/${m}.json, or remove "${m}" from "stories".`), file: raw.doc.file });
    }
    if (missing.length) return { id, problems };

    const runtime = fromJson(b, decisionList);
    const refProblems = validateDiagram(runtime).map(p => ({ ...p, file: fileFor(p, raw.doc.file, storyFiles) }));
    problems.push(...refProblems);
    problems.push(...stateProblems(b).map(p => ({ ...p, file: fileFor(p, raw.doc.file, storyFiles) })));
    problems.push(...provenanceProblems(b, decisions, refs, opt).map(p => ({ ...p, file: fileFor(p, raw.doc.file, storyFiles) })));
    // Layout needs every reference to resolve, so only hand on a diagram whose references are sound.
    const sound = !refProblems.some(p => p.severity === "error");
    return { id, problems, bundle: b, diagram: sound ? runtime : undefined };
  });

  const ids = new Set(diagrams.map(d => d.id));
  order.forEach((id, i) => {
    if (!ids.has(id)) top.push({ ...problem("PROJECT_ORDER_UNKNOWN", `/order/${i}`, `project.json lists diagram "${id}", which does not exist.`, `Remove it, or use one of: ${[...ids].join(", ")}.`, "warn"), file: project.project!.file });
  });

  const all = [...top, ...diagrams.flatMap(d => d.problems)];
  return { ok: !all.some(p => p.severity === "error"), problems: top, diagrams };
}
