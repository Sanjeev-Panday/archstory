# Commands

Every command is `archstory <command>` and runs on the project in the current folder. `--json` prints one `{ ok, problems, ... }` object for tools; `--help` lists the commands.

- **In a design project:** `npx archstory <command>`.
- **In this repo:** `npm run <command> -- --root <project>`. The repo holds no project at its root, so `--root` is needed, for example `npm run validate -- --root examples/order-notifications`. `dev`, `build` and `shots` then serve and write that project.

| Command | What it does |
|---|---|
| `new <dir> [--from <tarball> \| --registry <url>] [--no-install]` | Creates a design project in `<dir>` (see below) |
| `ingest <file.md\|.docx> [--id <id>] [--kind design\|notes\|requirement] [--replace]` | Converts a source to `source/<id>.md` (default `design`) with an id on every heading, and adds it to `work/source-index.json`, which `validate` checks every `ref` against. Add discussion notes with `--id notes`; cite them as `"notes"` or `"notes:<section>"` |
| `validate [--release]` | Schema, reference, live-state and provenance checks on the project's `diagrams/`. `--release` also fails on unconfirmed reasons |
| `lint` | Layout checks: edges through boxes, hidden or overlapping labels, zones covering boxes, grid size |
| `dev [--port <n>]` | Local site with live reload: saving a diagram, `project.json` or `decisions.json` reloads the page. A taken port moves to the next free one |
| `build` | Validates the project and, without errors, builds the site (`dist/`) and single files (`dist-single/<id>.html`) under it. `npm run build` here type-checks and tests first |
| `shots [--channel msedge\|chrome]` | Optional. Screenshots of every step and view, desktop and phone, into `shots/`, with a console-error report. Needs `playwright-core` (a dev dependency here, an optional peer dependency in a project) and a browser: `npx playwright-core install chromium` once, or `--channel` to use an installed one. Without them it reports `SHOTS_UNAVAILABLE` |
| `migrate` | Upgrades the project's files (`project.json` `schemaVersion`, `work/*.json` `version`) to the version this archstory reads, then reinstalls its skill. Other commands stop with `PROJECT_VERSION_MISMATCH` or `SKILL_VERSION_MISMATCH` until you run it |
| `schema:json` | Regenerates `schema/json/*.schema.json` after a schema change (engine repo only) |

Development scripts in this repo, with no `archstory` command behind them:

| Script | What it does |
|---|---|
| `npm test` | Diagram tests, plus every check proven against deliberately broken fixtures |
| `npm run check` | Type-check + tests |
| `npm run test:pack` | Packs the tarball, installs it in a temporary project and runs it there. Slow, needs the npm registry |

## `archstory new`

```bash
npm pack
npx --package ./archstory-<version>.tgz archstory new ../my-design --from ./archstory-<version>.tgz
```

`new` writes `package.json` (pinning the tarball), `project.json`, `decisions.json`, `diagrams/`, `source/`, `work/`, a `.gitignore` and a README, installs the skill in `.claude/skills/architecture-story-diagrams/`, runs `npm install` (`--no-install` skips it) and prints the next step. With `--registry <url>` it writes that package feed to `.npmrc` instead of pinning a tarball. It needs no browser download, and refuses a folder that already holds a project (`PROJECT_EXISTS`) or any file it would write (`NEW_FILE_EXISTS`).

## Sharing and presenting

- **Single files** (`dist-single/*.html`, under the project): everything inlined. Email it, put it on a file share, or open it from disk.
- **Website** (`dist/`): static, with an index. Links: `#/<diagram>/<story>` or `#/<diagram>/<story>/<step>`.
- **Present** mode: the diagram fills the screen. → / ← step, Space plays, Esc exits.
