# Roadmap

Where archstory is, and what comes next. The reasoning behind each item is in [design decisions](design-decisions.md).

## Done

**Engine and checks.** The diagram format as Zod schemas with generated JSON Schema; the React Flow engine with story playback, live status chips and tables, whys and present mode; `validate` and `lint`, each code proven by a broken fixture; optional `shots`.

**Design projects apart from the engine.**
- One `archstory` command line with a shared dispatcher and `--json` output.
- The example is a project folder (`examples/order-notifications/`), not engine content.
- `dev` and `build` serve any project folder through `loadProject`.
- Versioned project files and `archstory migrate`.
- A run log event for every command.
- Several sources per project, including discussion notes.
- `archstory new` creates a project.
- Screenshots are an optional add-on.

**Skill prototype.** The `architecture-story-diagrams` skill, with the first eval run on the `tiny` sample design ([evals/](../evals/README.md)).

## Next

In build order:

1. **Every step and box shows its reason.** Stable step ids for links, required whys on steps and boxes, provenance badges everywhere, a complete legend, and a failure story for every main story.
2. **Guided authoring with enforced gates.** `archstory gate`, `status` and `log`; a plan file the gates check; capturing a design agreed in conversation as a source.
3. **Approved pages stay approved.** `archstory change open/close`, and warnings when an approved page or a cited source section changes.
4. **One offline HTML file per project**, reproducible, with deep links and a build stamp.
5. **archstory in any agent.** `archstory mcp`, MCP config written by `archstory new`, and a CI template that builds a preview of the diagrams on every pull request.
6. **Viewer test and proof.** A realistic stand-in design tried on real readers, the `medium` and `gappy` sample designs, and an end-to-end run in GitHub Copilot.
7. **Package release** to a registry.

## Later, if needed

- archstory's own agent CLI, only if a skill can't meet a real need (unattended runs, enforced tool restriction, per-page cost).
- Update mode: work out which pages a design change affects and regenerate only those.
- A reviewer agent and visual QA checks.
- More inputs (OpenAPI, Kubernetes, Terraform, `.pptx`, PDF), a hosted site, and exports (PNG, GIF, slides).
