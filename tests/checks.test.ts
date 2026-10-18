/**
 * The checks the agent relies on. Each fixture in tests/fixtures/broken is a small diagram with one
 * deliberate fault and lists the exact problem codes it must produce; tests/fixtures/valid must produce none.
 * Fixture format: { expect: string[], release?: boolean, note?: string, decisions: Decision[], sourceIndex?: SourceIndex, diagram: DiagramBundle }.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { DecisionsFile, DiagramDoc, ProjectInfo, Story, type Problem } from "../schema";
import { lintDiagram } from "../tools/lint";
import { loadProject, type RawProject } from "../tools/project";
import { validateProject } from "../tools/validate";

const root = resolve(import.meta.dirname, "..");
const fixtureDir = (sub: string) => join(root, "tests/fixtures", sub);

interface Fixture { expect: string[]; release?: boolean; decisions: unknown[]; sourceIndex?: unknown; diagram: { id: string; stories: { id: string }[] } & Record<string, unknown> }

/** Same pipeline as `npm run validate` + `npm run lint`, on an in-memory project. */
function check(f: Fixture): Problem[] {
  const { stories, ...doc } = f.diagram;
  const project: RawProject = {
    root: "/fixture",
    decisions: { file: "decisions.json", json: { decisions: f.decisions } },
    ...(f.sourceIndex ? { sourceIndex: { file: "work/source-index.json", json: f.sourceIndex } } : {}),
    diagrams: [{
      dir: f.diagram.id,
      doc: { file: `diagrams/${f.diagram.id}/diagram.json`, json: { ...doc, stories: stories.map(s => s.id) } },
      stories: stories.map(s => ({ file: `diagrams/${f.diagram.id}/stories/${s.id}.json`, json: s }))
    }]
  };
  const result = validateProject(project, { release: f.release });
  const d = result.diagrams[0];
  return [...result.problems, ...d.problems, ...(d.diagram ? lintDiagram(d.diagram) : [])];
}

const load = (dir: string) => readdirSync(fixtureDir(dir)).filter(f => f.endsWith(".json")).map(f => [f, JSON.parse(readFileSync(join(fixtureDir(dir), f), "utf8")) as Fixture] as const);

describe.each(load("broken"))("broken fixture %s", (_name, f) => {
  it(`produces exactly ${f.expect.join(", ") || "nothing"}`, () => {
    const problems = check(f);
    expect([...new Set(problems.map(p => p.code))].sort()).toEqual([...f.expect].sort());
  });

  it("explains every problem with a path and message", () => {
    for (const p of check(f)) {
      expect(p.path.startsWith("/")).toBe(true);
      expect(p.message.length).toBeGreaterThan(10);
    }
  });
});

describe.each(load("valid"))("valid fixture %s", (_name, f) => {
  it("has no problems", () => expect(check(f)).toEqual([]));
});

describe("example project on disk", () => {
  it("validates with no errors", async () => {
    const result = validateProject(await loadProject(join(root, "examples/order-notifications")));
    const errors = [...result.problems, ...result.diagrams.flatMap(d => d.problems)].filter(p => p.severity === "error");
    expect(errors).toEqual([]);
  });
});

describe("schema/json", () => {
  it.each([["diagram", DiagramDoc], ["story", Story], ["decisions", DecisionsFile], ["project", ProjectInfo]] as const)("%s.schema.json is up to date (npm run schema:json)", (name, schema) => {
    const onDisk = JSON.parse(readFileSync(join(root, `schema/json/${name}.schema.json`), "utf8"));
    expect(onDisk).toEqual(z.toJSONSchema(schema, { target: "draft-2020-12" }));
  });
});
