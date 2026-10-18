# Design decisions

The choices that shape archstory, and why. Each one is either **built** or **planned**; see the [roadmap](roadmap.md) for when the planned ones land.

## Diagrams are JSON data, never code (built)

A diagram is JSON validated by a schema; the engine is the only code that renders it. Models write JSON reliably, JSON validates without compiling, and an agent that can't write code can't break the renderer. When JSON can't express something, the fix is a new declarative schema feature with a check, never code in a diagram folder.

## Zod is the only schema source (built)

Every project file has one Zod schema in `schema/*.ts`. The engine's types derive from it, the checks parse with it, and `schema/json/` is generated from it (a test fails when it's stale). A schema change therefore breaks the build in one place instead of failing quietly at runtime. Unknown fields are errors.

## Checks, not prompts, catch mistakes (built)

Every check returns a `Problem` with a stable `code`, a JSON path, a message and a `hint` that names the fix. A model fixes problems well when told exactly what and where; "invalid" gets nowhere. Every code ships with a deliberately broken fixture in `tests/fixtures/broken/` that proves it fires. When a skill run fails in a way code can detect, the fix is a new check, not another line in `SKILL.md`.

## Never invent a why (built)

The reason behind a step is the most valuable part of a diagram and the easiest part for a model to make up. So every why carries its provenance (`sourced`, `confirmed`, `inferred`, `missing`), `validate` checks every source reference, the page badges every unconfirmed reason, and a release build refuses open ones. `sourced` is used only when the cited section actually states the reason.

## A skill in your own agent, not a standalone agent (built)

archstory is a package plus a skill for the coding agent you already use (Claude Code, GitHub Copilot), not an app with its own model loop. The agent supplies the conversation and the model; archstory supplies the workflow, the format and the checks. That keeps archstory free of any one model vendor and lets teams use the agent and models they already have approved. The skill relies only on what every agent can do: read and write files, run `npx archstory` and stop for the author.

A separate agent CLI with its own model loop is planned only if a real need appears that a skill can't meet, such as unattended runs or enforced tool restrictions.

## One core, thin runners (built, extended by planned work)

All rules live in the core commands; the skill (and later the MCP server) only calls them. Every command goes through one dispatcher, which loads the project, checks versions, computes `ok` and writes the run log, so no entry point can skip a check. A rule a runner needs becomes a core command or check.

## Projects live apart from the engine (built)

archstory holds no designs. Each design is its own folder or repo that pins one archstory version and runs everything through `npx archstory`. One `loadProject(root)` reads it for every command and for the renderer, so the checks, the skill and the renderer always come from the same version. `project.json` carries a `schemaVersion` and each `work/*.json` a `version`; `archstory migrate` upgrades them and reinstalls the skill.

## Every command writes a run log (built)

Each command appends one event (command, page, problem codes, time; no design text) to `work/runs/<run>/events.jsonl`, which is committed with the project. Evals and fix-round counting read the same log, whichever agent ran the commands.

## Optional add-ons fail with a fix, not a crash (built)

Screenshots need a browser, which many machines can't download. `playwright-core` is an optional peer dependency: `shots` without it reports `SHOTS_UNAVAILABLE` with the install command, and `--channel msedge|chrome` uses a browser that's already installed. No other command needs it.

## Gates the core enforces (planned)

The workflow stops at gates (facts, interview, plan, first page, final) that today the skill asks the agent to respect. The plan is an `archstory gate approve <gate> --note "<author's words>"` command that checks each gate's preconditions, records the approval and commits, so a skipped gate is visible and an approved page changes only through a recorded change (`archstory change open/close`).

## One offline HTML file per project (planned)

Today `build` writes a site and one file per diagram. The deliverable will be one self-contained HTML file per project, with every page, the index and the decisions, that makes no network request and works opened from disk. Builds will be reproducible: the same commit and archstory version give a byte-identical file.

## An MCP server that mirrors the commands (planned)

`archstory mcp` will expose the same commands as MCP tools, each returning exactly the command's `--json` output, so agents that prefer tools to a shell get the same rules. It adds no rules of its own.
