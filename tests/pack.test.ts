/**
 * Tarball smoke test: the package installs from `npm pack` and its `archstory` bin validates and builds
 * a project that lives outside the engine, and `migrate` installs the skill the tarball ships. No Playwright is
 * installed (it is an optional peer dependency), so `shots` there reports SHOTS_UNAVAILABLE. Slow and needs
 * the npm registry, so it is not part of `npm run check`; run it with `npm run test:pack`.
 * A second test runs `archstory new --from <tarball>` and authors in the project it makes.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { afterAll, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "archstory-pack-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const npm = (args: string[], cwd: string) => execFileSync("npm", args, { cwd, encoding: "utf8", shell: process.platform === "win32" });
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version as string;
/** Like npm, for a command expected to fail: its exit code and stdout. */
const npmFails = (args: string[], cwd: string) => {
  try { npm(args, cwd); } catch (e) { const { status, stdout } = e as { status: number; stdout: string }; return { status, stdout }; }
  throw new Error(`npm ${args.join(" ")} succeeded`);
};

it("installs from the tarball, then validates and builds the example project", () => {
  npm(["pack", "--pack-destination", dir, "--silent"], root);
  const tarball = readdirSync(dir).find(f => f.endsWith(".tgz"));
  expect(tarball).toBeDefined();

  const project = join(dir, "project");
  for (const p of ["project.json", "decisions.json", "work", "source", "diagrams"]) cpSync(join(root, "examples/order-notifications", p), join(project, p), { recursive: true });
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "pack-smoke", private: true }));
  npm(["install", "--no-audit", "--no-fund", "--silent", join(dir, tarball!)], project);
  expect(existsSync(join(project, "node_modules/playwright-core"))).toBe(false);
  expect(existsSync(join(project, "node_modules/playwright"))).toBe(false);

  const out = npm(["exec", "--", "archstory", "validate", "--json"], project);
  const result = JSON.parse(out);
  expect(result).toMatchObject({ ok: true, checked: ["order-notifications"] });
  expect(result.problems.filter((p: { severity: string }) => p.severity === "error")).toEqual([]);

  // The tarball ships the skill that migrate installs into the project, stamped with the package version.
  const migrated = JSON.parse(npm(["exec", "--", "archstory", "migrate", "--json"], project));
  expect(migrated).toMatchObject({ ok: true, applied: [], written: [] });
  const skill = readFileSync(join(project, ".claude/skills/architecture-story-diagrams/SKILL.md"), "utf8");
  expect(skill).toContain(`archstory-version: "${version}"`);

  writeFileSync(join(project, "notes.md"), "# Notes\n\n## Retries\n\nFailed rows are never retried.\n");
  const ingested = JSON.parse(npm(["exec", "--", "archstory", "ingest", "notes.md", "--id", "notes", "--kind", "notes", "--json"], project));
  expect(ingested.ok).toBe(true);
  const linted = JSON.parse(npm(["exec", "--", "archstory", "lint", "--json"], project));
  expect(linted).toMatchObject({ ok: true, checked: ["order-notifications"] });

  const built = JSON.parse(npm(["exec", "--", "archstory", "build", "--json"], project));
  expect(built.ok).toBe(true);
  expect(existsSync(join(project, "dist-single/order-notifications.html"))).toBe(true);

  // Screenshots are an add-on: without playwright-core, shots says how to enable it instead of crashing.
  const shots = npmFails(["exec", "--", "archstory", "shots", "--json"], project);
  expect(shots.status).toBe(1);
  const problems = JSON.parse(shots.stdout).problems as { code: string; hint: string }[];
  expect(problems.map(p => p.code)).toContain("SHOTS_UNAVAILABLE");
  expect(problems.find(p => p.code === "SHOTS_UNAVAILABLE")!.hint).toMatch(/npm install --save-dev playwright-core.*--channel msedge/);
});

it("archstory new --from the tarball makes a project that ingests and validates against the pinned version", () => {
  // Runs after the first test, which packed the tarball and installed it in dir/project.
  const tarball = join(dir, readdirSync(dir).find(f => f.endsWith(".tgz"))!);
  const out = npm(["exec", "--", "archstory", "new", join(dir, "demo"), "--from", tarball], join(dir, "project"));
  expect(out).toContain("open " + join(dir, "demo") + " in your agent (Claude Code or GitHub Copilot) and give it a design document, or ask it to capture a design from conversation");
  expect(out).not.toContain("npm install");

  const demo = join(dir, "demo");
  expect(JSON.parse(readFileSync(join(demo, "package.json"), "utf8")).dependencies).toEqual({ archstory: `file:../${basename(tarball)}` });
  // archstory came from the tarball, not a registry, at the tarball's version.
  const lock = JSON.parse(readFileSync(join(demo, "package-lock.json"), "utf8")).packages["node_modules/archstory"];
  expect(lock).toMatchObject({ version, resolved: `file:../${basename(tarball)}` });
  expect(existsSync(join(demo, "node_modules/playwright-core"))).toBe(false);
  for (const engine of ["engine", "ui", "app", "schema", "tools"]) expect(existsSync(join(demo, engine))).toBe(false);
  // What the skill reads before writing: the authoring guide and the JSON schemas, from the installed package.
  for (const doc of ["docs/authoring-guide.md", "schema/json/diagram.schema.json", "schema/json/story.schema.json"]) expect(existsSync(join(demo, "node_modules/archstory", doc))).toBe(true);

  copyFileSync(join(root, "evals/designs/tiny/design.md"), join(demo, "design.md"));
  expect(JSON.parse(npm(["exec", "--", "archstory", "ingest", "design.md", "--json"], demo)).ok).toBe(true);
  expect(existsSync(join(demo, "source/design.md"))).toBe(true);
  const validated = JSON.parse(npm(["exec", "--", "archstory", "validate", "--json"], demo));
  expect(validated).toEqual({ ok: true, checked: [], problems: [] });
  // The bin that ran is the project's own install of the pinned package.
  expect(realpathSync(join(demo, "node_modules/.bin/archstory"))).toBe(realpathSync(join(demo, "node_modules/archstory/bin/archstory.mjs")));
});
