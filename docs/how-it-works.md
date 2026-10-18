# How archstory works

archstory has one rule: **the model writes JSON, code checks it.** A language model is good at reading a design and explaining it; it is unreliable at drawing. So the model never writes rendering code or decides whether its own work is correct. It writes diagram JSON against a fixed schema, and deterministic commands tell it exactly what is wrong and how to fix it.

## The pieces

```mermaid
flowchart TB
  subgraph Agent["Your coding agent (Claude Code, GitHub Copilot)"]
    SK["Skill<br/>skills/architecture-story-diagrams/SKILL.md"]
  end
  subgraph Core["archstory package"]
    CLI["archstory commands<br/>new · ingest · validate · lint · dev · build · shots · migrate"]
    LP["loadProject(root)"]
    SCH["schema/ (Zod)"]
    ENG["engine/ · ui/ · app/<br/>renderer"]
  end
  subgraph Project["Design project (its own folder or repo)"]
    REC["diagrams/ · decisions.json · project.json"]
    SRC["source/ (ingested design, notes)"]
    WRK["work/ (source index, run log)"]
  end
  SK -- "runs npx archstory" --> CLI
  SK -- "writes JSON" --> REC
  CLI --> LP
  ENG --> LP
  LP --> SCH
  LP --> Project
```

- **Schema** (`schema/`): Zod definitions of every project file: diagrams, stories, actions, live state, whys, decisions and the project's `work/` files. The engine's TypeScript types derive from it, and `schema/json/` is the JSON Schema generated from it for editors and agents.
- **Commands** (`tools/`, entry point `bin/archstory.mjs`): one dispatcher (`tools/cli.ts`) runs every command, so they all share the project loading, version checks, `--json` output and run log. A command never prints or exits; it returns `{ ok, problems }`.
- **Checks**: `validate` (schema, references, live-state replay, why provenance) and `lint` (layout geometry on the grid). Each problem has a stable `code`, a JSON `path` and a `hint` saying how to fix it (`schema/problem.ts`).
- **Engine** (`engine/`, `ui/`, `app/`): a React and React Flow app that loads a project's JSON and plays its stories: animated packets, live status chips and tables, the why card for each step, and present mode. `build` bundles it into a static site and one self-contained HTML file per diagram.
- **Skill** (`skills/architecture-story-diagrams/SKILL.md`): the workflow the agent follows. `archstory new` and `migrate` install a version-stamped copy into each project, so the skill always matches the archstory version that checks its output.

## The workflow

The skill drives the agent through fixed phases and stops for the author at the ⛔ gates:

1. **Ingest** the design: `archstory ingest` converts it to `source/<id>.md` with an id on every heading, and records a hash per section in `work/source-index.json`.
2. **Extract facts**: components, flows, decisions and their reasons, each with a section reference.
3. **Interview** ⛔: ask the author about the gaps, especially reasons the design doesn't state.
4. **Plan the pages** ⛔: which diagrams, views and stories, including the failure stories.
5. **Build the first page** ⛔, then the rest. After every write the agent runs `validate --json` and `lint --json` and fixes what they report, stopping after 4 failed rounds.
6. **Deliver**: `archstory build`.

## Whys and provenance

Every step can carry a **why**, the design reason behind it, and every why says where it came from:

| Provenance | Meaning | Required field |
|---|---|---|
| `sourced` | The cited source section states this reason | `ref` |
| `confirmed` | The author said so in the interview | (optional `confirmedBy`: their wording) |
| `inferred` | The agent's reading, not stated anywhere | `basis` |
| `missing` | Nobody knows yet | `question` |

A reason that several steps share lives once in `decisions.json`, and steps point to it. `validate` checks every `ref` against the ingested sources; `validate --release` fails while any why is `missing`, or `inferred` and not yet accepted by the author. The page shows a badge on every why that isn't sourced or confirmed, so a reader can tell a stated reason from a guess.

## A design project

archstory itself holds no designs. Each design lives in a project folder that pins one archstory version:

```
my-design/
  package.json        pins the archstory version
  .claude/skills/architecture-story-diagrams/SKILL.md   installed by new / migrate
  project.json        site title, description, diagram order, schemaVersion
  decisions.json      design decisions that several steps cite
  diagrams/<id>/      diagram.json and stories/<story>.json
  source/<id>.md      the ingested design documents and notes
  work/               source-index.json and runs/<run>/events.jsonl (written by archstory, never by hand)
```

`diagrams/`, `decisions.json` and `project.json` are the design record. Source documents are the evidence the whys cite.

## This repo

```
schema/      the data format (Zod); json/ is generated from it
engine/      layout, story player, React Flow canvas, live-state model, JSON loader
ui/          step card, detail panel, sections, legend, theme tokens
app/         entry point, index and diagram pages; registry.ts builds diagrams from the served project
tools/       the archstory commands and their dispatcher
bin/         the archstory executable
skills/      the agent skill (.claude/skills/ links to it)
template/    what archstory new scaffolds into a project
examples/    one example project, order-notifications
tests/       unit tests; fixtures/broken has one deliberate fault per check code
evals/       sample designs and the record of skill runs on them
```

The split is strict: project content goes only in project folders such as `examples/order-notifications/`, and everything else is generic engine and tooling.
