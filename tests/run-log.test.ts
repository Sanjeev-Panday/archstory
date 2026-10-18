/**
 * The run log the dispatcher writes: work/state.json opens a run, and every project command appends one
 * event to work/runs/<run>/events.jsonl. Every case runs through runCli on a temp copy of the example.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SCHEMA_VERSION } from "../schema/project";
import { RunEvent, RunId, RunState } from "../schema/run";
import { runCli } from "../tools/cli";
import { newRunId } from "../tools/run-log";
import { SKILL_DIR, SKILL_SOURCE } from "../tools/skill";
import { codes, copyOfExample, readJson, root, tempDir } from "./helpers";

// The real exportSchema rewrites the committed schema/json/.
vi.mock("../tools/export-schema", () => ({ exportSchema: async () => ({ ok: true, problems: [], written: [] }) }));

const state = (dir: string) => RunState.parse(readJson(join(dir, "work/state.json")));
/** The events of the open run, each checked against RunEvent. */
function events(dir: string): RunEvent[] {
  const lines = readFileSync(join(dir, "work/runs", state(dir).currentRun!, "events.jsonl"), "utf8").split("\n");
  expect(lines.pop()).toBe(""); // every line ends with a newline
  return lines.map(l => RunEvent.parse(JSON.parse(l)));
}
const logged = (dir: string) => existsSync(join(dir, "work/state.json")) || existsSync(join(dir, "work/runs"));

