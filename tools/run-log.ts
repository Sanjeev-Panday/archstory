/**
 * The project's run log: work/state.json names the open run, and work/runs/<run>/events.jsonl gets one
 * line per project command. Only the dispatcher (tools/cli.ts) calls this; commands never write these files.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { problem, type Problem } from "../schema/problem";
import { SCHEMA_VERSION } from "../schema/project";
import { RunState, type RunEvent } from "../schema/run";
import { formatJson } from "./json-format";

/** `<yyyymmdd-hhmm>-<4 hex>`, in UTC. */
export function newRunId(now: Date): string {
  const stamp = now.toISOString(); // 2026-10-16T09:12:03.512Z
  return `${stamp.slice(0, 10).replaceAll("-", "")}-${stamp.slice(11, 13)}${stamp.slice(14, 16)}-${randomBytes(2).toString("hex")}`;
}

/**
 * Appends one event under the open run, opening a run (and writing work/state.json) when there is none.
 * A state file that is not valid JSON or not a RunState is reported as RUN_STATE_INVALID, and nothing is written.
 */
export async function logEvent(root: string, event: Omit<RunEvent, "time">, now = new Date()): Promise<Problem[]> {
  const work = join(root, "work");
  const stateFile = join(work, "state.json");
  let state: RunState = { version: SCHEMA_VERSION };
  if (existsSync(stateFile)) {
    let reason: string | undefined;
    try {
      const parsed = RunState.safeParse(JSON.parse(await readFile(stateFile, "utf8")));
      if (parsed.success) state = parsed.data;
      else reason = parsed.error.issues.map(i => `${i.path.join("/") || "/"}: ${i.message}`).join("; ");
    } catch (e) {
      reason = `not JSON (${(e as Error).message})`;
    }
    if (reason !== undefined) {
      return [{ ...problem("RUN_STATE_INVALID", "/", `work/state.json is not a valid run state (${reason}), so this command was not logged.`, "archstory writes this file; undo the hand edit, or delete work/state.json to open a new run."), file: "work/state.json" }];
    }
  }

  if (!state.currentRun) {
    state = { ...state, currentRun: newRunId(now) };
    await mkdir(work, { recursive: true });
    const tmp = `${stateFile}.${process.pid}.tmp`;
    await writeFile(tmp, formatJson(state));
    await rename(tmp, stateFile);
  }
  const dir = join(work, "runs", state.currentRun!);
  await mkdir(dir, { recursive: true });
  const line: RunEvent = { ...event, time: now.toISOString() };
  await appendFile(join(dir, "events.jsonl"), JSON.stringify(line) + "\n");
  return [];
}
