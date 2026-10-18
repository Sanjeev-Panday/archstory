/**
 * Resolving `ref`s against work/source-index.json, shared by `validate` and `ingest`.
 *
 * A ref has one of three forms:
 *   "<source>"            a whole source, e.g. "notes"
 *   "<source>:<section>"  a section id or number of that source, e.g. "notes:s-2" or "notes:2"
 *   "<section>"           a section id or number of the source "design", e.g. "s-1" or "1"
 * A bare token is a source id first, else a section of design; so a source id must never equal a section id
 * or number of design (SOURCE_ID_CLASH).
 */
import type { SourceEntry, SourceIndex } from "../schema/run";

export const DESIGN = "design";
export const INDEX_FILE = "work/source-index.json";
export const sourceFile = (id: string) => `source/${id}.md`;

/** The three ref forms, for hints. */
export const REF_FORMS = `a source id ("notes"), "<source>:<section>" ("notes:s-2" or "notes:2"), or a section id or number of design ("s-1" or "1"); all are listed in ${INDEX_FILE}`;

const hasSection = (entry: SourceEntry | undefined, section: string) => !!entry?.sections.some(s => s.id === section || s.number === section);

/** True when the ref names a source, or a section of one, in the index. */
export function refKnown(index: SourceIndex, ref: string): boolean {
  const byId = (id: string) => index.sources.find(s => s.id === id);
  const colon = ref.indexOf(":");
  if (colon >= 0) return hasSection(byId(ref.slice(0, colon)), ref.slice(colon + 1));
  return !!byId(ref) || hasSection(byId(DESIGN), ref);
}

export interface SourceClash { id: string; message: string }

/** Source ids that make a bare ref ambiguous: equal to a section id or number of design, or used twice. */
export function sourceClashes(sources: SourceEntry[]): SourceClash[] {
  const design = sources.find(s => s.id === DESIGN);
  const out: SourceClash[] = [];
  const seen = new Set<string>();
  for (const { id } of sources) {
    if (seen.has(id)) out.push({ id, message: `Source id "${id}" is used by two sources.` });
    seen.add(id);
    if (id === DESIGN || !design) continue;
    const section = design.sections.find(s => s.id === id || s.number === id);
    if (section) out.push({ id, message: `Source id "${id}" equals ${section.id === id ? "the id" : "the number"} of design's section "${section.title}", so the ref "${id}" is ambiguous.` });
  }
  return out;
}

export const CLASH_HINT = "Give the source another id (`archstory ingest <file> --id <other-id>`), or give the design's heading an explicit id such as `{#s-other}`, then ingest again.";