/** Every title, name, summary, note and why text in the example: none of it may reach an event. */
function designText(dir: string): string[] {
  const out: string[] = [];
  const walk = (v: unknown, key = ""): void => {
    if (typeof v === "string") { if (["title", "name", "summary", "text", "note", "label", "body", "question", "basis", "choice", "rejectedBecause"].includes(key) && v.length > 3) out.push(v); return; }
    if (Array.isArray(v)) { v.forEach(x => walk(x, key)); return; }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  const diagrams = join(dir, "diagrams");
  for (const d of readdirSync(diagrams)) {
    walk(readJson(join(diagrams, d, "diagram.json")));
    for (const s of readdirSync(join(diagrams, d, "stories"))) walk(readJson(join(diagrams, d, "stories", s)));
  }
  walk(readJson(join(dir, "decisions.json")));
  return out;
}

describe("run log", () => {
  it("newRunId: <yyyymmdd-hhmm>-<4 hex> in UTC", () => {
    const id = newRunId(new Date("2026-10-16T23:59:30+05:00"));
    expect(RunId.parse(id)).toBe(id);
    expect(id.startsWith("20261016-1859-")).toBe(true);
  });

  it("the first command opens a run; the next one appends under the same id and leaves the state alone", async () => {
    const dir = copyOfExample();
    expect((await runCli(["validate", "--json", "--root", dir], root)).exitCode).toBe(0);
    const opened = readFileSync(join(dir, "work/state.json"), "utf8");
    expect(JSON.parse(opened)).toEqual({ version: SCHEMA_VERSION, currentRun: expect.stringMatching(/^\d{8}-\d{4}-[0-9a-f]{4}$/) });
    expect(events(dir)).toHaveLength(1);

    const lint = await runCli(["lint", "--json", "--diagram", "order-notifications", "--root", dir], root);
    expect(lint.exitCode).toBe(0);
    expect(readFileSync(join(dir, "work/state.json"), "utf8")).toBe(opened);
    expect(readdirSync(join(dir, "work/runs"))).toEqual([state(dir).currentRun]);
    const [first, second] = events(dir);
    expect(events(dir)).toHaveLength(2);
    expect(first).toEqual({ command: "validate", ok: true, problems: ["WHY_MISSING"], time: expect.any(String) });
    expect(second).toMatchObject({ command: "lint", page: "order-notifications", ok: true });
    expect(second.problems).toEqual(codes(lint.result.problems));
    expect(Date.parse(first.time)).toBeLessThanOrEqual(Date.parse(second.time));
    // The log carries no design text.
    const log = readFileSync(join(dir, "work/runs", state(dir).currentRun!, "events.jsonl"), "utf8");
    const text = designText(dir);
    expect(text.length).toBeGreaterThan(10);
    for (const t of text) expect(log).not.toContain(t);
    expect(log).not.toContain(dir);
  });

  it("does not change the command's result fields", async () => {
    const dir = copyOfExample();
    const before = (await runCli(["validate", "--json", "--root", dir], root)).result;
    const after = (await runCli(["validate", "--json", "--root", dir], root)).result;
    expect(after).toEqual(before);
  });

  it("page is the --diagram value, and absent without it", async () => {
    const dir = copyOfExample();
    await runCli(["validate", "--diagram", "order-notifications", "--root", dir], root);
    await runCli(["lint", "--root", dir], root);
    const [validate, lint] = events(dir);
    expect(validate.page).toBe("order-notifications");
    expect("page" in lint).toBe(false);
  });

  it("a failing command logs ok: false with its codes, unique and sorted", async () => {
    const dir = copyOfExample();
    const file = join(dir, "diagrams/order-notifications/diagram.json");
    const doc = readJson(file);
    delete doc.nodes;
    writeFileSync(file, JSON.stringify(doc));
    const run = await runCli(["validate", "--root", dir], root);
    expect(run.exitCode).toBe(1);
    const [event] = events(dir);
    expect(event.ok).toBe(false);
    expect(event.problems).toEqual(codes(run.result.problems));
    expect(event.problems.some(c => c.startsWith("SCHEMA_"))).toBe(true);
  });

  it("a crash logs COMMAND_FAILED, with the page", async () => {
    const dir = copyOfExample();
    const run = await runCli(["shots", "--diagram", "nope", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(2);
    expect(codes(run.result.problems)).toEqual(["COMMAND_FAILED"]);
    expect(events(dir)).toEqual([{ command: "shots", page: "nope", ok: false, problems: ["COMMAND_FAILED"], time: expect.any(String) }]);
  }, 60_000);

  describe("not logged", () => {
    it("schema:json, --help and an unknown command", async () => {
      const dir = copyOfExample();
      for (const argv of [["schema:json"], ["validate", "--help"], ["--help"], ["frob"], []]) {
        await runCli([...argv, "--json", "--root", dir], root);
        expect(logged(dir), argv.join(" ")).toBe(false);
      }
    });

    it("no project.json", async () => {
      const dir = tempDir();
      expect(codes((await runCli(["validate", "--json", "--root", dir], root)).result.problems)).toEqual(["PROJECT_NOT_FOUND"]);
      expect(existsSync(join(dir, "work"))).toBe(false);
    });

    it("PROJECT_VERSION_MISMATCH", async () => {
      const dir = copyOfExample();
      writeFileSync(join(dir, "project.json"), JSON.stringify({ ...readJson(join(dir, "project.json")), schemaVersion: SCHEMA_VERSION + 1 }));
      expect(codes((await runCli(["validate", "--json", "--root", dir], root)).result.problems)).toEqual(["PROJECT_VERSION_MISMATCH"]);
      expect(logged(dir)).toBe(false);
    });

    it("SKILL_VERSION_MISMATCH", async () => {
      const dir = copyOfExample();
      mkdirSync(join(dir, SKILL_DIR), { recursive: true });
      cpSync(join(SKILL_SOURCE, "SKILL.md"), join(dir, SKILL_DIR, "SKILL.md")); // unstamped
      expect(codes((await runCli(["lint", "--json", "--root", dir], root)).result.problems)).toEqual(["SKILL_VERSION_MISMATCH"]);
      expect(logged(dir)).toBe(false);
    });
  });

  describe("migrate", () => {
    it("is logged after it ran, so a pre-version project gets its state at the current version", async () => {
      const dir = copyOfExample();
      const j = readJson(join(dir, "project.json"));
      delete j.schemaVersion;
      writeFileSync(join(dir, "project.json"), JSON.stringify(j));
      writeFileSync(join(dir, "work/source-index.json"), JSON.stringify({ source: "source/design.md", sections: [] })); // Phase 0
      const run = await runCli(["migrate", "--json", "--root", dir], root);
      expect(run.exitCode).toBe(0);
      expect(run.result.written).toEqual(["project.json", "work/source-index.json"]);
      expect(state(dir).version).toBe(SCHEMA_VERSION);
      expect(events(dir)).toEqual([{ command: "migrate", ok: true, problems: [], time: expect.any(String) }]);
    });

    it("is not logged when it fails", async () => {
      const dir = copyOfExample();
      writeFileSync(join(dir, "work/facts.json"), "{ not json");
      expect(codes((await runCli(["migrate", "--json", "--root", dir], root)).result.problems)).toEqual(["MIGRATE_UNREADABLE"]);
      expect(logged(dir)).toBe(false);
    });
  });

  describe("RUN_STATE_INVALID", () => {
    for (const [what, content] of [["not JSON", "{ nope"], ["not a RunState", JSON.stringify({ version: SCHEMA_VERSION, currentRun: "today" })], ["another version", JSON.stringify({ version: SCHEMA_VERSION + 1 })]]) {
      it(`when work/state.json is ${what}: the command's result plus the error, nothing written`, async () => {
        const dir = copyOfExample();
        const file = join(dir, "work/state.json");
        writeFileSync(file, content);
        const run = await runCli(["validate", "--json", "--root", dir], root);
        expect(run.exitCode).toBe(1);
        expect(run.result.checked).toEqual(["order-notifications"]);
        expect(codes(run.result.problems)).toEqual(["RUN_STATE_INVALID", "WHY_MISSING"]);
        const invalid = run.result.problems.find(p => p.code === "RUN_STATE_INVALID")!;
        expect(invalid).toMatchObject({ severity: "error", file: "work/state.json" });
        expect(invalid.hint).toContain("delete work/state.json");
        expect(readFileSync(file, "utf8")).toBe(content);
        expect(existsSync(join(dir, "work/runs"))).toBe(false);
      });
    }
  });

  it("git ignores run traces but not events", () => {
    const ignored = (path: string) => spawnSync("git", ["check-ignore", "-q", path], { cwd: root }).status === 0;
    expect(ignored("x/work/runs/r/trace.jsonl")).toBe(true);
    expect(ignored("x/work/runs/r/events.jsonl")).toBe(false);
  });
});
