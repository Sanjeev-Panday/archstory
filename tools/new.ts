/**
 * `archstory new [<dir>] [--from <tarball> | --registry <url>] [--no-install]`: one command from an empty
 * folder to a project ready to author. It writes the scaffold (`templateFiles`, from template/ plus a
 * package.json pinning this archstory), installs the skill, runs `npm install` and prints the next step.
 * It checks everything before writing anything, so a refusal changes nothing. Runs outside a project, so
 * the dispatcher logs no event for it.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";
import { SCHEMA_VERSION } from "../schema/project";
import { problem, type Problem } from "../schema/problem";
import { option, positionals, type CommandContext, type CommandResult } from "./command";
import { formatJson } from "./json-format";
import { installSkill, PACKAGE_VERSION, SKILL_DIR } from "./skill";
import { PACKAGE_ROOT } from "./vite-project";

const TEMPLATE = join(PACKAGE_ROOT, "template");
/** Folders the scaffold creates; an existing one is fine, since nothing is written into it. */
const DIRS = ["diagrams", "source", "work"];

export interface NewOptions { dir: string; pin: string; registry?: string }
export interface TemplateFile { path: string; content: string }

/**
 * Every file `new` writes, relative to the project folder (the skill is installed separately). This is the
 * template step later epics extend (Epic 9 adds the MCP config here).
 */
export function templateFiles({ dir, pin, registry }: NewOptions): TemplateFile[] {
  const name = basename(dir).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+|-+$/g, "") || "design-project";
  const files: TemplateFile[] = [
    { path: "package.json", content: formatJson({ name, private: true, dependencies: { archstory: pin } }) },
    { path: "project.json", content: formatJson({ $schema: "./node_modules/archstory/schema/json/project.schema.json", schemaVersion: SCHEMA_VERSION, title: basename(dir) || "Architecture Stories", order: [] }) },
    { path: "decisions.json", content: readFileSync(join(TEMPLATE, "decisions.json"), "utf8") },
    // npm pack leaves out files named .gitignore, so the template holds it as `gitignore`.
    { path: ".gitignore", content: readFileSync(join(TEMPLATE, "gitignore"), "utf8") },
    { path: "README.md", content: readFileSync(join(TEMPLATE, "README.md"), "utf8") }
  ];
  if (registry) files.push({ path: ".npmrc", content: `registry=${registry}\n` });
  return files;
}

