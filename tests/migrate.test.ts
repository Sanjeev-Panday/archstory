/**
 * Project versions and `archstory migrate`: the version gate the dispatcher runs before project commands,
 * the skill install, and each migrate step (input → output).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, SourceIndex } from "../schema";
import { runCli } from "../tools/cli";
import { ingestMarkdown, sha256 } from "../tools/ingest";
import { MIGRATIONS, runMigrations, type ProjectFiles } from "../tools/migrate";
import { loadProject } from "../tools/project";
import { installedSkillVersion, installSkill, PACKAGE_VERSION, SKILL_DIR, SKILL_SOURCE, skillStamp, stampSkill } from "../tools/skill";
import { validateProject } from "../tools/validate";
import { codes, copyOfExample, example, readJson, root, tempDir } from "./helpers";

const PROJECT_FILES = ["project.json", "work/source-index.json"];

/** The example's index in the Phase 0 shape: one source, sections without hashes, no version. */
function phase0Index(): Record<string, unknown> {
  const { sources: [design] } = readJson(join(example, "work/source-index.json")) as { sources: { sections: Record<string, unknown>[] }[] };
  return { source: "source/design.md", sections: design.sections.map(({ hash: _h, ...s }) => s) };
}

/** A copy of the example as it was before versions: no schemaVersion, a Phase 0 source index. */
function preVersionCopy(): string {
  const dir = copyOfExample();
  const j = readJson(join(dir, "project.json"));
  delete j.schemaVersion;
  writeFileSync(join(dir, "project.json"), JSON.stringify(j, null, 2));
  writeFileSync(join(dir, "work/source-index.json"), JSON.stringify(phase0Index(), null, 2));
  return dir;
}

/** A minimal project: project.json with the given fields, nothing else. */
function project(fields: Record<string, unknown>): string {
  const dir = tempDir();
  writeFileSync(join(dir, "project.json"), JSON.stringify({ title: "T", ...fields }));
  return dir;
}

describe("version gate", () => {
  it("a current project with no skill installed runs as before", async () => {
    const run = await runCli(["validate", "--json", "--root", copyOfExample()], root);
    expect(run.exitCode).toBe(0);
    expect(codes(run.result.problems)).toEqual(["WHY_MISSING"]);
  });

  it("PROJECT_VERSION_MISMATCH for a project without schemaVersion, on every project command but migrate", async () => {
    const dir = preVersionCopy();
    for (const cmd of ["validate", "lint", "dev", "build", "shots", "ingest"]) {
      const run = await runCli([cmd, "--json", "--root", dir], root);
      expect(run.exitCode, cmd).toBe(1);
      expect(codes(run.result.problems), cmd).toEqual(["PROJECT_VERSION_MISMATCH"]);
      expect(run.result.problems[0].hint).toContain("npx archstory migrate");
    }
    expect(existsSync(join(dir, "dist"))).toBe(false);
  });

  it("PROJECT_VERSION_MISMATCH for a newer project; migrate refuses it too and writes nothing", async () => {
    const dir = project({ schemaVersion: SCHEMA_VERSION + 1 });
    const before = readFileSync(join(dir, "project.json"), "utf8");
    for (const cmd of ["validate", "migrate"]) {
      const run = await runCli([cmd, "--json", "--root", dir], root);
      expect(run.exitCode, cmd).toBe(1);
      expect(codes(run.result.problems), cmd).toEqual(["PROJECT_VERSION_MISMATCH"]);
      expect(run.result.problems[0].hint).toContain("Upgrade archstory");
    }
    expect(readFileSync(join(dir, "project.json"), "utf8")).toBe(before);
    expect(existsSync(join(dir, SKILL_DIR))).toBe(false);
  });

  it.each(["1", 0.5, -1])("PROJECT_VERSION_MISMATCH when schemaVersion is %j, not a non-negative integer; migrate does not guess", async schemaVersion => {
    const dir = project({ schemaVersion });
    const before = readFileSync(join(dir, "project.json"), "utf8");
    for (const cmd of ["validate", "migrate"]) {
      const run = await runCli([cmd, "--json", "--root", dir], root);
      expect(run.exitCode, cmd).toBe(1);
      expect(codes(run.result.problems), cmd).toEqual(["PROJECT_VERSION_MISMATCH"]);
    }
    expect(readFileSync(join(dir, "project.json"), "utf8")).toBe(before);
    expect(existsSync(join(dir, SKILL_DIR))).toBe(false);
  });

  it("SKILL_VERSION_MISMATCH for a skill stamped by another archstory (fixture)", async () => {
    const run = await runCli(["validate", "--json", "--root", "tests/fixtures/projects/skill-version-mismatch"], root);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["SKILL_VERSION_MISMATCH"]);
    expect(run.result.problems[0]).toMatchObject({ file: `${SKILL_DIR}/SKILL.md` });
    expect(run.result.problems[0].hint).toContain("npx archstory migrate");
  });

  it("SKILL_VERSION_MISMATCH for an unstamped skill", async () => {
    const dir = project({ schemaVersion: SCHEMA_VERSION });
    mkdirSync(join(dir, SKILL_DIR), { recursive: true });
    cpSync(join(SKILL_SOURCE, "SKILL.md"), join(dir, SKILL_DIR, "SKILL.md"));
    expect(installedSkillVersion(dir)).toBeNull();
    const run = await runCli(["lint", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["SKILL_VERSION_MISMATCH"]);
  });

  it("schema error from validate for a work file without version", async () => {
    const dir = copyOfExample();
    const index = readJson(join(dir, "work/source-index.json"));
    delete index.version;
    writeFileSync(join(dir, "work/source-index.json"), JSON.stringify(index));
    const result = validateProject(await loadProject(dir));
    const problems = result.problems.filter(p => p.file === "work/source-index.json");
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every(p => p.code.startsWith("SCHEMA_") && p.severity === "error")).toBe(true);
  });
});

