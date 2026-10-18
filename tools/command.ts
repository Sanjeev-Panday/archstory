/**
 * The contract between the `archstory` dispatcher (tools/cli.ts) and each command.
 * A command never exits, never reads process.argv and never prints; it returns a result.
 */
import type { Problem } from "../schema/problem";
import type { RawProject } from "./project";

/** `ok` is recomputed by the dispatcher from `problems`. `text` lines are printed only without --json. */
export interface CommandResult { ok: boolean; problems: Problem[]; [extra: string]: unknown; text?: string[] }
/** `args` are the command's own arguments (no command name, --root, --json or --help). Relative paths in them resolve against `cwd`. */
export interface CommandContext { root: string; args: string[]; json: boolean; cwd: string; project?: RawProject }
export interface Command { needsProject: boolean; usage: string; run(ctx: CommandContext): Promise<CommandResult> }

/** Reads `--<name> <value>` from a command's arguments. */
export const option = (args: string[], name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
/** Positional arguments: everything that is neither an option nor the value of one of `valued`. */
export const positionals = (args: string[], valued: string[] = []) =>
  args.filter((a, i) => !a.startsWith("--") && !valued.some(v => args[i - 1] === `--${v}`));