/** The `version` in an npm pack tarball's package/package.json, or why it can't be read. */
export function tarballVersion(file: string): { name?: string; version?: string; error?: string } {
  let tar: Buffer;
  try { tar = gunzipSync(readFileSync(file)); } catch (e) { return { error: `cannot read it as a .tgz (${(e as Error).message})` }; }
  for (let at = 0; at + 512 <= tar.length;) {
    const field = (from: number, length: number) => tar.subarray(at + from, at + from + length).toString("utf8").replace(/\0.*$/s, "");
    const name = field(0, 100);
    if (!name) break; // end-of-archive block
    const size = parseInt(field(124, 12).trim() || "0", 8);
    const path = [field(345, 155), name].filter(Boolean).join("/");
    if (path === "package/package.json") {
      try {
        const pkg = JSON.parse(tar.subarray(at + 512, at + 512 + size).toString("utf8"));
        return { name: pkg.name, version: pkg.version };
      } catch { return { error: "its package.json is not valid JSON" }; }
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return { error: "it has no package/package.json, so it was not made by npm pack" };
}

const usage = (message: string) => problem("COMMAND_USAGE", "/", message, "Use `archstory new [<dir>] [--from <tarball> | --registry <url>] [--no-install]`.");

export async function newCommand({ root, args, cwd }: CommandContext): Promise<CommandResult> {
  const fail = (...problems: Problem[]): CommandResult => ({ ok: false, problems });
  const from = option(args, "from");
  const registry = option(args, "registry");
  const install = !args.includes("--no-install");
  const dirs = positionals(args, ["from", "registry"]);
  for (const flag of ["from", "registry"]) {
    const value = option(args, flag);
    if (args.includes(`--${flag}`) && (value === undefined || value.startsWith("--"))) return fail(usage(`--${flag} needs a value after it.`));
  }
  if (from !== undefined && registry !== undefined) return fail(usage("--from and --registry are alternatives; pass one."));
  if (dirs.length > 1) return fail(usage(`One folder only; got ${dirs.join(", ")}.`));
  if (registry !== undefined && !/^https?:\/\/\S+$/.test(registry)) return fail(usage(`--registry "${registry}" is not an http(s) URL.`));

  const dir = dirs.length ? resolve(cwd, dirs[0]) : root;
  const rel = relative(cwd, dir);
  const shown = !rel ? "." : rel.startsWith("..") ? dir : rel; // how messages name the folder
  if (existsSync(dir) && !statSync(dir).isDirectory()) return fail(usage(`${shown} is a file, not a folder.`));
  if (existsSync(join(dir, "project.json"))) {
    return fail(problem("PROJECT_EXISTS", "/", `${shown} already holds a project (project.json).`, "Run archstory commands there instead (`npx archstory validate`), or `npx archstory migrate` to upgrade it; pick another folder for a new project."));
  }

  let pin = PACKAGE_VERSION;
  if (from !== undefined) {
    const tarball = resolve(cwd, from);
    const read = existsSync(tarball) ? tarballVersion(tarball) : { error: "the file does not exist" };
    const why = read.error ?? (read.name !== "archstory" ? `it is the package "${read.name}", not archstory`
      : read.version !== PACKAGE_VERSION ? `it holds archstory ${read.version}, but this is archstory ${PACKAGE_VERSION}` : undefined);
    if (why) {
      return fail(problem("NEW_FROM_INVALID", "/", `--from ${from}: ${why}.`, `Pass a tarball made by \`npm pack\` in the archstory repo, and run new from that same tarball: \`npx --package ${from} archstory new ${shown} --from ${from}\`.`));
    }
    pin = `file:${relative(dir, tarball).split("\\").join("/")}`;
  }

  const files = templateFiles({ dir, pin, registry });
  const taken = [
    ...files.map(f => f.path).filter(p => existsSync(join(dir, p))),
    ...DIRS.filter(d => existsSync(join(dir, d)) && !statSync(join(dir, d)).isDirectory()),
    ...(existsSync(join(dir, SKILL_DIR)) ? [SKILL_DIR] : [])
  ];
  if (taken.length) {
    return fail(problem("NEW_FILE_EXISTS", "/", `${shown} already has ${taken.join(", ")}, which a new project would overwrite.`, "Create the project in an empty folder (`archstory new <dir>`), or move those files out of the way first."));
  }

  for (const d of DIRS) await mkdir(join(dir, d), { recursive: true });
  for (const f of files) await writeFile(join(dir, f.path), f.content);
  const skill = await installSkill(dir);
  const written = [...files.map(f => f.path), ...DIRS.map(d => `${d}/`), skill];

  const problems: Problem[] = [];
  if (install) {
    try {
      await promisify(execFile)("npm", ["install", "--no-audit", "--no-fund"], { cwd: dir, shell: process.platform === "win32", maxBuffer: 64 * 1024 * 1024 });
    } catch (e) {
      const { stderr, message } = e as { stderr?: string; message: string };
      problems.push(problem("NEW_INSTALL_FAILED", "/", `npm install failed in ${shown}: ${(stderr || message).trim().split("\n").slice(-3).join(" ")}`, `The project files are written. ${from === undefined && registry === undefined ? `It pins archstory ${PACKAGE_VERSION} from the default npm registry; until your feed has it, pin a tarball instead: delete ${shown} and run \`archstory new ${shown} --from <archstory tarball>\`, or pass \`--registry <feed url>\`. Otherwise fix` : "Fix"} the cause (network, feed access${registry ? " in .npmrc" : ""}), then run \`npm install\` in ${shown}.`));
    }
  }
  const ready = install && !problems.length;
  const next = `Next: ${ready ? "" : `run \`npm install\` in ${shown}, then `}open ${shown} in your agent (Claude Code or GitHub Copilot) and give it a design document, or ask it to capture a design from conversation.`;
  return { ok: true, problems, dir, written, skill, installed: ready, next, text: [`Created the project in ${shown}.`, next] };
}
