# archstory

An agent that turns a software design into **interactive, animated architecture diagrams**. Each diagram shows **what happens, where, in what order, and why**: requests and records move between components step by step, with the design reason beside every step, including the failure cases.

- **Input:** a design document (Markdown or Word) or discussion notes.
- **Output:** a static site and one standalone HTML file per diagram, built from JSON data.
- **How:** a skill that runs in your own coding agent (Claude Code, GitHub Copilot). The agent reads the design, asks about gaps, plans the pages and writes JSON. archstory's deterministic checks review every write: schema, references, live state, the provenance of every reason and layout geometry, plus optional screenshots.

> **Status:** early development (0.1). The engine, the checks and the project commands work; guided gates, an MCP server and the single offline HTML file are next. See the [roadmap](docs/roadmap.md).

## Quick start

You need **Node.js 24 LTS** (22.12+ also works).

```bash
npm install
npm run dev -- --root examples/order-notifications   # http://localhost:5173
```

That serves the example project, `examples/order-notifications/`, made from the sample design in `evals/designs/tiny/design.md`. Use → / ← to step through a story, and Space to play it.

## Start a design project

A design project lives in its own folder or repo and pins one archstory version. Until the package is published, install it from a tarball you pack here:

```bash
npm pack                                                     # archstory-<version>.tgz
npx --package ./archstory-<version>.tgz archstory new ../my-design --from ./archstory-<version>.tgz
```

Then open `../my-design` in your agent and give it a design document. The agent uses the skill that `new` installs in `.claude/skills/architecture-story-diagrams/`. All commands are in [docs/commands.md](docs/commands.md).

## What a diagram is

A diagram is **data only**: `diagrams/<id>/diagram.json` (boxes, grid views, zones, edges, live state, sections) plus `stories/<story>.json` (steps with text, a why and actions). The engine renders it; nothing in a diagram folder is code. That is what lets an agent generate diagrams: it writes JSON against a known schema and never writes rendering code.

Every **why** says where it came from (`sourced` with a section ref, `confirmed` by the author, `inferred` with a basis, or `missing` with a question), and the page shows a badge on the unconfirmed ones. When a check fails, it says what to fix:

```
✗ TABLE_UNKNOWN_ROW diagrams/order-notifications/stories/order.json /stories/order/steps/5/actions/1/row
    Row "n-10l" does not exist at this point in story "order".
    → Rows so far: n-101. Add it first with addRow, or in the story's init.rows.
```

## Documentation

| Read | For |
|---|---|
| [docs/how-it-works.md](docs/how-it-works.md) | The architecture: schema, engine, checks, skill and project folder |
| [docs/authoring-guide.md](docs/authoring-guide.md) | The diagram format, with an example of every feature |
| [docs/commands.md](docs/commands.md) | Every `archstory` command and option |
| [docs/design-decisions.md](docs/design-decisions.md) | Why archstory is built the way it is |
| [docs/roadmap.md](docs/roadmap.md) | What's done and what's next |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development setup, conventions and evals |

## License

[MIT](LICENSE)
