/**
 * The `archstory` command: one entry point for every check and tool.
 *   archstory <command> [--root <dir>] [--json] [command options]
 *
 * --root defaults to the current directory. Every command except `new` and `schema:json` needs a project there
 * (a project.json), written for this archstory: its schemaVersion and installed skill must match, or the
 * command stops with PROJECT_VERSION_MISMATCH / SKILL_VERSION_MISMATCH (except `migrate`, which fixes them). --json prints exactly one object { ok, problems: Problem[], ...extra } on stdout.
 * Exit code: 0 without errors (warnings allowed), 1 with errors, 2 when the command crashed.
 * After each project command that passed the version gate (and after a successful migrate) the dispatcher appends
 * one event to work/runs/<run>/events.jsonl, opening a run in work/state.json when none is open (tools/run-log.ts).
 */
import { resolve } from "node:path";
import { formatProblem, problem, type Problem } from "../schema/problem";
import { buildCommand } from "./build";
import { option, type Command, type CommandContext, type CommandResult } from "./command";
import { devCommand } from "./dev";
import { exportSchema } from "./export-schema";
import { ingestCommand } from "./ingest";
import { lintDiagram } from "./lint";
import { migrateCommand } from "./migrate";
import { newCommand } from "./new";
import { loadProject, type RawProject } from "./project";
import { logEvent } from "./run-log";
import { shotsCommand } from "./shots";
import { validateProject } from "./validate";
import { versionProblems } from "./versions";

const summary = (name: string, problems: Problem[], detail: string) => {
  const errors = problems.filter(p => p.severity === "error").length;
  return `${name}: ${detail}${detail ? ", " : ""}${errors} error(s), ${problems.length - errors} warning(s)`;
};

async function check(command: "validate" | "lint", { args, project }: CommandContext): Promise<CommandResult> {
  const only = option(args, "diagram");
  const release = args.includes("--release");
  const scoped: RawProject = { ...project!, diagrams: project!.diagrams.filter(d => !only || d.dir === only) };
  const result = validateProject(scoped, { release });
  let problems: Problem[];
  let checked: string[];

  if (command === "validate") {
    problems = [...result.problems, ...result.diagrams.flatMap(d => d.problems)];
    checked = result.diagrams.map(d => d.id);
  } else {
    // Lint needs a valid diagram; report validation errors instead of linting a broken one.
    problems = [];
    checked = [];
    for (const d of result.diagrams) {
      if (!d.diagram) { problems.push({ code: "NOT_VALID", severity: "error", path: "/", file: `diagrams/${d.id}`, message: `Diagram "${d.id}" does not validate, so it was not linted.`, hint: "Run validate first and fix its errors." }); continue; }
      problems.push(...lintDiagram(d.diagram).map(p => ({ ...p, file: `diagrams/${d.id}/diagram.json` })));
      checked.push(d.id);
    }
  }
  return { ok: true, checked, problems, text: [`${summary(command, problems, `${checked.length} diagram(s)`)}${release ? " [release]" : ""}.`] };
}

export const commands: Record<string, Command> = {
  validate: { needsProject: true, usage: "validate [--diagram <id>] [--release]", run: ctx => check("validate", ctx) },
  lint: { needsProject: true, usage: "lint [--diagram <id>]", run: ctx => check("lint", ctx) },
  dev: { needsProject: true, usage: "dev [--port 5173]", run: devCommand },
  build: { needsProject: true, usage: "build", run: buildCommand },
  ingest: { needsProject: true, usage: "ingest <file.md|file.docx> [--id <id>] [--kind design|notes|requirement] [--replace]", run: ingestCommand },
  migrate: { needsProject: true, usage: "migrate", run: migrateCommand },
  shots: { needsProject: true, usage: "shots [--diagram <id>] [--story <id>] [--size desktop|phone] [--target stage|canvas] [--out shots] [--channel msedge|chrome]", run: shotsCommand },
  new: { needsProject: false, usage: "new [<dir>] [--from <tarball> | --registry <url>] [--no-install]", run: newCommand },
  "schema:json": { needsProject: false, usage: "schema:json", run: async () => exportSchema() }
};

