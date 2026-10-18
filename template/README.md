# Architecture stories

Interactive, animated architecture story diagrams of a software design, made with archstory.
The diagrams are JSON in `diagrams/`; the pinned archstory package renders and checks them.

## Start

Open this folder in your agent (Claude Code or GitHub Copilot) and give it a design document, or ask
it to capture a design from conversation. The agent uses the skill in
`.claude/skills/architecture-story-diagrams/`.

## Commands

Run them here with `npx archstory <command>`; add `--json` for one `{ ok, problems }` object.

| Command | What it does |
|---|---|
| `npx archstory ingest <file.md\|.docx> [--id <id>] [--kind design\|notes\|requirement]` | Adds a source to `source/`, with an id on every heading |
| `npx archstory validate` | Schema, reference, live-state and provenance checks |
| `npx archstory lint` | Layout checks |
| `npx archstory dev` | Local site with live reload |
| `npx archstory build` | Validates, then builds `dist/` and one standalone HTML per diagram in `dist-single/` |
| `npx archstory shots` | Optional screenshots; needs `npm install --save-dev playwright-core` |
| `npx archstory migrate` | Upgrades the project files and the skill after you upgrade archstory |

## Layout

- `project.json`: site title, description and the order of diagrams
- `decisions.json`: design decisions that several steps cite
- `diagrams/<id>/`: one diagram and its stories
- `source/`: the ingested design documents and notes
- `work/`: what archstory writes (source index, run log); never edit it by hand
