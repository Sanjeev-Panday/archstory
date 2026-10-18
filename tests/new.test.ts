/**
 * `archstory new`, run in-process through runCli with --no-install (the pack test covers the real install):
 * the scaffold, the pin, the skill, and every refusal leaving the folder unchanged.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SCHEMA_VERSION } from "../schema/project";
import { runCli } from "../tools/cli";
import { tarballVersion } from "../tools/new";
import { PACKAGE_VERSION, SKILL_DIR, skillStamp } from "../tools/skill";
import { codes, root, tempDir } from "./helpers";

afterEach(() => vi.unstubAllEnvs());

const read = (dir: string, file: string) => JSON.parse(readFileSync(join(dir, file), "utf8"));
/** Every path under dir with its contents, to prove a refusal changed nothing. */
const snapshot = (dir: string) => readdirSync(dir, { withFileTypes: true, recursive: true })
  .map(e => { const f = join(e.parentPath, e.name); return [f, e.isDirectory() ? "" : readFileSync(f, "utf8")]; })
  .sort(([a], [b]) => a.localeCompare(b));

/** A tarball laid out like `npm pack` output, holding package/package.json with this name and version. */
function tarball(name: string, version: string): string {
  const src = tempDir();
  mkdirSync(join(src, "package"));
  writeFileSync(join(src, "package/package.json"), JSON.stringify({ name, version }));
  const out = join(tempDir(), `${name}-${version}.tgz`);
  execFileSync("tar", ["-czf", out, "-C", src, "package"]);
  return out;
}

