/** The project being viewed, served by tools/vite-project.ts: what loadProject read, with `root` blanked. */
declare module "virtual:archstory/project" {
  const raw: import("../tools/project").RawProject;
  export default raw;
}
