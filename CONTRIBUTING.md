# Contributing to archstory

Thanks for helping. Start with [docs/how-it-works.md](docs/how-it-works.md): it explains the pieces and where each one lives.

## Setup

You need **Node.js 24 LTS** (22.12+ also works; `.nvmrc` pins 24).

```bash
npm install
npm run check                                          # type-check + tests
npm run dev -- --root examples/order-notifications     # the example, with live reload
```

`npm run shots` is optional and needs a browser: `npx playwright-core install chromium` once, or `--channel msedge|chrome` to use an installed one.

## Before you open a pull request

```bash
npm run check
npm run validate -- --root examples/order-notifications
npm run lint -- --root examples/order-notifications
npm run build -- --root examples/order-notifications
npm run test:pack      # when you change packaging, bin/, tools/skill.ts or template/
```

CI runs the same commands on every pull request. The tests don't cover a new diagram's layout, so run `validate` and `lint` as well as `check` when you change a diagram.

## Conventions

- **The repo stays generic.** archstory is not a project for one system. Design content goes only in project folders (`diagrams/`, `decisions.json`, `project.json`, `source/`, `work/` inside a project such as `examples/order-notifications/`), never at the repo root, in tests or in evals.
- **Diagrams are JSON only.** Never add code to a `diagrams/` folder. If JSON can't express something, add a declarative feature to the schema (`schema/*.ts`) and the engine.
- **Zod is the only schema source.** Never hand-edit `schema/json/`; change `schema/*.ts` and run `npm run schema:json` (a test fails when it's stale).
- **A failure code can catch becomes a check.** Add a `validate` or `lint` rule plus a fixture `tests/fixtures/broken/<code>.json` that proves it fires, rather than another instruction in `SKILL.md`.
- **Problems are actionable.** Checks return a `Problem` from `schema/problem.ts` with a stable `code` and a `hint` that says how to fix it. A shipped code is never renamed; tests and `lintIgnore` match on it.
- **Whys are honest.** In examples and fixtures, tag a why `sourced` only when the referenced section actually states the reason; otherwise use `inferred` with a basis or `missing` with a question.
- **One skill source.** Edit `skills/architecture-story-diagrams/SKILL.md`. `.claude/skills/architecture-story-diagrams/SKILL.md` is a symlink to it; never replace it with a copy.

## Evals

Changes to the skill are tested by running it on sample designs and logging what goes wrong; see [evals/README.md](evals/README.md). Commit before `evals/new-run.sh`, because it copies committed files only.

## Agent instructions

`AGENTS.md` holds the same conventions for coding agents; `CLAUDE.md` imports it.
