---
name: architecture-story-diagrams
description: Turn a software design document into interactive, animated architecture story diagrams (JSON in diagrams/), with step-by-step stories, failure cases and a design reason ("why") with provenance on every step. Use when the user wants to explain, present or review how a system behaves from a design doc, or to update existing story diagrams after the design changed.
---

# Architecture Story Diagrams

You turn a design into **data only**: JSON files that archstory's engine renders. You never
write rendering code. Every write is checked by `npx archstory validate` and `npx archstory lint`. Where
screenshots are installed, you also look at the result with `npx archstory shots`; they are optional.

## What you may edit

| File | What it holds |
|---|---|
| `diagrams/<id>/diagram.json` | Boxes (`nodes`), grid `views` with `edges` and `zones`, live `state`, `sections`, `stories` (ids, in button order) |
| `diagrams/<id>/stories/<story>.json` | One story: `id` (= file name), `name`, `summary`, optional `init`, `steps` |
| `decisions.json` | Design decisions shared by many steps |
| `project.json` | Site title, eyebrow, description, `order` of diagram ids; keep `schemaVersion` as it is (`npx archstory migrate` changes it) |
| `work/facts.json`, `work/plan.json` | Your notes: what the source says, and the agreed page plan; start each with `"version"` set to project.json's `schemaVersion` |

Never edit `engine/`, `ui/`, `app/`, `schema/`, `tools/`, `tests/`, `source/`,
`work/source-index.json`, `work/state.json` or `work/runs/` (the run log archstory writes on every project command). If the format can't express something, say so; don't work around it.

Read before writing anything (in a project they are under `node_modules/archstory/`; in the archstory
repo itself, at its root):
- `docs/authoring-guide.md`: the format, with examples of every feature.
- `schema/json/diagram.schema.json` and `story.schema.json`: the exact fields. Unknown fields are errors.
- If the repo contains example diagrams in `diagrams/`, read one diagram and one story as a model.

## Core rule: never invent a "why"

A design reason is the most valuable thing on a page and the easiest one to make up. Every `why`
says where it came from:

| `provenance` | Use when | Required fields | Release build |
|---|---|---|---|
| `sourced` | The source states the reason | `text`, `ref` | Allowed |
| `confirmed` | The user told you the reason in this session | `text`, optional `confirmedBy` (their words) | Allowed |
| `inferred` | Your best reading; the source doesn't say it | `text`, `basis` (what you based it on) | Only once the user sets `"accepted": true` |
| `missing` | You don't know | `question` (for the user) | Fails |

- `ref` is a design section **number as written in the source** (`"5.1"`), or a section id (`"s-5-1"`) when
  the heading has no number. For another source, such as discussion notes, write `"notes:2"` (a section
  of it) or `"notes"` (all of it). All are listed in `work/source-index.json`; `validate` rejects any other.
- The source must **state the reason**, not just the fact. "Links expire after 15 minutes" is a fact;
  "a forwarded link stops working before it can spread" is a reason. If a section states only the fact,
  the why is `inferred` or `missing`.
- Never upgrade a tag yourself. Only the user's answer turns `inferred` or `missing` into `confirmed`.
- When one reason explains several steps, put it in `decisions.json` (`id`, `title`, `choice`, `why`,
  `alternatives` with `rejectedBecause`) and point to it: `"why": { "decision": "job-table" }`.
  One decision, many steps: wording stays the same everywhere and an update touches one place.
- A step without a reason worth stating can leave out `why`. Don't pad.

## Workflow

Work in this order. At each ⛔ gate, show what you have, **end your turn and wait for the user**.
Don't continue past a gate on your own, even if the answer seems obvious.

### 0. Ingest the source

```
npx archstory ingest <path/to/design.md|.docx>
```

This writes `source/design.md` (every heading gets an id, e.g. `## 2.1 Export API {#s-2-1}`) and
`work/source-index.json`. Read `source/design.md`, not the original, from here on. If ingest reports
0 sections for the design, stop and tell the user: refs can't name sections without headings.

