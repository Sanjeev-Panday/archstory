import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SourceEntry, SourceIndex } from "../schema";
import { ingestMarkdown, sha256 } from "../tools/ingest";
import { refKnown, sourceClashes } from "../tools/sources";

const root = resolve(import.meta.dirname, "..");
const tiny = resolve(root, "evals/designs/tiny/design.md"); // absent in eval run projects (evals/new-run.sh)
const ids = (md: string) => ingestMarkdown(md).entry.sections.map(s => s.id);

describe("ingest", () => {
  it("ids numbered headings by number and others by title", () => {
    const r = ingestMarkdown("# Order Notifications: Design\n\n## 1. Purpose\n\ntext\n\n### 2.1 Order Service (existing, changed)\n\n## A.1 Glossary\n");
    expect(r.entry.sections.map(({ hash: _h, ...s }) => s)).toEqual([
      { id: "s-order-notifications-design", title: "Order Notifications: Design" },
      { id: "s-1", number: "1", title: "Purpose" },
      { id: "s-2-1", number: "2.1", title: "Order Service (existing, changed)" },
      { id: "s-a-1", number: "A.1", title: "Glossary" }
    ]);
    expect(r.markdown).toContain("## 1. Purpose {#s-1}\n");
    expect(r.markdown).toContain("### 2.1 Order Service (existing, changed) {#s-2-1}\n");
    expect(r.entry).toMatchObject({ id: "design", kind: "design" });
    expect(r.entry.from).toBeUndefined();
    expect(SourceEntry.safeParse(r.entry).success).toBe(true);
  });

  it("is stable: ingesting its own output changes nothing, and existing ids are kept", () => {
    const once = ingestMarkdown("# Title\n\n## 3.2 Send {#send-flow}\n\n## 4. Failures\n").markdown;
    expect(ingestMarkdown(once).markdown).toBe(once);
    expect(ids(once)).toEqual(["s-title", "send-flow", "s-4"]);
  });

  it("makes duplicate ids unique and warns on duplicate numbers", () => {
    const r = ingestMarkdown("## Notes\n\n## Notes\n\n## 2. A\n\n## 2. B\n");
    expect(r.entry.sections.map(s => s.id)).toEqual(["s-notes", "s-notes-2", "s-2", "s-2-2"]);
    expect(r.warnings.join()).toContain("section number 2 appears twice");
  });

  it("ignores headings in code fences and front matter, and reads setext headings", () => {
    const md = "---\ntitle: x\n---\nDesign\n======\n\n```md\n# not a heading\n```\n\nFlows\n-----\n\n## 2026 Roadmap\n\n## C# notes ##\n";
    const r = ingestMarkdown(md);
    expect(r.entry.sections.map(s => [s.id, s.number, s.title])).toEqual([
      ["s-design", undefined, "Design"], ["s-flows", undefined, "Flows"], ["s-2026-roadmap", undefined, "2026 Roadmap"], ["s-c-notes", undefined, "C# notes"]
    ]);
    expect(r.markdown).toContain("# not a heading\n```");
    expect(r.markdown.startsWith("---\ntitle: x\n---\n# Design {#s-design}\n")).toBe(true);
  });

  it("reads escaped numbers from converted Word documents", () => {
    expect(ingestMarkdown("## 1\\. Purpose\n").entry.sections[0]).toMatchObject({ id: "s-1", number: "1", title: "Purpose" });
  });

  it.skipIf(!existsSync(tiny))("indexes the tiny sample design, matching the refs the example diagram uses", () => {
    const r = ingestMarkdown(readFileSync(tiny, "utf8"));
    expect(r.warnings).toEqual([]);
    expect(r.entry.sections.map(s => s.number).filter(Boolean)).toEqual(["1", "2", "2.1", "2.2", "2.3", "2.4", "3", "3.1", "3.2", "4", "4.1", "4.2", "4.3", "5", "5.1", "5.2", "6"]);
  });

  it("hashes each section's body (blank edges trimmed, up to the next heading of any level) and the written Markdown", () => {
    const r = ingestMarkdown("Intro, in no section.\n\n# Title\n\n## 1. A\n\n\nfirst\n\nsecond\n\n### 1.1 B\n```\n# fenced\n```\n");
    const [title, a, b] = r.entry.sections;
    expect(title.hash).toBe(sha256(""));
    expect(a.hash).toBe(sha256("first\n\nsecond"));
    expect(b.hash).toBe(sha256("```\n# fenced\n```"));
    expect(r.entry.hash).toBe(sha256(r.markdown));
    // Only the edited section's hash changes; the ids stay.
    const edited = ingestMarkdown("Intro, in no section.\n\n# Title\n\n## 1. A\n\nfirst\n\nsecond\n\n### 1.1 B\n```\n# changed\n```\n");
    expect(edited.entry.sections.map(s => s.hash)).toEqual([title.hash, a.hash, sha256("```\n# changed\n```")]);
    expect(edited.entry.hash).not.toBe(r.entry.hash);
  });

  it("indexes a file without headings as a source with no sections, without a warning", () => {
    const r = ingestMarkdown("We agreed to retry three times.\nThen give up.\n", "notes", "notes");
    expect(r.entry).toEqual({ id: "notes", kind: "notes", hash: sha256("We agreed to retry three times.\nThen give up.\n"), sections: [] });
    expect(r.warnings).toEqual([]);
  });
});

describe("refs", () => {
  const entry = (id: string, md: string, kind: SourceEntry["kind"] = "notes") => ingestMarkdown(md, id, kind).entry;
  const index: SourceIndex = { version: 2, sources: [entry("design", "## 1. Purpose\n\n## Overview\n", "design"), entry("notes", "## 2. Retries\n")] };

  it.each(["notes", "notes:s-2", "notes:2", "s-1", "1", "s-overview", "design", "design:1"])("%s resolves", ref => expect(refKnown(index, ref)).toBe(true));
  it.each(["nope", "notes:s-9", "nope:s-1", "notes:", "s-2", "2"])("%s does not", ref => expect(refKnown(index, ref)).toBe(false));

  it("a bare section ref needs a source named design", () => {
    const onlyNotes: SourceIndex = { version: 2, sources: [entry("notes", "## 1. Call\n")] };
    expect(refKnown(onlyNotes, "s-1")).toBe(false);
    expect(refKnown(onlyNotes, "notes")).toBe(true);
    expect(refKnown(onlyNotes, "notes:s-1")).toBe(true);
  });

  it("finds source ids that equal a design section id or number, or are used twice", () => {
    expect(sourceClashes(index.sources)).toEqual([]);
    const clashes = sourceClashes([...index.sources, entry("s-1", "x\n"), entry("1", "x\n"), entry("notes", "y\n")]);
    expect(clashes.map(c => c.id)).toEqual(["s-1", "1", "notes"]);
  });
});
