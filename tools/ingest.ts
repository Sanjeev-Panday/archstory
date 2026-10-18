/**
 * Adds a source to the project: source/<id>.md, with a stable id on every heading ("## 2.1 Order Service {#s-2-1}"),
 * and its entry in work/source-index.json, which `validate` uses to check every `ref`.
 *   archstory ingest <file.md|file.docx> [--id <id>] [--kind design|notes|requirement] [--replace] [--root <dir>] [--json]
 *
 * The id defaults to the kind, and the kind to "design"; an id that is not a kind needs --kind. Re-ingesting
 * a file under its id updates the entry; a different file (another name) needs --replace. Every check runs
 * before anything is written.
 *
 * Markdown is used as is. .docx goes through mammoth (to HTML) and turndown (to Markdown).
 * Ids: numbered headings get "s-" plus the number ("7.6.6" → "s-7-6-6"); others get "s-" plus a slug of
 * the title. An id already on a heading is kept, so re-ingesting an ingested file changes nothing.
 * Every section and the source get a sha256, so a later change to the content can be detected.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { SCHEMA_VERSION } from "../schema/project";
import { problem, type Problem } from "../schema/problem";
import { SourceId, SourceIndex, SourceKind, type SourceEntry } from "../schema/run";
import { option, positionals, type CommandContext, type CommandResult } from "./command";
import { formatJson } from "./json-format";
import { CLASH_HINT, DESIGN, INDEX_FILE, sourceClashes, sourceFile } from "./sources";

export { INDEX_FILE } from "./sources";

export interface IngestResult {
  markdown: string;
  entry: SourceEntry;
  warnings: string[];
}

type Section = SourceEntry["sections"][number];

export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const ATX = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const SETEXT = /^\s{0,3}(=+|-+)\s*$/;
const ANCHOR = /\s*\{#([A-Za-z][\w-]*)\}\s*$/;
// "7.6.6 Title", "1. Title", "A.2 Title" (appendix). Converted .docx often escapes the dot: "1\. Title".
const NUMBERED = /^(\d+(?:\.\d+)*|[A-Z](?:\.\d+)+)(\\?\.)?\s+(\S.*)$/;

const slug = (s: string) => s.toLowerCase().replace(/[`*_~[\]()]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");

/** Adds section ids to a Markdown document and lists its sections with their hashes. Pure; used by the CLI, migrate and the tests. */
export function ingestMarkdown(input: string, id = DESIGN, kind: SourceKind = "design"): IngestResult {
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const sections: Omit<Section, "hash">[] = [];
  const bodies: string[][] = []; // the body lines of each section, in order
  let body: string[] | undefined; // of the section being read; undefined before the first heading
  const emit = (line: string) => { out.push(line); body?.push(line); };
  const used = new Set<string>();
  const numbers = new Set<string>();
  const warnings: string[] = [];
  let fence: string | undefined;
  let start = 0;
  if (lines[0]?.trim() === "---") { // YAML front matter: copied, never indexed
    const end = lines.indexOf("---", 1);
    if (end > 0) { out.push(...lines.slice(0, end + 1)); start = end + 1; }
  }

  const heading = (level: number, raw: string, line: number) => {
    const anchor = raw.match(ANCHOR);
    const text = (anchor ? raw.slice(0, anchor.index) : raw).trim();
    let m = text.match(NUMBERED);
    if (m && /^\d{3,}$/.test(m[1]) && !m[2]) m = null; // "2026 Roadmap" is a title, not section 2026
    const number = m?.[1];
    const title = (m ? m[3] : text).trim();
    if (!title) { warnings.push(`line ${line}: empty heading, skipped.`); const kept = `${"#".repeat(level)} ${raw}`.trimEnd(); body?.push(kept); return kept; }
    let sid = anchor?.[1] ?? `s-${number ? number.toLowerCase().replace(/\./g, "-") : slug(title) || "section"}`;
    if (used.has(sid)) {
      if (anchor) warnings.push(`line ${line}: id "${sid}" is used twice; renamed.`);
      let n = 2;
      while (used.has(`${sid}-${n}`)) n++;
      sid = `${sid}-${n}`;
    }
    used.add(sid);
    if (number) {
      if (numbers.has(number)) warnings.push(`line ${line}: section number ${number} appears twice; refs to "${number}" are ambiguous, use the id "${sid}".`);
      numbers.add(number);
    }
    sections.push({ id: sid, ...(number ? { number } : {}), title });
    body = [];
    bodies.push(body);
    const shown = m ? `${number}${m[2] ? "." : ""} ${title}` : text; // unescapes "1\." from converted Word files
    return `${"#".repeat(level)} ${shown} {#${sid}}`;
  };

  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    const f = line.match(FENCE);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = undefined;
      emit(line);
      continue;
    }
    if (fence) { emit(line); continue; }

    const atx = line.match(ATX);
    if (atx) { out.push(heading(atx[1].length, atx[2], i + 1)); continue; }

    // Setext ("Title" underlined with === or ---): rewritten as an ATX heading so the id has a place to go.
    const next = lines[i + 1];
    if (next !== undefined && SETEXT.test(next) && isParagraphLine(line) && (i === start || lines[i - 1].trim() === "")) {
      out.push(heading(next.trim()[0] === "=" ? 1 : 2, line.trim(), i + 1));
      i++;
      continue;
    }
    emit(line);
  }

  if (fence) warnings.push("A code fence is never closed; headings after it were not indexed.");
  // A file without headings has no sections: it is cited by its source id, and its hash covers it.
  if (sections.length && !sections.some(s => s.number)) warnings.push("No numbered headings. Refs will use ids such as \"" + sections[0].id + "\".");
  const markdown = out.join("\n").replace(/\n*$/, "\n");
  const hashed = sections.map((s, i) => ({ ...s, hash: sha256(trimBlank(bodies[i]).join("\n")) }));
  return { markdown, entry: { id, kind, hash: sha256(markdown), sections: hashed }, warnings };
}

