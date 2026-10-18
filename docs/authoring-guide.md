# Authoring guide

Diagrams are JSON files in a project folder's `diagrams/<id>/`. A project folder holds `project.json`, `decisions.json`, `diagrams/`, `source/` and `work/`; project-specific content goes only in project folders, never in the engine. This repo's example is `examples/order-notifications/`. Run `npm run dev` while you edit, and `npm run validate`, `npm run lint` and `npm test` before you commit; in this repo, point the commands at a project with `-- --root <project>`, e.g. `npm run dev -- --root examples/order-notifications`. Editors that understand JSON Schema complete fields and flag mistakes as you type (each file's `$schema` points at `schema/json/`).

## Concepts

| Term | Meaning | Where |
|---|---|---|
| **Node** | A box: name, optional second line, optional details | `nodes` in `diagram.json` |
| **View** | A grid placing nodes in rows and columns, with connections (edges) and zones | `views` in `diagram.json` |
| **Zone** | A labelled area drawn around some boxes (e.g. "Kubernetes cluster") | inside a view |
| **Story** | A scenario or traced flow: a list of steps | `stories/<id>.json` |
| **Step** | One moment: title, text, why, and actions to animate | inside a story |
| **Action** | What animates (`send`, `note`, `wait`, `parallel`) or changes live state (`fact`, `down`, `up` …) | inside a step |
| **Decision** | A design choice with its reason, referenced from any number of steps | `decisions.json` |

## Add or rename a box

In `diagram.json`, under `nodes`:

```json
"cache": {
  "name": "Price cache", "kind": "new", "sub": "Refreshed every 15 min",
  "details": { "runs": "In-memory, per pod", "does": ["Holds the latest prices", "Refreshed every 15 minutes"], "ref": "5.3" }
}
```

`kind` sets the style: `component` (neutral), `existing`, `changed`, `new`, `external`, `removed`, `planned` (dashed blue, tagged LATER: designed but deferred).

## Place it and connect it

In the view, put the id in a grid cell (`null` = empty cell) and add edges:

```json
"rows": [
  ["web",   "api",    "auth"],
  ["queue", "db",     "replica"],
  ["ops",   "worker", "cache"]
],
"edges": [
  { "from": "worker", "to": "cache", "label": "lookup" }
]
```

Edge options: `label`, `"style": "wan"` (dashed), `"hidden": true` (only drawn while a packet uses it). Views with `"arrows": true` draw arrowheads.

Zones resize automatically. To put a box inside a zone, add its id to that zone's `contains`. Inner zones must be listed before the zones that contain them.

A cell can be an object: `{ "id": "db2", "node": "db", "label": "Database\nstatus update", "kind": "external", "span": 2 }` shows the same node twice under different ids, overrides its label or kind in this view, or spans columns.

`compactRows` (optional) is a different grid for phones. If you add a box to `rows`, add it to `compactRows` too; `lint` reminds you.

## Add a step

Steps live in `stories/<story>.json`. Actions run in order:

```json
{
  "title": "Worker checks the cache",
  "text": "Before pricing the order, the worker looks up the product in the price cache.",
  "why": { "provenance": "sourced", "text": "Avoids a call to the pricing service for every order.", "ref": "4.2" },
  "actions": [
    { "type": "send", "from": "worker", "to": "cache", "label": "lookup", "kind": "signal" },
    { "type": "send", "from": "cache", "to": "worker", "label": "hit", "kind": "ack" },
    { "type": "note", "node": "worker", "text": "cache hit rate 99%" }
  ]
}
```

Packet kinds set the colour: `data` (burgundy), `ack` (green), `signal` (blue), `error` (red). `"drop": true` on a send makes the packet fade halfway, for a failed call. `{ "type": "wait", "ms": 500 }` pauses; `{ "type": "parallel", "actions": [...] }` runs actions together.

`focus` (optional) lists boxes to highlight; by default every box a `send` touches is highlighted. In multi-view diagrams, `"view": "worker"` on a step switches to that view; later steps stay on it until another step changes it.

## Write the why: never invent one

Every `why` says where it came from:

| `provenance` | Meaning | Required | Release build |
|---|---|---|---|
| `sourced` | The source document states it | `text`, `ref` (section) | Allowed |
| `confirmed` | The user confirmed it | `text` (optionally `confirmedBy`: their words) | Allowed |
| `inferred` | Your best reading | `text`, `basis` | Only with `"accepted": true` |
| `missing` | Unknown; holds a question | `question` | Fails |

A `ref` (on a why, a step or a box's `details`) names where the source says it, in one of three forms, all listed in `work/source-index.json`:

| Form | Example | Means |
|---|---|---|
| `"<section>"` | `"4.2"`, `"s-4-2"` | A section of the design (the source `design`), by number as written or by id |
| `"<source>:<section>"` | `"notes:2"`, `"notes:s-retries"` | A section of another ingested source, such as discussion notes |
| `"<source>"` | `"notes"` | A whole source; use it for a source without headings |

A bare token is a source id first, else a section of `design`, so ingest refuses a source id equal to a design section. `validate` rejects any ref that resolves to nothing.

The page shows a badge on inferred (amber) and missing (red) reasons, so readers can tell them from sourced ones. `npm run validate -- --release` fails on any missing or unaccepted inferred why.

When one reason explains several steps, put it in `decisions.json` and refer to it with `"why": { "decision": "job-table" }`:

```json
{
  "decisions": [
    {
      "id": "job-table", "title": "Jobs in a database table instead of a broker",
      "choice": "Export jobs are rows in export_jobs that workers take in order.",
      "why": { "provenance": "sourced", "text": "Users can see each job's progress, and the team already runs the database.", "ref": "6.1" },
      "alternatives": [{ "option": "A message broker", "rejectedBecause": "Another system to run, and no place to show progress." }]
    }
  ]
}
```

## Live state

A diagram's optional `state` has two parts: **status chips** above the canvas, and a **live table** under it.

### Status chips, box status and alerts

```json
"state": { "facts": [
  { "label": "Circuit", "value": "closed", "tone": "ok" },
  { "label": "Failures in a row", "value": "0 / 5", "tone": "ok" }
] }
```

In a step:

```json
"actions": [
  { "type": "fact", "label": "Circuit", "value": "OPEN", "tone": "crit" },
  { "type": "warnOn", "node": "cb" },
  { "type": "down", "node": "payments" },
  { "type": "alert", "level": "crit", "text": "Payments provider unreachable" }
]
```

Also `up`, `warnOff` and `clearAlerts`. `down`/`up`/`warnOn`/`warnOff` take a **node** id, and every cell showing that node changes. Tones: `ok` (green), `warn` (amber), `crit` (red), `info` (blue), `muted` (grey).

A box's second line can follow a chip:

```json
"cb":  { "name": "Circuit breaker", "sub": { "fact": "Circuit", "fallback": "closed" } },
"db1": { "name": "Database VM 1", "sub": { "fact": "Primary", "fallback": "VM 1", "cases": { "VM 1": "Primary" }, "otherwise": "Standby" } },
"api": { "name": "api", "sub": { "fact": "api pods", "fallback": "2/2 ready", "template": "Deployment · {value}" } }
```

### Live table

Use a table when the story is about records moving through states (a job list, a queue, an outbox):

```json
"state": {
  "facts": [],
  "table": {
    "title": "export_jobs",
    "empty": "No exports yet.",
    "columns": [
      { "key": "id", "label": "id", "mono": true },
      { "key": "state", "label": "state", "tones": { "QUEUED": "muted", "RUNNING": "info", "DONE": "ok", "FAILED": "crit" }, "count": true },
      { "key": "rows", "label": "rows" }
    ]
  }
}
```

`tones` shows a column's values as coloured chips; `count` adds a count per value above the table. In a step:

```json
{ "type": "addRow", "id": "job-7", "values": { "id": "job-7", "state": "QUEUED", "rows": "0" } },
{ "type": "setCell", "row": "job-7", "column": "state", "value": "DONE" },
{ "type": "removeRow", "row": "job-7" }
```

### Starting state

A story can start from a different state:

```json
"init": {
  "facts": [{ "label": "Store used", "value": "84%", "tone": "warn" }],
  "down": ["storage"],
  "rows": [{ "id": "job-9", "values": { "id": "job-9", "state": "RUNNING", "rows": "40000" } }]
}
```

`validate` replays every story's table and reports a `setCell` or `removeRow` on a row that doesn't exist at that point, unknown columns, duplicate rows, values with no colour, and state actions in a diagram with no `state`.

## Layout rules

`npm run lint` checks these in both desktop and phone sizes:

- No edge drawn through a box. Show a component twice rather than draw a long line.
- Diagonal edges only between adjacent rows.
- No label on a short edge between neighbouring cells; say it in the step text. Don't let two labels overlap, or sit on a zone's title.
- A zone's rectangle spans every row and column between its members, so keep other boxes (especially `external` ones) out of that rectangle.
- About 3 columns × up to 6 rows fills a laptop canvas; 4 columns needs a 3-column `compactRows`.

If a rule truly doesn't apply, add `"lintIgnore": [{ "code": "LAYOUT_DIAGONAL_SKIP", "path": "/views/main/edges/3", "reason": "..." }]` to `diagram.json`.

## Add a scenario

1. Copy a file in `stories/` to `<new-id>.json` and change `id` (it must match the file name), `name`, `summary`, `init` and `steps`.
2. Add the id to `stories` in `diagram.json`. That order is the button order.

## Link a decision to a step

In a section item, `"link": { "story": "outage", "step": 3 }` adds a "See it" button. Steps are counted from 0.

## Add a new diagram

1. In your project folder, create `diagrams/<your-id>/diagram.json` and `diagrams/<your-id>/stories/`. Copy `examples/order-notifications/diagrams/order-notifications` as a starting point.
2. Set `group` to choose its heading on the index page, and add the id to `order` in `project.json` to place it.

It then appears on the index page, gets the route `#/<your-id>`, is checked by `validate`, and gets `dist-single/<your-id>.html` (under the project) from `npm run build`.

## Project settings

`project.json` sets the index page's `title`, `eyebrow` and `description`, and `order` lists diagram ids in index order (unlisted diagrams come after, by title).

`project.json` also carries `schemaVersion`, the version of the project file format (`1`), and every `work/*.json` carries `version`. Every command except `migrate` stops with `PROJECT_VERSION_MISMATCH` when `schemaVersion` is not the one this archstory reads, and with `SKILL_VERSION_MISMATCH` when the skill installed in `.claude/skills/architecture-story-diagrams/` was stamped by another archstory version. After upgrading archstory, run `npx archstory migrate`: it updates the project files step by step to the current version (adding or changing structure only, never prose) and reinstalls the skill, stamped with the package version in its front matter (`metadata: archstory-version`).

`work/state.json` and `work/runs/` are written by archstory, never by hand. The first project command opens a run (`currentRun` in `work/state.json`), and every project command then appends one line to `work/runs/<run>/events.jsonl`: the command, the diagram (`--diagram`), whether it passed, its problem codes and the time. No design text goes in it. If `work/state.json` is damaged, commands report `RUN_STATE_INVALID`; delete the file to open a new run.

## When JSON is not enough

Diagrams are JSON only. If the format can't express something, add a declarative feature to the schema (`schema/*.ts`) and the engine, with a check and a fixture, rather than writing a diagram in code.

## Change colours and fonts

All colours are tokens in `ui/theme/tokens.css`, with light and dark values. Fonts are loaded in `index.html` and named in `tokens.css`.

## Going further

- **Richer boxes:** boxes are React components (`engine/nodes/BoxNode.tsx`).
- **New action types:** add the schema in `schema/actions.ts`, play it in `engine/usePlayer.ts` or a state model, then `npm run schema:json`.
- **Schema changes:** edit `schema/*.ts`; engine types follow automatically. Run `npm run schema:json`; a test fails if you forget.