When the user gives you more sources, such as notes from a design discussion, ingest each under its
own id: `npx archstory ingest <notes.md> --id notes` (`--kind requirement` for a requirement). It writes
`source/<id>.md`; cite it as `"notes:<section>"`, or `"notes"` when it has no headings. If ingest
says the id is taken or clashes, choose another `--id`; use `--replace` only when the user says the
new file replaces the old one.

### 1. Extract facts

Read the whole source. Write `work/facts.json`, giving every item an `id` and the `ref` of the
section it comes from:

```json
{
  "components": [{ "id": "worker", "name": "Export worker", "kind": "new", "does": ["..."], "runs": "3 replicas", "ref": "3.3" }],
  "boundaries": [{ "id": "reporting", "name": "Reporting", "contains": ["api", "jobs", "worker"], "ref": "3" }],
  "flows":      [{ "id": "export", "name": "Export a report", "steps": [{ "from": "worker", "to": "jobs", "what": "take the oldest QUEUED job", "sync": true }], "ref": "4.1" }],
  "data":       [{ "id": "jobs", "name": "export_jobs", "fields": ["state"], "states": ["QUEUED", "RUNNING", "DONE", "FAILED"], "ref": "3.2" }],
  "failures":   [{ "id": "storage-down", "what": "Object storage unavailable", "behaviour": "job goes back to QUEUED", "ref": "5.2" }],
  "decisions":  ["job-table", "signed-links"],
  "deferred":   [{ "id": "pdf", "what": "PDF exports", "phase": "2", "ref": "7" }],
  "gaps":       [{ "id": "retention", "about": "Why finished exports are kept for exactly 7 days", "ref": "4.4" }]
}
```

