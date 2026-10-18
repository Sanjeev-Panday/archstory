/**
 * The `archstory` dispatcher, run in-process through runCli: the output contract ({ ok, problems }),
 * exit codes, and the problem codes the dispatcher and its commands add.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { basename, dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SCHEMA_VERSION } from "../schema/project";
import type { Problem } from "../schema/problem";
import { runCli } from "../tools/cli";
import { startDev } from "../tools/dev";
import { formatJson } from "../tools/json-format";
import { loadProject } from "../tools/project";
import { validateProject } from "../tools/validate";

// The real exportSchema rewrites the committed schema/json/, which would hide the drift checks.test.ts catches.
vi.mock("../tools/export-schema", () => ({ exportSchema: async () => ({ ok: true, problems: [], written: ["/fake/schema/json/diagram.schema.json"] }) }));
import { consoleProblems, unavailable } from "../tools/shots";
import { codes, copyOfExample, example, root, tempDir } from "./helpers";

const json = (text: string) => JSON.parse(text) as { ok: boolean; problems: Problem[] } & Record<string, unknown>;

describe("archstory dispatcher", () => {
  it("validate --json on the example: ok, one JSON object, exit 0", async () => {
    const dir = copyOfExample();
    const run = await runCli(["validate", "--json", "--root", basename(dir)], dirname(dir)); // --root relative to cwd
    expect(run.exitCode).toBe(0);
    const out = json(run.text);
    expect(out).toEqual(run.result);
    expect(out.ok).toBe(true);
    expect(out.checked).toEqual(["order-notifications"]);
    expect(out.problems.every(p => p.severity === "warn")).toBe(true);
  });

  it("root defaults to cwd", async () => {
    const run = await runCli(["validate", "--json"], copyOfExample());
    expect(run.result.checked).toEqual(["order-notifications"]);
  });

  it("a broken diagram fails validate and lint with exit 1", async () => {
    const dir = copyOfExample();
    const file = join(dir, "diagrams/order-notifications/diagram.json");
    const doc = JSON.parse(readFileSync(file, "utf8"));
    delete doc.nodes;
    writeFileSync(file, JSON.stringify(doc));
    for (const cmd of ["validate", "lint"]) {
      const run = await runCli([cmd, "--json", "--root", dir], root);
      expect(run.exitCode).toBe(1);
      expect(json(run.text).ok).toBe(false);
    }
    expect(codes((await runCli(["lint", "--json", "--root", dir], root)).result.problems)).toEqual(["NOT_VALID"]);
  });

  it("lint with warnings only exits 0", async () => {
    const dir = tempDir();
    const f = JSON.parse(readFileSync(join(root, "tests/fixtures/broken/compact-missing-cell.json"), "utf8"));
    const { stories, ...doc } = f.diagram as { id: string; stories: { id: string }[] };
    mkdirSync(join(dir, "diagrams", doc.id, "stories"), { recursive: true });
    writeFileSync(join(dir, "project.json"), JSON.stringify({ schemaVersion: SCHEMA_VERSION, title: "T" }));
    writeFileSync(join(dir, "decisions.json"), JSON.stringify({ decisions: f.decisions }));
    writeFileSync(join(dir, "diagrams", doc.id, "diagram.json"), JSON.stringify({ ...doc, stories: stories.map(s => s.id) }));
    for (const s of stories) writeFileSync(join(dir, "diagrams", doc.id, "stories", `${s.id}.json`), JSON.stringify(s));
    const run = await runCli(["lint", "--root", dir], root);
    expect(codes(run.result.problems)).toEqual(["LAYOUT_COMPACT_MISSING_CELL"]);
    expect(run.result.ok).toBe(true);
    expect(run.exitCode).toBe(0);
    expect(run.text).toContain("lint: 1 diagram(s), 0 error(s), 1 warning(s).");
  });

  it("COMMAND_UNKNOWN for an unknown command, with the commands in the hint", async () => {
    const run = await runCli(["frob", "--json"], root);
    expect(run.exitCode).toBe(1);
    const out = json(run.text);
    expect(codes(out.problems)).toEqual(["COMMAND_UNKNOWN"]);
    expect(out.problems[0].hint).toContain("validate, lint");
  });

  it("COMMAND_UNKNOWN and usage text with no command", async () => {
    const text = await runCli([], root);
    expect(text.exitCode).toBe(1);
    expect(text.text).toContain("usage: archstory <command>");
    expect(codes(json((await runCli(["--json"], root)).text).problems)).toEqual(["COMMAND_UNKNOWN"]);
  });

  it("PROJECT_NOT_FOUND when the root has no project.json", async () => {
    const run = await runCli(["lint", "--json", "--root", tempDir()], root);
    expect(run.exitCode).toBe(1);
    const out = json(run.text);
    expect(codes(out.problems)).toEqual(["PROJECT_NOT_FOUND"]);
    expect(out.problems[0].hint).toContain("archstory new");
  });

  it("schema:json needs no project", async () => {
    const run = await runCli(["schema:json", "--json"], tempDir());
    expect(run.exitCode).toBe(0);
    const out = json(run.text);
    expect(out).toEqual({ ok: true, problems: [], written: ["/fake/schema/json/diagram.schema.json"] });
  });

  it("COMMAND_USAGE when --root has no folder after it", async () => {
    for (const argv of [["validate", "--json", "--root"], ["validate", "--root", "--json"]]) {
      const run = await runCli(argv, root);
      expect(run.exitCode).toBe(1);
      const out = json(run.text);
      expect(codes(out.problems)).toEqual(["COMMAND_USAGE"]);
      expect(out.problems[0].hint).toContain("--root <dir>");
      expect(out.checked).toBeUndefined();
    }
  });

  it("SHOTS_CONSOLE_ERROR for each console error the page logged", () => {
    const problems = consoleProblems([{ diagram: "d", size: "phone", where: "run step 2", text: "boom" }]);
    expect(problems).toEqual([expect.objectContaining({ code: "SHOTS_CONSOLE_ERROR", severity: "error", file: "diagrams/d", message: "d [phone] run step 2: boom" })]);
    expect(problems[0].hint).toBeTruthy();
  });

  it("SHOTS_UNAVAILABLE when playwright-core or its browser is missing, with how to enable it", () => {
    const missingPackage = Object.assign(new Error("Cannot find package 'playwright-core' imported from /p/tools/shots.ts"), { code: "ERR_MODULE_NOT_FOUND" });
    const noDownload = new Error("browserType.launch: Executable doesn't exist at /cache/chromium_headless_shell-1243/chrome-headless-shell");
    const noEdge = new Error("browserType.launch: Chromium distribution 'msedge' is not found at /Applications/Microsoft Edge.app");
    for (const [error, channel, what] of [[missingPackage, undefined, "not installed"], [noDownload, undefined, "no browser"], [noEdge, "msedge", "no msedge browser"]] as const) {
      const p = unavailable(error, channel)!;
      expect(p).toMatchObject({ code: "SHOTS_UNAVAILABLE", severity: "error" });
      expect(p.message).toContain(what);
      for (const fix of ["npm install --save-dev playwright-core", "npx playwright-core install chromium", "--channel msedge", "--channel chrome"]) expect(p.hint).toContain(fix);
    }
    // Any other failure is a real crash, not a missing add-on.
    expect(unavailable(Object.assign(new Error("Cannot find package 'vite'"), { code: "ERR_MODULE_NOT_FOUND" }))).toBeUndefined();
    expect(unavailable(new Error("Target page, context or browser has been closed"))).toBeUndefined();
    const brokenInstall = Object.assign(new Error("Cannot find module '/p/node_modules/playwright-core/lib/server.js' imported from /p/node_modules/playwright-core/index.mjs"), { code: "ERR_MODULE_NOT_FOUND" });
    expect(unavailable(brokenInstall)).toBeUndefined();
  });

  it("COMMAND_USAGE for a --channel other than msedge or chrome, before any browser starts", async () => {
    for (const argv of [["--channel", "firefox"], ["--channel"]]) {
      const run = await runCli(["shots", ...argv, "--json", "--root", copyOfExample()], root);
      expect(run.exitCode).toBe(1);
      expect(codes(run.result.problems)).toEqual(["COMMAND_USAGE"]);
    }
  });

  it("PROJECT_NOT_FOUND for dev and build without a project", async () => {
    for (const cmd of ["dev", "build"]) {
      const run = await runCli([cmd, "--json", "--root", tempDir()], root);
      expect(run.exitCode).toBe(1);
      expect(codes(json(run.text).problems)).toEqual(["PROJECT_NOT_FOUND"]);
    }
  });

  describe("dev", () => {
    it("COMMAND_USAGE when --port is not a port number", async () => {
      const run = await runCli(["dev", "--json", "--port", "abc"], copyOfExample());
      expect(run.exitCode).toBe(1);
      expect(codes(json(run.text).problems)).toEqual(["COMMAND_USAGE"]);
    });

    it("serves the project at --root, moving off a taken port", async () => {
      const dir = copyOfExample();
      const taken = createNetServer();
      await new Promise<void>(r => taken.listen(0, "localhost", r));
      const port = (taken.address() as AddressInfo).port;
      const server = await startDev(dir, port, "silent");
      try {
        const url = server.resolvedUrls!.local[0];
        expect(new URL(url).port).not.toBe(String(port));
        const body = await (await fetch(new URL("/@id/__x00__virtual:archstory/project", url))).text();
        expect(body).toContain("order-notifications");
        expect(body).not.toContain(dir);
      } finally {
        await server.close();
        taken.close();
      }
    }, 30_000);
  });

  describe("build", () => {
    it("stops on a validate error: exit 1, the validate problems, nothing written", async () => {
      const dir = copyOfExample();
      const file = join(dir, "diagrams/order-notifications/diagram.json");
      const doc = JSON.parse(readFileSync(file, "utf8"));
      delete doc.nodes;
      writeFileSync(file, JSON.stringify(doc));
      const run = await runCli(["build", "--json", "--root", dir], root);
      expect(run.exitCode).toBe(1);
      const out = json(run.text);
      expect(out.ok).toBe(false);
      expect(codes(out.problems)).toEqual(codes((await runCli(["validate", "--json", "--root", dir], root)).result.problems));
      expect(existsSync(join(dir, "dist"))).toBe(false);
      expect(existsSync(join(dir, "dist-single"))).toBe(false);
    });

    it("writes the site and one file per diagram under the project, not the repo", async () => {
      const dir = copyOfExample();
      const mtime = (p: string) => (existsSync(p) ? statSync(p).mtimeMs : undefined);
      const outputs = [root, example].flatMap(d => ["dist/index.html", "dist-single/order-notifications.html"].map(p => join(d, p)));
      const before = outputs.map(mtime);
      const run = await runCli(["build", "--json", "--root", dir], root);
      expect(run.exitCode).toBe(0);
      const out = json(run.text);
      expect(out).toMatchObject({ ok: true, built: ["dist/index.html", "dist-single/order-notifications.html"] });
      for (const f of out.built as string[]) expect(existsSync(join(dir, f))).toBe(true);
      expect(outputs.map(mtime)).toEqual(before);
      // The bundle carries no path of the author's disk.
      const html = readFileSync(join(dir, "dist-single/order-notifications.html"), "utf8");
      expect(html).not.toContain(dir);
      expect(html).not.toContain(root);
    }, 120_000);
  });

  describe("ingest", () => {
    const project = () => { const dir = tempDir(); writeFileSync(join(dir, "project.json"), JSON.stringify({ schemaVersion: SCHEMA_VERSION, title: "T" })); return dir; };

    it("COMMAND_USAGE without a design document", async () => {
      const run = await runCli(["ingest", "--json", "--root", project()], root);
      expect(run.exitCode).toBe(1);
      expect(codes(json(run.text).problems)).toEqual(["COMMAND_USAGE"]);
    });

    it("keeps its fields and reports each warning as INGEST_WARNING", async () => {
      const dir = project();
      writeFileSync(join(dir, "d.md"), "# Design\n\n## 2. A\n\n## 2. B\n");
      const run = await runCli(["ingest", "d.md", "--json"], dir);
      expect(run.exitCode).toBe(0);
      const out = json(run.text);
      expect(out.ok).toBe(true);
      expect(out).toMatchObject({ id: "design", kind: "design", source: "source/design.md" });
      expect((out.sections as unknown[]).length).toBe(3);
      expect(out.warnings).toHaveLength(1);
      expect(out.problems).toEqual([expect.objectContaining({ code: "INGEST_WARNING", severity: "warn", message: (out.warnings as string[])[0] })]);
      expect(out.problems[0].file).toBeUndefined();
      expect(readFileSync(join(dir, "source/design.md"), "utf8")).toContain("## 2. B {#s-2-2}");
    });

    const ingest = (dir: string, ...args: string[]) => runCli(["ingest", ...args, "--json"], dir);
    const index = (dir: string) => JSON.parse(readFileSync(join(dir, "work/source-index.json"), "utf8")) as { version: number; sources: { id: string; kind: string; from?: string; hash: string; sections: { id: string }[] }[] };
    /** source/ and work/source-index.json, as text (the run log the dispatcher appends to is left out). */
    const snapshot = (dir: string) => [...(existsSync(join(dir, "source")) ? readdirSync(join(dir, "source")).sort().map(f => `source/${f}`) : []), "work/source-index.json"]
      .map(f => [f, existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8") : undefined]);
    /** A project with design.md ingested as "design": sections s-1 ("1") and s-2 ("2"). */
    async function withDesign(): Promise<string> {
      const dir = project();
      writeFileSync(join(dir, "design.md"), "# 1. Purpose\n\nWhy.\n\n# 2. Flows\n\nHow.\n");
      expect((await ingest(dir, "design.md")).exitCode).toBe(0);
      return dir;
    }

    it("default: source/design.md and one entry design/design, written through formatJson", async () => {
      const dir = await withDesign();
      const idx = index(dir);
      expect(idx.version).toBe(SCHEMA_VERSION);
      expect(idx.sources.map(s => [s.id, s.kind, s.from])).toEqual([["design", "design", "design.md"]]);
      expect(idx.sources[0].sections.map(s => s.id)).toEqual(["s-1", "s-2"]);
      expect(readFileSync(join(dir, "work/source-index.json"), "utf8")).toBe(formatJson(idx));
      expect(validateProject(await loadProject(dir)).problems).toEqual([]);
    });

    it("notes: --id notes writes source/notes.md and an entry sorted after design", async () => {
      const dir = await withDesign();
      writeFileSync(join(dir, "call.md"), "## 1. Retries\n\nWe agreed on three.\n");
      const run = await ingest(dir, "call.md", "--id", "notes");
      expect(run.exitCode).toBe(0);
      expect(run.result).toMatchObject({ id: "notes", kind: "notes", source: "source/notes.md" });
      expect(readFileSync(join(dir, "source/notes.md"), "utf8")).toBe("## 1. Retries {#s-1}\n\nWe agreed on three.\n");
      expect(index(dir).sources.map(s => [s.id, s.kind, s.from])).toEqual([["design", "design", "design.md"], ["notes", "notes", "call.md"]]);
      // Ingesting the notes first gives the same index: entries are sorted by id.
      const other = project();
      cpSync(join(dir, "call.md"), join(other, "call.md"));
      cpSync(join(dir, "design.md"), join(other, "design.md"));
      await ingest(other, "call.md", "--id", "notes");
      await ingest(other, "design.md");
      expect(readFileSync(join(other, "work/source-index.json"), "utf8")).toBe(readFileSync(join(dir, "work/source-index.json"), "utf8"));
    });

    it("--kind without --id names the source after the kind; --id with --kind sets both", async () => {
      const dir = await withDesign();
      writeFileSync(join(dir, "req.md"), "Must ship by June.\n");
      expect((await ingest(dir, "req.md", "--kind", "requirement")).result).toMatchObject({ id: "requirement", kind: "requirement" });
      expect((await ingest(dir, "req.md", "--id", "adr-7", "--kind", "notes")).result).toMatchObject({ id: "adr-7", kind: "notes" });
      expect(index(dir).sources.map(s => s.id)).toEqual(["adr-7", "design", "requirement"]);
    });

    it.each([
      ["an id that is not a kind, without --kind", ["--id", "adr"]],
      ["an unknown --kind", ["--id", "adr", "--kind", "memo"]],
      ["a bad id", ["--id", "Notes_1", "--kind", "notes"]],
      ["--id without a value", ["--id"]],
      ["--kind without a value", ["--kind", "--replace"]]
    ])("COMMAND_USAGE for %s; nothing written", async (_what, args) => {
      const dir = await withDesign();
      writeFileSync(join(dir, "n.md"), "## 1. A\n");
      const before = snapshot(dir);
      const run = await ingest(dir, "n.md", ...args);
      expect(run.exitCode).toBe(1);
      expect(codes(run.result.problems)).toEqual(["COMMAND_USAGE"]);
      expect(run.result.problems[0].hint).toBeTruthy();
      expect(snapshot(dir)).toEqual(before);
    });

    it("unchanged: ingesting the same file again leaves both files byte-identical", async () => {
      const dir = await withDesign();
      writeFileSync(join(dir, "call.md"), "Plain notes.\n");
      await ingest(dir, "call.md", "--id", "notes");
      const before = snapshot(dir);
      for (const args of [["design.md"], ["call.md", "--id", "notes"]]) expect((await ingest(dir, ...args)).exitCode).toBe(0);
      expect(snapshot(dir)).toEqual(before);
    });

    it("edited same file: the entry and the source are updated", async () => {
      const dir = await withDesign();
      const [before] = index(dir).sources;
      writeFileSync(join(dir, "design.md"), "# 1. Purpose\n\nWhy, edited.\n\n# 2. Flows\n\nHow.\n\n# 3. Failures\n");
      expect((await ingest(dir, "design.md")).exitCode).toBe(0);
      const [after] = index(dir).sources;
      expect(after.hash).not.toBe(before.hash);
      expect(after.sections.map(s => s.id)).toEqual(["s-1", "s-2", "s-3"]);
      expect(readFileSync(join(dir, "source/design.md"), "utf8")).toContain("Why, edited.");
    });

    it("SOURCE_ID_TAKEN for another file under an existing id; --replace or another --id goes through", async () => {
      const dir = await withDesign();
      writeFileSync(join(dir, "design-v2.md"), "# 1. Purpose\n");
      const before = snapshot(dir);
      const run = await ingest(dir, "design-v2.md");
      expect(run.exitCode).toBe(1);
      expect(codes(run.result.problems)).toEqual(["SOURCE_ID_TAKEN"]);
      expect(run.result.problems[0].hint).toContain("--replace");
      expect(run.result.problems[0].hint).toContain("--id");
      expect(snapshot(dir)).toEqual(before);
      expect((await ingest(dir, "design-v2.md", "--replace")).exitCode).toBe(0);
      expect(index(dir).sources.map(s => [s.id, s.from])).toEqual([["design", "design-v2.md"]]);
    });

    it.each([["s-1", true], ["1", true], ["s-1", false], ["1", false]])("SOURCE_ID_CLASH for --id %s (with --kind: %s), a section of design; nothing written", async (id, withKind) => {
      const dir = await withDesign();
      writeFileSync(join(dir, "n.md"), "x\n");
      const before = snapshot(dir);
      const run = await ingest(dir, "n.md", "--id", id, ...(withKind ? ["--kind", "notes"] : []));
      expect(run.exitCode).toBe(1);
      expect(codes(run.result.problems)).toEqual(["SOURCE_ID_CLASH"]);
      expect(snapshot(dir)).toEqual(before);
    });

    it("SOURCE_ID_CLASH when design gains a section equal to an existing source id; nothing written", async () => {
      const dir = await withDesign();
      writeFileSync(join(dir, "n.md"), "x\n");
      await ingest(dir, "n.md", "--id", "s-glossary", "--kind", "notes");
      writeFileSync(join(dir, "design.md"), "# 1. Purpose\n\n# Glossary\n");
      const before = snapshot(dir);
      const run = await ingest(dir, "design.md");
      expect(codes(run.result.problems)).toEqual(["SOURCE_ID_CLASH"]);
      expect(snapshot(dir)).toEqual(before);
    });

    it("no headings: no sections, a source hash, no warning, and a why can cite the whole source", async () => {
      const dir = project();
      writeFileSync(join(dir, "call.md"), "We agreed to retry three times.\n");
      const run = await ingest(dir, "call.md", "--id", "notes");
      expect(run.exitCode).toBe(0);
      expect(run.result.problems).toEqual([]);
      expect(index(dir).sources).toEqual([{ id: "notes", kind: "notes", from: "call.md", hash: expect.stringMatching(/^[0-9a-f]{64}$/), sections: [] }]);
    });

    it.each([
      ["not JSON", "{ nope"],
      ["a Phase 0 index", JSON.stringify({ version: 1, source: "source/design.md", sections: [] })]
    ])("SOURCE_INDEX_INVALID when the index is %s; nothing written", async (_what, content) => {
      const dir = project();
      mkdirSync(join(dir, "work"));
      writeFileSync(join(dir, "work/source-index.json"), content);
      writeFileSync(join(dir, "d.md"), "# 1. A\n");
      const run = await ingest(dir, "d.md");
      expect(run.exitCode).toBe(1);
      expect(codes(run.result.problems)).toEqual(["SOURCE_INDEX_INVALID"]);
      expect(run.result.problems[0].hint).toContain("migrate");
      expect(readFileSync(join(dir, "work/source-index.json"), "utf8")).toBe(content);
      expect(existsSync(join(dir, "source"))).toBe(false);
    });

    it("a project whose only source is notes validates with whys citing it", async () => {
      const dir = project();
      writeFileSync(join(dir, "call.md"), "## Retries\n\nThree times, then give up.\n");
      await ingest(dir, "call.md", "--id", "notes");
      writeFileSync(join(dir, "decisions.json"), JSON.stringify({ decisions: [
        { id: "d1", title: "Retries", choice: "Three.", why: { provenance: "sourced", text: "Agreed on the call.", ref: "notes" } },
        { id: "d2", title: "Give up", choice: "After three.", why: { provenance: "sourced", text: "Agreed on the call.", ref: "notes:s-retries" } },
        { id: "d3", title: "Bad", choice: "x", why: { provenance: "sourced", text: "Not in the notes.", ref: "s-retries" } }
      ] }));
      const run = await runCli(["validate", "--json"], dir);
      expect(run.result.problems.map(p => [p.code, p.path])).toEqual([["WHY_REF_UNKNOWN", "/decisions/d3/why/ref"]]);
      expect(run.result.problems[0].hint).toContain("<source>:<section>");
    });

    it("ingests a .docx through the same path", async () => {
      const { default: JSZip } = await import("jszip");
      const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
      const para = (text: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t>${text}</w:t></w:r></w:p>`;
      const zip = new JSZip();
      zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
      zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      zip.file("word/_rels/document.xml.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
      zip.file("word/styles.xml", `<?xml version="1.0"?><w:styles ${w}><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`);
      zip.file("word/document.xml", `<?xml version="1.0"?><w:document ${w}><w:body>${para("1. Purpose", "Heading1")}${para("Why we build it.")}${para("2. Flows", "Heading1")}${para("How it runs.")}</w:body></w:document>`);
      const dir = project();
      writeFileSync(join(dir, "Design Doc.docx"), await zip.generateAsync({ type: "nodebuffer" }));
      const run = await ingest(dir, "Design Doc.docx");
      expect(run.exitCode).toBe(0);
      expect(readFileSync(join(dir, "source/design.md"), "utf8")).toBe("# 1. Purpose {#s-1}\n\nWhy we build it.\n\n# 2. Flows {#s-2}\n\nHow it runs.\n");
      expect(index(dir).sources.map(s => [s.id, s.from, s.sections.map(x => x.id)])).toEqual([["design", "Design Doc.docx", ["s-1", "s-2"]]]);
      const once = snapshot(dir);
      expect((await ingest(dir, "Design Doc.docx")).exitCode).toBe(0);
      expect(snapshot(dir)).toEqual(once);
    });

    it("COMMAND_FAILED with exit 2 when the command throws", async () => {
      const dir = project();
      writeFileSync(join(dir, "d.pdf"), "");
      const run = await runCli(["ingest", "d.pdf", "--json"], dir);
      expect(run.exitCode).toBe(2);
      const out = json(run.text);
      expect(out.ok).toBe(false);
      expect(codes(out.problems)).toEqual(["COMMAND_FAILED"]);
    });
  });
});