/** The lines without blank lines at either end. */
function trimBlank(lines: string[]): string[] {
  let a = 0, b = lines.length;
  while (a < b && lines[a].trim() === "") a++;
  while (b > a && lines[b - 1].trim() === "") b--;
  return lines.slice(a, b);
}

function isParagraphLine(line: string): boolean {
  const t = line.trim();
  return t !== "" && !/^([-*+>|]|\d+[.)]\s|#|<)/.test(t);
}

/** Reads a design document as Markdown, converting .docx. */
export async function readSource(path: string): Promise<{ markdown: string; warnings: string[] }> {
  const ext = extname(path).toLowerCase();
  if ([".md", ".markdown", ".txt"].includes(ext)) return { markdown: await readFile(path, "utf8"), warnings: [] };
  if (ext === ".docx") {
    const [{ default: mammoth }, { default: TurndownService }, { gfm }] = await Promise.all([import("mammoth"), import("turndown"), import("turndown-plugin-gfm")]);
    const html = await mammoth.convertToHtml({ path });
    const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
    td.use(gfm);
    // mammoth wraps cell text in <p>; keep each cell on one line so the table stays a Markdown table.
    td.addRule("cellParagraph", {
      filter: n => n.nodeName === "P" && ["TD", "TH"].includes(n.parentNode?.nodeName ?? ""),
      replacement: (content, n) => content.trim() + (n.nextSibling ? "<br>" : "")
    });
    const markdown = td.turndown(html.value);
    const warnings = html.messages.map(m => `docx: ${m.message}`);
    return { markdown, warnings };
  }
  throw new Error(`Cannot ingest "${ext || path}". Use Markdown (.md) or Word (.docx); convert other formats (PDF, HTML) to Markdown first.`);
}

const usage = (message: string, hint: string): CommandResult =>
  ({ ok: false, problems: [problem("COMMAND_USAGE", "/", message, hint)] });
const KINDS = SourceKind.options.join("|");