- `kind` is the change status: `existing`, `changed`, `new`, `external`, `removed`, `planned`
  (or `component` when the design doesn't modify a system).
- Write decisions straight into `decisions.json` (it is validated); list their ids in facts.
- One name per thing. If the source uses two names for one component, note it as a gap.
- Record what the source **doesn't** say under `gaps`: missing reasons, unclear failure
  behaviour, ambiguous names. Don't fill them in.

### 2. Interview for gaps ⛔

Show a short summary (components, flows, failures, decisions: one line each). Then ask **only**
what the source doesn't answer, at most 8 questions, grouped:
1. Missing reasons ("Why are finished exports deleted after 7 days?")
2. Unclear failure behaviour ("If a worker dies halfway through a large export, does the job restart or resume?")
3. Ambiguous names

Don't ask what the source already says. Make each question answerable in a sentence, and say what
you'll assume if the user doesn't know. Record answers as `confirmed` whys with the user's wording in
`confirmedBy`. An unanswered question stays `missing`.

### 3. Plan the pages ⛔

Write `work/plan.json` and show it as a list:

```json
{
  "pages": [{
    "id": "report-export", "title": "Report Export", "group": "Overview",
    "purpose": "End-to-end flow of a report export, from request to download",
    "views": ["flow"],
    "stories": [
      { "id": "export", "name": "Export a report", "type": "happy", "refs": ["4.1", "4.2"] },
      { "id": "storage-down", "name": "Object storage down", "type": "failure", "refs": ["5.2"] },
      { "id": "worker-dies", "name": "Worker dies mid-export", "type": "failure", "refs": ["5.3"], "suggested": true }
    ]
  }]
}
```

- 1 overview page (the end-to-end flow, all main components), then one deep dive per significant
  topic: a service, a worker or job, a record's lifecycle, the deployment.
- Every page with stories has at least one failure story. Failure stories teach the most.
- **Suggest failure stories the source implies but the user didn't ask for**, marked `"suggested": true`,
  as opt-in.
- Deferred parts appear as `planned` boxes or pages, never left out.
- Wait for approval. Apply changes to `plan.json`, then continue.

### 4. Build the first page only ⛔

Build the overview page (§ Building a page), add its id to `project.json` `order`, pass the checks,
look at the screenshots if shots are installed, then stop. Tell the user to run `npx archstory dev`
and open the URL it prints followed by `#/<id>`. This catches naming, tone and layout preferences
before they spread to every page.

### 5. Build the remaining pages

One page at a time, with the agreed names, style and decisions, each through § Building a page.
Then present them together: one line per page, and the list of `inferred` and `missing` whys still
waiting for the user.

### 6. Review loop

Apply feedback as edits to the JSON. When a name or decision changes, search **all** diagrams and
`decisions.json` and change every occurrence. Re-run the checks after every round.

### 7. Deliver

- `npx archstory validate --release`: fails while any why is `missing` or `inferred` without
  `"accepted": true`. List those for the user rather than changing their tags.
- `npx archstory build`: validates, then writes the static site in `dist/` and one standalone HTML
  file per diagram in `dist-single/`, under the project. A validate error stops it before anything
  is written.

### 8. The design changed: update, don't regenerate

1. Re-run ingest on the new version, adding `--replace` if its file name changed (ids come from
   section numbers, so they only change if sections are renumbered; then fix the `ref`s `validate` reports). Re-extract facts and compare
   with the previous `work/facts.json`: components, flows, failures and decisions added, removed
   or changed.
2. List the affected diagrams, stories and steps (by node id, decision id and `ref`) ⛔
3. Change only those. Any `sourced` why whose section text changed becomes `inferred` (basis: "source
   section changed") until the user re-checks it.
4. Run the checks and deliver.

## Building a page

1. Write `diagram.json`: nodes from `facts.json`, one or more views, and `stories` listing the story ids.
2. Write each story file. Then check:

```
npx archstory validate --diagram <id> --json
npx archstory lint --diagram <id> --json
```

Both print `{ ok, problems: [{ code, severity, file, path, message, hint }] }`. Fix from `path` and
`hint`; the hint names the fix. Fix every error; fix warnings unless you have a reason not to (then
add a `lintIgnore` entry with that reason). Re-run both after each fix.

**Stop after 4 rounds** that still have errors. Show the user the remaining problems and ask how to
proceed; don't keep guessing.

3. Render and look, if screenshots are installed. They are optional: if `shots` reports
`SHOTS_UNAVAILABLE`, skip this step: don't install anything or start a browser of your own, and
tell the user the page was not checked by eye (they can open it in `npx archstory dev`, or enable
screenshots as the problem's hint says). Validate and lint are what a page must pass.

```
npx archstory shots --diagram <id>
```

This writes `shots/<id>/<story>-<step>-<size>.png` (desktop and phone) and `shots/report.json`.
Fix any console error. Then open the images (at least every view, the first and last step of each
story on desktop, and the overview on phone) and check for clipped text, hidden or crowded labels,
a packet path that is hard to follow, boxes too small to read, and large empty areas. The checks
don't see everything; you must look.

## Content rules

- Plain language: what happens, then why. One idea per step, 1–4 packets per step.
- Step `text` says what happens; `why` says why it was designed that way. Don't repeat one in the other.
- Use the source's names for components, tables, statuses and fields, on every page.
- Show change status with `kind` whenever the design modifies a system.
- Packet `kind`: `data` (a request or record), `ack` (a reply or success), `signal` (a poll, a
  trigger), `error` (a failure; add `"drop": true` for a call that never arrives).
- Live state: status chips (`state.facts` with `fact`, `down`, `up`, `warnOn`, `alert` actions) for
  a component's health or a mode; a live table (`state.table` with `addRow`, `setCell`, `removeRow`)
  when the story is about records moving through states. Only add state a story changes.
- `sections` list decisions, open items and later phases under the diagram; a `link` jumps to the step
  that shows it (`step` counts from 0).

## Layout rules

`lint` checks the geometry on desktop and phone. Design for it from the start:
- About 3 columns × up to 6 rows. A 4th column needs a 3-column `compactRows` for phones.
- Put components that talk to each other in neighbouring cells. Show a component twice (a cell
  object with `node`) rather than draw a long line through other boxes.
- Diagonal edges only between neighbouring rows.
- No label on a short edge between neighbouring cells; say it in the step text.
- `external` boxes sit outside every zone's rectangle; a zone spans every row and column between
  its members.
- `hidden: true` for an edge that only matters while a packet travels on it.
