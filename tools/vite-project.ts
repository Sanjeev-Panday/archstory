/**
 * The Vite plugin that serves a diagram project to the viewer, wherever that project lives.
 * `import raw from "virtual:archstory/project"` gives the browser what `loadProject(root)` read: plain JSON,
 * with `root` blanked so the bundle never carries a path of the author's disk.
 * In dev the project's diagrams/, project.json and decisions.json are watched; any change reloads the page.
 * Used by `archstory dev`, `build` and `shots`, always with Vite's root at this package (index.html, app/).
 */
import { join, resolve, sep } from "node:path";
import type { Plugin } from "vite";
import { loadProject, type RawFile, type RawProject } from "./project";

/** This package's own folder: Vite's root for every command, wherever the project is. */
export const PACKAGE_ROOT = resolve(import.meta.dirname, "..");
export const PROJECT_MODULE = "virtual:archstory/project";
const RESOLVED = "\0" + PROJECT_MODULE;

/**
 * The project as the browser gets it: no absolute paths, neither `root` nor inside a read error,
 * and no source index (the viewer never reads it, so it stays out of every bundle).
 */
export function forBrowser(raw: RawProject): RawProject {
  const clean = (f: RawFile | undefined): RawFile | undefined =>
    f?.parseError ? { ...f, parseError: f.parseError.split(raw.root).join(".") } : f;
  const { sourceIndex: _unused, ...rest } = raw;
  return {
    ...rest,
    root: "",
    project: clean(raw.project),
    decisions: clean(raw.decisions),
    diagrams: raw.diagrams.map(d => ({ ...d, doc: clean(d.doc)!, stories: d.stories.map(s => clean(s)!) }))
  };
}

/**
 * `root` is the project folder. Pass `loaded` to serve a project already read (build: the one that was validated),
 * so a file changed in between cannot ship unchecked; without it each load reads the folder again.
 */
export function projectPlugin(root: string, loaded?: RawProject): Plugin {
  const watched = [join(root, "diagrams"), join(root, "project.json"), join(root, "decisions.json")];
  const isWatched = (file: string) => { const f = resolve(file); return watched.some(w => f === w || f.startsWith(w + sep)); };
  return {
    name: "archstory-project",
    resolveId: id => (id === PROJECT_MODULE ? RESOLVED : undefined),
    async load(id) {
      if (id !== RESOLVED) return undefined;
      return `export default ${JSON.stringify(forBrowser(loaded ?? await loadProject(root)))};`;
    },
    configureServer(server) {
      server.watcher.add(watched);
      const changed = (file: string) => {
        if (!isWatched(file)) return;
        for (const env of Object.values(server.environments)) {
          const mod = env.moduleGraph.getModuleById(RESOLVED);
          if (mod) env.moduleGraph.invalidateModule(mod);
        }
        server.ws.send({ type: "full-reload" });
      };
      for (const event of ["add", "change", "unlink", "addDir", "unlinkDir"] as const) server.watcher.on(event, changed);
    }
  };
}