describe("skill install", () => {
  it("stamps the package version into the front matter and reads it back", () => {
    const source = readFileSync(join(SKILL_SOURCE, "SKILL.md"), "utf8");
    expect(skillStamp(source)).toBeNull(); // the engine repo's source stays unstamped
    const stamped = stampSkill(source, "9.8.7");
    expect(skillStamp(stamped)).toBe("9.8.7");
    expect(stamped).toContain('metadata:\n  archstory-version: "9.8.7"\n---\n');
    expect(skillStamp(stampSkill(stamped, "1.2.3"))).toBe("1.2.3"); // restamping replaces, never duplicates
    expect(stampSkill(stamped, "1.2.3").match(/archstory-version/g)).toHaveLength(1);
  });

  it("reads and stamps a SKILL.md with CRLF line endings, keeping them", () => {
    const crlf = readFileSync(join(SKILL_SOURCE, "SKILL.md"), "utf8").replace(/\r?\n/g, "\r\n");
    expect(skillStamp(crlf)).toBeNull();
    const stamped = stampSkill(crlf, "9.8.7");
    expect(skillStamp(stamped)).toBe("9.8.7");
    expect(stamped).toContain('metadata:\r\n  archstory-version: "9.8.7"\r\n---\r\n');
    expect(stamped.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("installs the whole skill folder, replacing what was there", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, SKILL_DIR), { recursive: true });
    writeFileSync(join(dir, SKILL_DIR, "stale.md"), "old");
    expect(installedSkillVersion(dir)).toBeUndefined();
    expect(await installSkill(dir)).toBe(`${SKILL_DIR}/SKILL.md`);
    expect(installedSkillVersion(dir)).toBe(PACKAGE_VERSION);
    expect(readdirSync(join(dir, SKILL_DIR)).sort()).toEqual(readdirSync(SKILL_SOURCE).sort());
  });
});

