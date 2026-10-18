<!-- bmad:context -->
<!-- Verified 2026-10-08 against fd87a6f. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## archstory

An agent that turns software design documents into interactive, animated architecture story diagrams, written as JSON and rendered by a generic engine. TypeScript, React 19, React Flow, Zod 4, Vite, Vitest. Docs index: `docs/README.md` (architecture in `how-it-works.md`, status in `roadmap.md`). Diagram format: `docs/authoring-guide.md`. Contributor conventions: `CONTRIBUTING.md`.

## Policy

- Keep code, docs, examples and the skill system-agnostic: this repo is the generic archstory agent, not a project for one system. Project-specific content goes only in project folders: `diagrams/`, `decisions.json`, `project.json`, `source/` and `work/` inside a project such as `examples/order-notifications/`. The engine repo root holds none.
- Write diagrams as JSON in a project's `diagrams/<id>/`; never add code there. If JSON can't express something, add a declarative feature to the schema.
- Never hand-edit `schema/json/`; change the Zod schemas in `schema/*.ts` and run `npm run schema:json`.

## Where things are

- The skill: edit `skills/architecture-story-diagrams/SKILL.md`. `.claude/skills/architecture-story-diagrams/SKILL.md` is a symlink to it; never replace it with a copy.
- Evals: `evals/README.md` (how to run), `evals/failure-log.md` (one row per failure).

## Running and verifying

- Node 24 LTS (22.12+ works; Vitest 5 needs it). `.nvmrc` pins 24.
- Before calling diagram work done, run `npm run validate` and `npm run lint` (in the engine repo, add `-- --root examples/order-notifications`) as well as `npm run check`; the tests do not cover a new diagram's layout.
- Commit before `evals/new-run.sh`; it copies committed files only (`git archive HEAD`).

## Conventions that differ from defaults

- A failure that code can catch becomes a `validate` or `lint` rule plus a fixture `tests/fixtures/broken/<code>.json` that proves it fires, not a line in `SKILL.md`.
- Checks return `Problem` from `schema/problem.ts` with a stable `code` and a `hint` that says how to fix it; tests and `lintIgnore` match on the code.
- Tag a `why` as `sourced` only when the referenced section actually states the reason; otherwise use `inferred` with a basis or `missing` with a question.

<!-- /bmad:context -->