describe("archstory new", () => {
  it("scaffolds a project that pins this archstory, holds no engine code and validates", async () => {
    const parent = tempDir();
    const run = await runCli(["new", "demo", "--no-install", "--json"], parent);
    expect(run.exitCode).toBe(0);
    const dir = join(parent, "demo");
    expect(run.result).toMatchObject({ ok: true, installed: false, skill: `${SKILL_DIR}/SKILL.md` });
    expect(run.result.next).toMatch(/npm install.*open demo in your agent.*design document.*capture a design from conversation/);

    expect(read(dir, "package.json").dependencies).toEqual({ archstory: PACKAGE_VERSION });
    expect(read(dir, "project.json")).toMatchObject({ schemaVersion: SCHEMA_VERSION, title: "demo" });
    expect(read(dir, "decisions.json").decisions).toEqual([]);
    for (const d of ["diagrams", "source", "work"]) expect(existsSync(join(dir, d))).toBe(true);
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toContain("work/runs/*/trace.jsonl");
    expect(existsSync(join(dir, "README.md"))).toBe(true);
    expect(existsSync(join(dir, ".npmrc"))).toBe(false);
    for (const engine of ["engine", "ui", "app", "schema", "tools", "bin"]) expect(existsSync(join(dir, engine))).toBe(false);
    expect(skillStamp(readFileSync(join(dir, SKILL_DIR, "SKILL.md"), "utf8"))).toBe(PACKAGE_VERSION);

    const validated = await runCli(["validate", "--json"], dir);
    expect(validated.exitCode).toBe(0);
    expect(validated.result.problems).toEqual([]); // no SKILL_VERSION_MISMATCH either
  });

  it("prints the next step without --json, and uses the current folder when no dir is given", async () => {
    const dir = tempDir();
    const run = await runCli(["new", "--no-install"], dir);
    expect(run.exitCode).toBe(0);
    expect(run.text).toContain("Next: run `npm install` in ., then open . in your agent");
    expect(existsSync(join(dir, "project.json"))).toBe(true);
    expect((await runCli(["new", "--no-install", "--json", "--root", "other"], dir)).exitCode).toBe(0);
    expect(existsSync(join(dir, "other/project.json"))).toBe(true);
  });

  it("--from pins the tarball by a relative file: path", async () => {
    const tgz = tarball("archstory", PACKAGE_VERSION);
    const parent = tempDir();
    const run = await runCli(["new", "demo", "--from", tgz, "--no-install", "--json"], parent);
    expect(run.exitCode).toBe(0);
    const pin = read(join(parent, "demo"), "package.json").dependencies.archstory as string;
    expect(pin).toMatch(/^file:\.\.\//);
    expect(resolve(parent, "demo", pin.slice("file:".length))).toBe(tgz);
  });

  it.each([
    ["missing", () => join(tempDir(), "nope.tgz"), /does not exist/],
    ["not a tarball", () => { const f = join(tempDir(), "x.tgz"); writeFileSync(f, "plain text"); return f; }, /cannot read it as a \.tgz/],
    ["another package", () => tarball("left-pad", PACKAGE_VERSION), /"left-pad", not archstory/],
    ["another version", () => tarball("archstory", "0.0.1"), /archstory 0\.0\.1, but this is archstory/]
  ])("NEW_FROM_INVALID for a tarball that is %s, writing nothing", async (_case, make, message) => {
    const tgz = make();
    const parent = tempDir();
    const run = await runCli(["new", "demo", "--from", tgz, "--no-install", "--json"], parent);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["NEW_FROM_INVALID"]);
    expect(run.result.problems[0].message).toMatch(message);
    expect(run.result.problems[0].hint).toContain(`archstory new demo --from ${tgz}`);
    expect(existsSync(join(parent, "demo"))).toBe(false);
    const viaRoot = await runCli(["new", "--root", "other", "--from", tgz, "--no-install", "--json"], parent);
    expect(viaRoot.result.problems[0].hint).toContain(`archstory new other --from ${tgz}`);
  });

  it("--registry writes .npmrc for the feed", async () => {
    const parent = tempDir();
    const run = await runCli(["new", "demo", "--registry", "https://feed.example.com/npm/", "--no-install", "--json"], parent);
    expect(run.exitCode).toBe(0);
    expect(readFileSync(join(parent, "demo/.npmrc"), "utf8")).toBe("registry=https://feed.example.com/npm/\n");
    expect(read(join(parent, "demo"), "package.json").dependencies.archstory).toBe(PACKAGE_VERSION);
  });

  it.each([
    [["--from", "a.tgz", "--registry", "https://feed/"], /alternatives/],
    [["--registry", "feed.example.com"], /not an http\(s\) URL/],
    [["--registry"], /needs a value/],
    [["--from", "--no-install"], /needs a value/],
    [["a", "b"], /One folder only/]
  ])("COMMAND_USAGE for %j, writing nothing", async (args, message) => {
    const parent = tempDir();
    const run = await runCli(["new", ...args, "--no-install", "--json"], parent);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["COMMAND_USAGE"]);
    expect(run.result.problems[0].message).toMatch(message);
    expect(readdirSync(parent)).toEqual([]);
  });

  it("PROJECT_EXISTS in a folder that already holds a project, changing nothing", async () => {
    const dir = tempDir();
    cpSync(join(root, "tests/fixtures/projects/skill-version-mismatch"), dir, { recursive: true });
    const before = snapshot(dir);
    const run = await runCli(["new", "--no-install", "--json"], dir);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["PROJECT_EXISTS"]);
    expect(snapshot(dir)).toEqual(before);
  });

  it("NEW_FILE_EXISTS names every file the scaffold would overwrite, changing nothing", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "README.md"), "# Mine\n");
    writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
    mkdirSync(join(dir, "source"));
    writeFileSync(join(dir, "source/design.md"), "# Design\n");
    mkdirSync(join(dir, ".git")); // other files and folders are fine
    mkdirSync(join(dir, "diagrams")); // scaffold folders are fine, with files in them too: nothing is written into them
    const before = snapshot(dir);
    const run = await runCli(["new", "--no-install", "--json"], dir);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["NEW_FILE_EXISTS"]);
    expect(run.result.problems[0].message).toMatch(/already has \.gitignore, README\.md, which/);
    expect(run.result.problems[0].message).not.toMatch(/diagrams|source|\.git[^i]/);
    expect(snapshot(dir)).toEqual(before);
  });

  it("NEW_INSTALL_FAILED when npm install fails, keeping the files", async () => {
    vi.stubEnv("npm_config_offline", "true"); // an empty cache offline: npm fails at once, with no network
    vi.stubEnv("npm_config_cache", tempDir());
    const parent = tempDir();
    const run = await runCli(["new", "demo", "--json"], parent);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["NEW_INSTALL_FAILED"]);
    expect(run.result.problems[0].hint).toContain("run `npm install` in demo");
    expect(run.result.problems[0].hint).toContain("--from <archstory tarball>"); // the default pin is not on a registry yet
    expect(run.result).toMatchObject({ installed: false });
    expect(existsSync(join(parent, "demo/project.json"))).toBe(true);
  }, 60_000);

  it("new logs no run event", async () => {
    const parent = tempDir();
    await runCli(["new", "demo", "--no-install", "--json"], parent);
    expect(readdirSync(join(parent, "demo/work"))).toEqual([]);
  });
});

describe("tarballVersion", () => {
  it("reads package/package.json from an npm pack tarball", () => {
    expect(tarballVersion(tarball("archstory", "1.2.3"))).toEqual({ name: "archstory", version: "1.2.3" });
  });
});