describe("migrate", () => {
  it("migrates a pre-version project: versions added, index re-indexed, skill installed, validate passes", async () => {
    const dir = preVersionCopy();
    const before = readJson(join(dir, "project.json"));
    const run = await runCli(["migrate", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(0);
    expect(JSON.parse(run.text)).toMatchObject({ ok: true, applied: ["1-add-versions", "2-multi-source-index"], written: PROJECT_FILES, skill: `${SKILL_DIR}/SKILL.md`, problems: [] });
    expect(installedSkillVersion(dir)).toBe(PACKAGE_VERSION);
    expect(skillStamp(readFileSync(join(dir, SKILL_DIR, "SKILL.md"), "utf8"))).toBe("0.1.0");

    // project.json only gains its version; the index becomes the committed (current) example's, byte for byte.
    const { schemaVersion, ...projectRest } = readJson(join(dir, "project.json"));
    expect(schemaVersion).toBe(SCHEMA_VERSION);
    expect(projectRest).toEqual(before);
    for (const f of PROJECT_FILES) expect(readFileSync(join(dir, f), "utf8"), f).toBe(readFileSync(join(example, f), "utf8"));

    const validate = await runCli(["validate", "--json", "--root", dir], root);
    expect(validate.exitCode).toBe(0);
    expect(codes(validate.result.problems)).toEqual(["WHY_MISSING"]);
  });

  it("on a current project: applies nothing, leaves files unchanged, reinstalls the skill", async () => {
    const dir = copyOfExample();
    await installSkill(dir);
    writeFileSync(join(dir, SKILL_DIR, "SKILL.md"), stampSkill(readFileSync(join(dir, SKILL_DIR, "SKILL.md"), "utf8"), "0.0.1"));
    const before = PROJECT_FILES.map(f => readFileSync(join(dir, f), "utf8"));
    const run = await runCli(["migrate", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(0);
    expect(run.result).toMatchObject({ ok: true, applied: [], written: [] });
    expect(PROJECT_FILES.map(f => readFileSync(join(dir, f), "utf8"))).toEqual(before);
    expect(installedSkillVersion(dir)).toBe(PACKAGE_VERSION);
  });

  it("MIGRATE_UNREADABLE for a work file that is not JSON; nothing is written", async () => {
    const dir = preVersionCopy();
    writeFileSync(join(dir, "work/facts.json"), "{ not json");
    const before = readFileSync(join(dir, "project.json"), "utf8");
    const run = await runCli(["migrate", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(1);
    expect(codes(run.result.problems)).toEqual(["MIGRATE_UNREADABLE"]);
    expect(run.result.problems[0]).toMatchObject({ file: "work/facts.json" });
    expect(readFileSync(join(dir, "project.json"), "utf8")).toBe(before);
    expect(existsSync(join(dir, SKILL_DIR))).toBe(false);
  });

  it("refuses to overwrite a work file's own different version, writing nothing", async () => {
    const dir = preVersionCopy();
    writeFileSync(join(dir, "work/plan.json"), JSON.stringify({ version: "draft-3" }));
    const before = ["project.json", "work/source-index.json", "work/plan.json"].map(f => readFileSync(join(dir, f), "utf8"));
    const run = await runCli(["migrate", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(2);
    expect(codes(run.result.problems)).toEqual(["COMMAND_FAILED"]);
    expect(run.result.problems[0].message).toContain('work/plan.json already has "version"');
    expect(["project.json", "work/source-index.json", "work/plan.json"].map(f => readFileSync(join(dir, f), "utf8"))).toEqual(before);
    expect(existsSync(join(dir, SKILL_DIR))).toBe(false);
  });

  it("writes nothing when a step fails", () => {
    const files: ProjectFiles = new Map([["project.json", { title: "T" }]]);
    const failing = [MIGRATIONS[0], { id: "x", from: 1, to: 2, run() { throw new Error("boom"); } }];
    expect(() => runMigrations(files, 0, failing, 2)).toThrow("boom");
    expect(() => runMigrations(new Map(), 0, [], 1)).toThrow("No migrate step from version 0");
  });

  it("steps are ordered, each from N to N+1, ending at SCHEMA_VERSION", () => {
    MIGRATIONS.forEach((m, i) => { expect(m.from).toBe(i); expect(m.to).toBe(i + 1); });
    expect(MIGRATIONS.at(-1)!.to).toBe(SCHEMA_VERSION);
  });

  describe("steps", () => {
    it("1-add-versions: schemaVersion in project.json, version in every work file, nothing else changed", () => {
      const files: ProjectFiles = new Map<string, Record<string, unknown>>([
        ["project.json", { $schema: "s", title: "T", order: ["a"] }],
        ["work/source-index.json", { source: "source/design.md", sections: [] }],
        ["work/facts.json", { facts: [{ text: "kept as is" }] }]
      ]);
      expect(runMigrations(files, 0, MIGRATIONS, 1)).toEqual(["1-add-versions"]);
      expect([...files]).toEqual([
        ["project.json", { $schema: "s", schemaVersion: 1, title: "T", order: ["a"] }],
        ["work/source-index.json", { version: 1, source: "source/design.md", sections: [] }],
        ["work/facts.json", { version: 1, facts: [{ text: "kept as is" }] }]
      ]);
      expect(Object.keys(files.get("project.json")!)).toEqual(["$schema", "schemaVersion", "title", "order"]);
    });

    const design = "# Design\n\n## 1. Purpose {#s-1}\n\nWhy.\n";
    const reader = (texts: Record<string, string>) => (path: string) => texts[path];

    it("2-multi-source-index: version 2 everywhere, a v1 index re-indexed from source/design.md as the entry design", () => {
      const files: ProjectFiles = new Map<string, Record<string, unknown>>([
        ["project.json", { $schema: "s", schemaVersion: 1, title: "T" }],
        ["work/source-index.json", { version: 1, source: "source/design.md", sections: [{ id: "s-1", number: "1", title: "Purpose" }] }],
        ["work/state.json", { version: 1, currentRun: "20261016-0912-a3f0" }],
        ["work/facts.json", { facts: [] }]
      ]);
      expect(runMigrations(files, 1, MIGRATIONS, 2, reader({ "source/design.md": design }))).toEqual(["2-multi-source-index"]);
      expect([...files]).toEqual([
        ["project.json", { $schema: "s", schemaVersion: 2, title: "T" }],
        ["work/source-index.json", { version: 2, sources: [ingestMarkdown(design).entry] }],
        ["work/state.json", { version: 2, currentRun: "20261016-0912-a3f0" }],
        ["work/facts.json", { version: 2, facts: [] }]
      ]);
      const [entry] = (files.get("work/source-index.json") as SourceIndex).sources;
      expect(entry).toMatchObject({ id: "design", kind: "design", hash: sha256(ingestMarkdown(design).markdown) });
      expect(entry.from).toBeUndefined();
      expect(SourceIndex.safeParse(files.get("work/source-index.json")).success).toBe(true);
    });

    it("2-multi-source-index: an index already in the v2 shape only gets its version", () => {
      const index = { version: 1, sources: [] };
      const files: ProjectFiles = new Map([["work/source-index.json", index]]);
      runMigrations(files, 1, MIGRATIONS, 2);
      expect(files.get("work/source-index.json")).toEqual({ version: 2, sources: [] });
    });

    it("2-multi-source-index: throws, so nothing is written, when source/design.md is missing or another source is named", () => {
      const index = { version: 1, source: "source/design.md", sections: [] };
      expect(() => runMigrations(new Map([["work/source-index.json", index]]), 1, MIGRATIONS, 2, reader({}))).toThrow("source/design.md, which is missing");
      expect(() => runMigrations(new Map([["work/source-index.json", { ...index, source: "source/spec.md" }]]), 1, MIGRATIONS, 2, reader({}))).toThrow("converts only source/design.md");
      expect(() => runMigrations(new Map([["work/plan.json", { version: 7 }]]), 1, MIGRATIONS, 2)).toThrow('work/plan.json has "version": 7');
    });
  });

  it("a Phase 0 copy of the example whose source/design.md is gone fails and writes nothing", async () => {
    const dir = preVersionCopy();
    rmSync(join(dir, "source/design.md"));
    const before = PROJECT_FILES.map(f => readFileSync(join(dir, f), "utf8"));
    const run = await runCli(["migrate", "--json", "--root", dir], root);
    expect(run.exitCode).toBe(2);
    expect(run.result.problems[0].message).toContain("missing");
    expect(PROJECT_FILES.map(f => readFileSync(join(dir, f), "utf8"))).toEqual(before);
  });
});
