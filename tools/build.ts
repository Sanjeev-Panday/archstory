/**
 * Builds a project's viewer: the site and one self-contained HTML file per diagram.
 *   archstory build [--root <project>] [--json]
 *
 * Validates the project first, on the same load it then renders; any error stops the build before
 * anything is written. Output, under the project: dist/ (the site) and dist-single/<id>.html (JavaScript
 * and CSS inlined, so it can be emailed or put on SharePoint/Teams; fonts load from Google Fonts when online
 * and fall back to system fonts otherwise). --json prints { ok, problems, built } with paths relative to the project.
 */
import { mkdir, rename, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import type { Problem } from "../schema/problem";
import type { CommandContext, CommandResult } from "./command";
import type { RawProject } from "./project";
import { validateProject } from "./validate";
import { PACKAGE_ROOT, projectPlugin } from "./vite-project";

export async function buildCommand({ root, project }: CommandContext): Promise<CommandResult> {
  const raw = project!;
  const result = validateProject(raw); // not --release: that gate comes with the release checks
  const problems: Problem[] = [...result.problems, ...result.diagrams.flatMap(d => d.problems)];
  if (problems.some(p => p.severity === "error")) {
    return { ok: false, problems, built: [], text: ["build: stopped, the project does not validate; nothing was written."] };
  }

  // Vite follows an inherited NODE_ENV (a test runner sets "test"); anything but production ships React's
  // development build, which carries the absolute path of every source file.
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const built = await render(root, raw, result.diagrams.map(d => d.id));
    return { ok: true, problems, built, text: [...built.map(f => `  ✓ ${f}`), `build: ${built.length} file(s) under ${root}.`] };
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = nodeEnv;
  }
}

/** Writes dist/ and dist-single/<id>.html under `root`; returns their paths relative to it. */
async function render(root: string, raw: RawProject, ids: string[]): Promise<string[]> {
  const { build } = await import("vite");
  const plugins = [projectPlugin(root, raw)];
  const built: string[] = [];
  const rel = (p: string) => relative(root, p).split("\\").join("/");

  const site = join(root, "dist");
  await build({ root: PACKAGE_ROOT, logLevel: "warn", plugins, build: { outDir: site, emptyOutDir: true } });
  built.push(rel(join(site, "index.html")));

  const single = join(root, "dist-single");
  await rm(single, { recursive: true, force: true });
  await mkdir(single, { recursive: true });
  for (const id of ids) {
    const tmp = join(single, `.tmp-${id}`);
    await build({
      root: PACKAGE_ROOT,
      mode: "single",
      logLevel: "warn",
      plugins,
      define: { "import.meta.env.VITE_DIAGRAM": JSON.stringify(id) },
      build: { outDir: tmp, emptyOutDir: true }
    });
    await rename(join(tmp, "index.html"), join(single, `${id}.html`));
    await rm(tmp, { recursive: true, force: true });
    built.push(rel(join(single, `${id}.html`)));
  }
  return built;
}
