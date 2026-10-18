/**
 * Model checks for every diagram: each step must point at boxes and edges that exist
 * in its view, zones must contain real boxes, and "See it" links must point at real steps.
 * Run with `npm test`. A failing test prints exactly what to fix.
 */
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildRegistry } from "../app/registry";
import { loadProject } from "../tools/project";
import { validateDiagram } from "../engine/validate";
import { layoutView } from "../engine/layout";
import { applyInstant, initialState } from "../engine/usePlayer";

// app/registry.ts also builds from the project the viewer serves; here the diagrams come from loadProject instead.
vi.mock("virtual:archstory/project", () => ({ default: { root: "", diagrams: [] } }));

const { diagrams } = buildRegistry(await loadProject(resolve(import.meta.dirname, "../examples/order-notifications")));

describe.each(diagrams.map(d => [d.id, d] as const))("diagram %s", (_id, d) => {
  it("is internally consistent", () => {
    expect(validateDiagram(d)).toEqual([]);
  });

  it("lays out every view in both sizes", () => {
    for (const v of d.views) for (const compact of [false, true]) {
      const { nodes } = layoutView(v, d.nodes, compact);
      expect(nodes.length).toBeGreaterThan(0);
    }
  });

  it("replays every story to the end without errors", () => {
    for (const story of d.stories) {
      const end = applyInstant(d, initialState(d, story), story.steps.flatMap(s => s.actions));
      if (d.state) expect(end).toBeDefined();
    }
  });
});

it("has unique diagram ids", () => {
  const ids = diagrams.map(d => d.id);
  expect(new Set(ids).size).toBe(ids.length);
});