const usage = () => ["usage: archstory <command> [--root <dir>] [--json]", ...Object.values(commands).map(c => `  archstory ${c.usage}`)].join("\n");

export interface CliRun { exitCode: number; result: CommandResult; text: string }

/** Runs one command in-process. Never exits and never prints; `text` is what `main` prints. */
export async function runCli(argv: string[], cwd = process.cwd()): Promise<CliRun> {
  const json = argv.includes("--json");
  const rootArg = option(argv, "root");
  const root = resolve(cwd, rootArg ?? ".");
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") i++; // skip its value too
    else if (argv[i] !== "--json" && argv[i] !== "--help") rest.push(argv[i]);
  }
  const [name, ...args] = rest;

  const finish = (raw: CommandResult, extraText: string[] = []): CliRun => {
    const { text = [], ok: _claimed, ...fields } = raw; // ok is recomputed, so a command can't disagree with its problems
    const result: CommandResult = { ok: !raw.problems.some(p => p.severity === "error"), ...fields };
    const exitCode = result.ok ? 0 : 1;
    const out = json ? JSON.stringify(result, null, 2) : [...result.problems.map(formatProblem), ...text, ...extraText].join("\n");
    return { exitCode, result, text: out };
  };

  if (argv.includes("--root") && (rootArg === undefined || rootArg.startsWith("--"))) {
    return finish({ ok: false, problems: [problem("COMMAND_USAGE", "/", "--root needs a folder after it.", "Pass a folder: `--root <dir>`, or leave --root out to use the current folder.")] });
  }
  if (argv.includes("--help") && (!name || commands[name])) {
    return finish({ ok: true, problems: [], commands: Object.keys(commands), text: [name ? `usage: archstory ${commands[name].usage} [--root <dir>] [--json]` : usage()] });
  }
  const command = name ? commands[name] : undefined;
  if (!command) {
    const message = name ? `Unknown command "${name}".` : "No command given.";
    return finish({ ok: false, problems: [problem("COMMAND_UNKNOWN", "/", message, `Use one of: ${Object.keys(commands).join(", ")}.`)] }, [usage()]);
  }

  // One event per project command, written here and nowhere else (commands stay pure). Only a project at this
  // archstory's version is logged, since another version's work/ may not be in the format written here.
  let gatePassed = false;
  const log = async (problems: Problem[]): Promise<Problem[]> => {
    const page = option(args, "diagram");
    return logEvent(root, {
      command: name,
      ...(page ? { page } : {}),
      ok: !problems.some(p => p.severity === "error"),
      problems: [...new Set(problems.map(p => p.code))].sort()
    });
  };

  try {
    let project: RawProject | undefined;
    if (command.needsProject) {
      project = await loadProject(root);
      if (!project.project) {
        return finish({ ok: false, problems: [problem("PROJECT_NOT_FOUND", "/", `No project.json in ${root}.`, "Run `archstory new`, or pass `--root <project>`.")] });
      }
      // A project written for another archstory would be misread; migrate is the one command that fixes it.
      const versions = name === "migrate" ? [] : versionProblems(root, project);
      if (versions.length) return finish({ ok: false, problems: versions });
      gatePassed = name !== "migrate"; // migrate is logged only after it succeeded, below
    }
    const result = await command.run({ root, args, json, cwd, project });
    const migrated = name === "migrate" && !result.problems.some(p => p.severity === "error");
    if (gatePassed || migrated) result.problems = [...result.problems, ...await log(result.problems)];
    return finish(result);
  } catch (e) {
    const failed = [problem("COMMAND_FAILED", "/", `${name} failed: ${e instanceof Error ? e.message : String(e)}`, "If the message names an input (a file, an option), fix it and run again; otherwise report it as a bug with this output.")];
    if (gatePassed) {
      try { failed.push(...await log(failed)); } catch { /* the crash is the problem to report, not the log */ }
    }
    const run = finish({ ok: false, problems: failed });
    if (!json && e instanceof Error && e.stack) run.text += `\n${e.stack}`;
    return { ...run, exitCode: 2 };
  }
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const run = await runCli(argv);
  if (run.text) (run.exitCode === 2 && !argv.includes("--json") ? process.stderr : process.stdout).write(run.text + "\n");
  return run.exitCode;
}
