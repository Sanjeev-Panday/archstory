/**
 * `archstory migrate`: brings a project's files up to this archstory's SCHEMA_VERSION, then reinstalls the skill.
 *   archstory migrate [--root <dir>] [--json]
 *
 * Steps run in order, each from version N to N+1, on an in-memory copy of project.json and every top-level
 * work/*.json; a step may read other project files (such as source/design.md) but never writes them.
 * A step only adds or changes structure (such as version numbers); it never writes prose.
 * Files are written, through formatJson, only after every step has succeeded; only changed files are written.
 */
import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { SCHEMA_VERSION } from "../schema/project";
import { problem, type Problem } from "../schema/problem";
import type { CommandContext, CommandResult } from "./command";
import { ingestMarkdown } from "./ingest";
import { formatJson } from "./json-format";
import { installSkill, PACKAGE_VERSION } from "./skill";
import { projectVersion, versionProblems } from "./versions";

/** Project files by path relative to the root: "project.json", "work/<name>.json". */
export type ProjectFiles = Map<string, Record<string, unknown>>;
/** Reads a project file by its path relative to the root: its text, or undefined when there is none. */
export type ReadFile = (path: string) => string | undefined;
export interface Migration { id: string; from: number; to: number; run(files: ProjectFiles, read: ReadFile): void }

/** Returns obj with key set to value, placed after $schema (or first) when it is new. Never overwrites a different value. */
function withField(path: string, obj: Record<string, unknown>, key: string, value: unknown): Record<string, unknown> {
  if (key in obj) {
    if (obj[key] === value) return obj;
    throw new Error(`${path} already has "${key}": ${JSON.stringify(obj[key])}; migrate would overwrite it with ${JSON.stringify(value)}. Rename that field, then run migrate again.`);
  }
  const { $schema, ...rest } = obj;
  return { ...($schema === undefined ? {} : { $schema }), [key]: value, ...rest };
}

/** Returns obj with key changed from `from` to `to` in place (added when missing). Never overwrites any other value. */
function bumpField(path: string, obj: Record<string, unknown>, key: string, from: number, to: number): Record<string, unknown> {
  if (!(key in obj)) return withField(path, obj, key, to);
  if (obj[key] === to) return obj;
  if (obj[key] !== from) throw new Error(`${path} has "${key}": ${JSON.stringify(obj[key])}, not ${from}; migrate would overwrite it with ${to}. Fix that field, then run migrate again.`);
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, k === key ? to : v]));
}

/** Ordered: each step's `from` is the previous step's `to`. */
export const MIGRATIONS: Migration[] = [
  {
    id: "1-add-versions",
    from: 0,
    to: 1,
    run(files) {
      for (const [path, json] of files) files.set(path, withField(path, json, path === "project.json" ? "schemaVersion" : "version", 1));
    }
  },
  {
    // The source index holds several sources, each with a hash per section (story 6); a Phase 0 index
    // ({ source, sections }) becomes the entry "design", re-indexed from source/design.md.
    id: "2-multi-source-index",
    from: 1,
    to: 2,
    run(files, read) {
      for (const [path, json] of files) {
        let next = bumpField(path, json, path === "project.json" ? "schemaVersion" : "version", 1, 2);
        if (path === "work/source-index.json" && "source" in next) {
          if (next.source !== "source/design.md") throw new Error(`${path} names the source ${JSON.stringify(next.source)}; migrate converts only source/design.md. Move the file there (or ingest it again), then run migrate again.`);
          const text = read("source/design.md");
          if (text === undefined) throw new Error(`${path} lists source/design.md, which is missing, so it cannot be re-indexed. Restore the file, or delete ${path} and ingest the design again, then run migrate again.`);
          next = { version: 2, sources: [ingestMarkdown(text).entry] };
        }
        files.set(path, next);
      }
    }
  }
];

/** Runs every step from `from` up to SCHEMA_VERSION on the files, in place. Returns the ids of the steps run. */
export function runMigrations(files: ProjectFiles, from: number, migrations = MIGRATIONS, to = SCHEMA_VERSION, read: ReadFile = () => undefined): string[] {
  const applied: string[] = [];
  let v = from;
  while (v < to) {
    const step = migrations.find(m => m.from === v);
    if (!step) throw new Error(`No migrate step from version ${v}.`);
    step.run(files, read);
    applied.push(step.id);
    v = step.to;
  }
  return applied;
}

/** project.json plus every top-level work/*.json, parsed. Unreadable files come back as problems. */
async function readProjectFiles(root: string): Promise<{ files: ProjectFiles; problems: Problem[] }> {
  const work = join(root, "work");
  const names = existsSync(work) ? (await readdir(work, { withFileTypes: true })).filter(e => e.isFile() && e.name.endsWith(".json")).map(e => `work/${e.name}`).sort() : [];
  const files: ProjectFiles = new Map();
  const problems: Problem[] = [];
  for (const path of ["project.json", ...names]) {
    try {
      const json: unknown = JSON.parse(await readFile(join(root, path), "utf8"));
      if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("not a JSON object");
      files.set(path, json as Record<string, unknown>);
    } catch (e) {
      problems.push({ ...problem("MIGRATE_UNREADABLE", "/", `${path} is not a JSON object (${(e as Error).message}), so the project was not migrated.`, "Fix the file's JSON (or move it out of work/), then run `archstory migrate` again."), file: path });
    }
  }
  return { files, problems };
}

export async function migrateCommand({ root }: CommandContext): Promise<CommandResult> {
  const { files, problems } = await readProjectFiles(root);
  if (problems.length) return { ok: false, problems };

  const from = projectVersion(files.get("project.json"));
  if (!(from <= SCHEMA_VERSION)) { // newer, or not a number: never guess
    return { ok: false, problems: versionProblems(root, { root, project: { file: "project.json", json: files.get("project.json") }, diagrams: [] }).filter(p => p.code === "PROJECT_VERSION_MISMATCH") };
  }

  const before = new Map([...files].map(([path, json]) => [path, formatJson(json)]));
  const read: ReadFile = path => {
    const file = join(root, path);
    const rel = relative(root, file);
    if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`migrate reads only files under the project root, not ${path}.`);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  };
  const applied = runMigrations(files, from, MIGRATIONS, SCHEMA_VERSION, read);
  const written: string[] = [];
  for (const [path, json] of files) {
    const text = formatJson(json);
    if (text === before.get(path)) continue;
    await writeFile(join(root, path), text);
    written.push(path);
  }
  const skill = await installSkill(root);
  const text = [
    applied.length ? `migrate: ${applied.join(", ")} → version ${SCHEMA_VERSION}; wrote ${written.join(", ") || "nothing"}.` : `migrate: already at version ${SCHEMA_VERSION}.`,
    `migrate: installed the skill for archstory ${PACKAGE_VERSION} → ${skill}`
  ];
  return { ok: true, applied, written, skill, version: SCHEMA_VERSION, problems: [], text };
}