/** Reads work/source-index.json: undefined when there is none, a problem when it is not a valid index. */
async function readIndex(root: string): Promise<{ index?: SourceIndex; problem?: Problem }> {
  const path = join(root, INDEX_FILE);
  if (!existsSync(path)) return {};
  let detail: string;
  try {
    const r = SourceIndex.safeParse(JSON.parse(await readFile(path, "utf8")));
    if (r.success) return { index: r.data };
    const issue = r.error.issues[0];
    detail = `${issue.message} at /${issue.path.join("/")}`;
  } catch (e) {
    detail = (e as Error).message;
  }
  return { problem: { ...problem("SOURCE_INDEX_INVALID", "/", `${INDEX_FILE} is not a source index for version ${SCHEMA_VERSION} (${detail}), so nothing was ingested.`, `Run \`archstory migrate\` if the project is older; otherwise delete ${INDEX_FILE} and ingest every source again.`), file: INDEX_FILE } };
}

/** `archstory ingest <file> [--id <id>] [--kind <kind>] [--replace]`: writes source/<id>.md and its entry in work/source-index.json. */
export async function ingestCommand({ root, args, cwd }: CommandContext): Promise<CommandResult> {
  const [input] = positionals(args, ["id", "kind"]);
  if (!input) return usage("ingest needs the document to read.", `Pass its path: \`archstory ingest <file.md|file.docx> [--id <id>] [--kind ${KINDS}]\`.`);
  for (const name of ["id", "kind"]) {
    const v = option(args, name);
    if (args.includes(`--${name}`) && (v === undefined || v.startsWith("--"))) return usage(`--${name} needs a value.`, `Pass one: \`--${name} <${name === "kind" ? KINDS : "id"}>\`.`);
  }
  const kindArg = option(args, "kind");
  if (kindArg !== undefined && !SourceKind.safeParse(kindArg).success) return usage(`Unknown kind "${kindArg}".`, `Use one of: ${SourceKind.options.join(", ")}.`);
  const id = option(args, "id") ?? kindArg ?? DESIGN;
  const kind = (kindArg ?? (SourceKind.safeParse(id).success ? id : undefined)) as SourceKind | undefined;

  const existing = await readIndex(root);
  if (existing.problem) return { ok: false, problems: [existing.problem] };
  const sources = existing.index?.sources ?? [];

  const read = await readSource(resolve(cwd, input));
  const result = ingestMarkdown(read.markdown, id, kind ?? "notes"); // kind is checked below, after the clash
  const from = basename(input);
  const entry: SourceEntry = { id, kind: kind ?? "notes", from, hash: result.entry.hash, sections: result.entry.sections };
  const next = [...sources.filter(s => s.id !== id), entry].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // A clash is reported before the id's format, so `--id 1` says why "1" can never be a source id.
  const clashes = sourceClashes(next).filter(c => c.id === id || id === DESIGN);
  if (clashes.length) return { ok: false, problems: clashes.map(c => problem("SOURCE_ID_CLASH", "/", `${c.message} Nothing was ingested.`, CLASH_HINT)) };
  if (!kind) return usage(`The source "${id}" needs a kind.`, `Say what it is: \`--kind ${KINDS}\`.`);
  if (!SourceId.safeParse(id).success) return usage(`"${id}" is not a source id.`, "Use lowercase letters, digits and hyphens, starting with a letter, e.g. `--id notes`.");
  const taken = sources.find(s => s.id === id);
  if (taken?.from && taken.from !== from && !args.includes("--replace")) {
    return { ok: false, problems: [{ ...problem("SOURCE_ID_TAKEN", "/", `The source "${id}" was ingested from ${taken.from}, not ${from}, so nothing was ingested.`, `Pass --replace to make ${from} the source "${id}", or pass another --id to add it as a new source.`), file: INDEX_FILE }] };
  }

  const file = sourceFile(id);
  const index: SourceIndex = { version: SCHEMA_VERSION, sources: next };
  for (const [path, text] of [[file, result.markdown], [INDEX_FILE, formatJson(index)]]) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }

  const warnings = [...read.warnings, ...result.warnings];
  const problems = warnings.map(w => problem("INGEST_WARNING", "/", w, "Fix what the warning names in the document and ingest again, or accept it as is.", "warn"));
  const where = relative(cwd, root) || ".";
  return { ok: true, id, kind, source: file, sections: entry.sections, warnings, problems, text: [`ingest: ${id} (${kind}), ${entry.sections.length} section(s) → ${join(where, file)}, ${join(where, INDEX_FILE)}`] };
}
