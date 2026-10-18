/**
 * The Vite plugin that serves a project to the viewer (tools/vite-project.ts) and the registry the
 * viewer builds from it (app/registry.ts): loading, reload on a change, and skipping an unparsable file.
 */
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ViteDevServer } from "vite";
import { buildRegistry } from "../app/registry";
import { loadProject, type RawProject } from "../tools/project";
import { PACKAGE_ROOT, PROJECT_MODULE, projectPlugin } from "../tools/vite-project";
import { copyOfExample, example } from "./helpers";

vi.mock("virtual:archstory/project", () => ({ default: { root: "", diagrams: [] } }));

describe("projectPlugin", () => {
  it("serves the project, without its root, and reloads the page when a diagram changes", async () => {
    const dir = copyOfExample();
    const { createServer } = await import("vite");
    const server: ViteDevServer = await createServer({ root: PACKAGE_ROOT, configFile: false, logLevel: "silent", plugins: [projectPlugin(dir)], server: { middlewareMode: true, ws: false } });
    try {
      const load = async () => (await server.ssrLoadModule(PROJECT_MODULE)).default as RawProject;
      const first = await load();
      expect(first.root).toBe("");
      expect(first).not.toHaveProperty("sourceIndex");
      expect(first.diagrams.map(d => d.dir)).toEqual(["order-notifications"]);

      const send = vi.spyOn(server.ws, "send");
      const file = join(dir, "diagrams/order-notifications/diagram.json");
      const doc = JSON.parse(readFileSync(file, "utf8"));
      writeFileSync(file, JSON.stringify({ ...doc, title: "Changed title" }));
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "full-reload" }), { timeout: 10_000, interval: 50 });

      const again = await load();
      expect((again.diagrams[0].doc.json as { title: string }).title).toBe("Changed title");
    } finally {
      await server.close();
    }
  }, 30_000);
});

describe("buildRegistry", () => {
  it("builds the example's diagrams", async () => {
    const { diagrams, findDiagram, project } = buildRegistry(await loadProject(example));
    expect(diagrams.map(d => d.id)).toEqual(["order-notifications"]);
    expect(findDiagram("order-notifications")).toBe(diagrams[0]);
    expect(project.title).toBeTruthy();
  });

  it("skips an unparsable diagram with a console error", async () => {
    const dir = copyOfExample();
    cpSync(join(dir, "diagrams/order-notifications"), join(dir, "diagrams/broken"), { recursive: true });
    writeFileSync(join(dir, "diagrams/broken/diagram.json"), "{ not json");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { diagrams } = buildRegistry(await loadProject(dir));
      expect(diagrams.map(d => d.id)).toEqual(["order-notifications"]);
      expect(error).toHaveBeenCalledWith(expect.stringContaining("diagrams/broken/diagram.json"));
    } finally {
      error.mockRestore();
    }
  });
});
