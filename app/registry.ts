/**
 * Every diagram in the project being viewed. The project comes from the virtual module that
 * tools/vite-project.ts fills with loadProject(root): diagrams/<id>/diagram.json + stories/*.json,
 * project.json (site title, index order) and decisions.json. Each diagram appears on the index page,
 * gets a route (#/<id>) and its own single-file build.
 */
import raw from "virtual:archstory/project";
import { bundle } from "../engine/bundle";
import { fromJson } from "../engine/fromJson";
import type { AnyDiagram } from "../engine/types";
import { SCHEMA_VERSION, type DecisionsFile, type DiagramDoc, type ProjectInfo, type StoryDoc } from "../schema";
import type { RawFile, RawProject } from "../tools/project";

export interface Registry { project: ProjectInfo; diagrams: AnyDiagram[]; findDiagram(id: string): AnyDiagram | undefined }

/** The file's JSON, or undefined with a console error when it did not parse. */
function parsed<T>(f: RawFile | undefined): T | undefined {
  if (!f) return undefined;
  if (f.parseError !== undefined) { console.error(`${f.file}: not valid JSON, skipped (${f.parseError})`); return undefined; }
  return f.json as T;
}

/** Builds the diagrams from a project as loadProject read it, ordered by project.order then title. */
export function buildRegistry(raw: RawProject): Registry {
  const project: ProjectInfo = parsed<ProjectInfo>(raw.project) ?? { schemaVersion: SCHEMA_VERSION, title: "Architecture Stories" };
  const decisions = parsed<DecisionsFile>(raw.decisions)?.decisions ?? [];

  const built: AnyDiagram[] = [];
  for (const d of raw.diagrams) {
    const doc = parsed<DiagramDoc>(d.doc);
    if (!doc) continue;
    const stories: Record<string, StoryDoc> = {};
    for (const f of d.stories) { const s = parsed<StoryDoc>(f); if (s) stories[s.id] = s; }
    const { bundle: b, missing } = bundle(doc, stories);
    if (missing.length) console.error(`[${doc.id}] missing story file(s): ${missing.map(id => `stories/${id}.json`).join(", ")}`);
    built.push(fromJson(b, decisions));
  }

  const order = project.order ?? [];
  const rank = (d: AnyDiagram) => { const i = order.indexOf(d.id); return i < 0 ? order.length : i; };
  const diagrams = built.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
  return { project, diagrams, findDiagram: id => diagrams.find(d => d.id === id) };
}

export const { project, diagrams, findDiagram } = buildRegistry(raw);
