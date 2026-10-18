/**
 * Reads a diagram project from disk without interpreting it: raw JSON plus where each piece came from.
 * Layout: project.json and decisions.json (optional), work/source-index.json (optional),
 * diagrams/<id>/diagram.json, diagrams/<id>/stories/*.json.
 */
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

export interface RawFile { file: string; json?: unknown; parseError?: string }
export interface RawDiagram { dir: string; doc: RawFile; stories: RawFile[] }
export interface RawProject { root: string; project?: RawFile; decisions?: RawFile; sourceIndex?: RawFile; diagrams: RawDiagram[] }

async function readJson(root: string, path: string): Promise<RawFile> {
  const file = relative(root, path);
  try {
    return { file, json: JSON.parse(await readFile(path, "utf8")) };
  } catch (e) {
    return { file, parseError: (e as Error).message };
  }
}

export async function loadProject(root: string, only?: string): Promise<RawProject> {
  const opt = async (p: string) => (existsSync(join(root, p)) ? readJson(root, join(root, p)) : undefined);
  const diagramsDir = join(root, "diagrams");
  const dirs = existsSync(diagramsDir) ? (await readdir(diagramsDir, { withFileTypes: true })).filter(e => e.isDirectory()).map(e => e.name).sort() : [];
  const diagrams: RawDiagram[] = [];
  for (const dir of dirs) {
    if (only && dir !== only) continue;
    const docPath = join(diagramsDir, dir, "diagram.json");
    if (!existsSync(docPath)) continue; // not a diagram folder
    const storiesDir = join(diagramsDir, dir, "stories");
    const storyNames = existsSync(storiesDir) ? (await readdir(storiesDir)).filter(f => f.endsWith(".json")).sort() : [];
    diagrams.push({
      dir,
      doc: await readJson(root, docPath),
      stories: await Promise.all(storyNames.map(f => readJson(root, join(storiesDir, f))))
    });
  }
  return { root, project: await opt("project.json"), decisions: await opt("decisions.json"), sourceIndex: await opt("work/source-index.json"), diagrams };
}
