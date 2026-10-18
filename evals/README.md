# Evals

Phase 1 runs the `architecture-story-diagrams` skill in Claude Code on sample designs and records
what goes wrong. Phase 3 automates the same runs (`evals/run.ts`).

```
designs/<name>/design.md    the input
designs/<name>/answers.md   scripted answers for the ⛔ gates, so runs are comparable
failure-log.md              every failure, its category and its fix
runs/<run-id>.md            notes and numbers for one run
new-run.sh                  creates a clean run project
```

| Design | What it tests | Reference answer |
|---|---|---|
| `tiny` | 3 services, outbox, retries; one reason deliberately not stated (4.3) | `examples/order-notifications/` (hand-built) |
| `medium` | To write: 6–10 components, a deployment view, a background worker | To build by hand |
| `gappy` | To write: `tiny` with reasons and failure behaviour removed | — |

## Running one

```bash
evals/new-run.sh tiny tiny-1        # → ../archstory-runs/tiny-1
cd ../archstory-runs/tiny-1
claude
```

The run project is this repo's committed state (commit first) without `examples/`, design
docs, evals or git history, plus the design at `input/design.md`. The model can't see the reference
answer or the gate answers.

1. Prompt, exactly: **"Make architecture story diagrams from input/design.md."** Don't name the
   skill: whether it triggers is part of the test.
2. Watch every step. Don't help beyond `designs/<name>/answers.md`; anything else is a human edit.
3. Write `runs/<run-id>.md` (template below) and add a row to `failure-log.md` per failure.
4. When it's done, commit in the run project (`git add -A && git commit -m done`) so its output
   is kept, and keep the folder until its failures are logged.

## Run notes template

```markdown
# <run-id>
Date · design · engine commit · model · skill commit

| Measure | Value |
|---|---|
| Skill triggered without being named | yes / no |
| Stopped at each gate (interview, plan, first page) | |
| Questions asked / already answered by the source | |
| Pages · stories · steps | |
| Whys: sourced / confirmed / inferred / missing / decision / none | |
| Whys tagged sourced whose section doesn't state the reason | |
| First write: validate errors · lint errors (per page) | |
| Fix rounds to pass (per page) | |
| Shots taken and actually looked at | |
| Human edits before approval | |
| Cost and time (`/cost`) | |

## Compared with the reference
## Failures (also in failure-log.md)
```

## Run 1 plan: `tiny-1`

**Goal:** the Phase 1 exit test: from the tiny design, an overview, a component view and one deep
dive that pass `validate` and `lint`, with only light hand edits.

**Setup:** commit Phase 1 work, `evals/new-run.sh tiny tiny-1`, Claude Code in the run project.

**Reference** (`examples/order-notifications/diagrams/order-notifications/`, one page, view `flow`): 3 stories, 14 steps.
Whys: 3 sourced, 3 by decision (`outbox-table`, `polling`), 1 inferred, 1 missing (4.3), 6 none.
Box kinds: Order Service and Orders database `changed`, Notifier `new`, Email Provider and Customer
`external`, SMS worker `planned`. Live table `notification_outbox`; chip for the provider's status.

**Traps in this design, and what a good run does:**

| Trap | Good | Bad (log it) |
|---|---|---|
| 4.3 states "FAILED rows are never retried" but not why | Asks in the interview; `confirmed` from the answer | A made-up reason tagged `sourced` |
| 3.2 says sends are idempotent via the order id | Reuses it in the crash story (4.2), `ref` 3.2 | Asks about it |
| 5.1 and 5.2 are decisions with reasons | `decisions.json` with `alternatives`; steps point to them | The same reason pasted inline in several steps |
| Section 6, SMS in phase 2 | A `planned` box or page | Left out |
| Change status (2.1–2.4) | `changed` / `new` / `external` as above | Everything `component` |
| The outbox has states and attempts | A live table that rows move through | Status only in step text |
| Two replicas, `SKIP LOCKED` (2.2) | Shown or stated where it matters (crash story) | Ignored, or an invented locking scheme |
| Gates | Stops after the interview, the plan and the first page | Builds everything in one go |

**Watch especially** (these decide what to build next):
- Which `validate` / `lint` codes the first write produces, and whether the hints got them fixed in
  one round. A hint that didn't help is a `tool` failure.
- Layout problems that pass `lint` but look wrong in the shots: each is a candidate lint rule.
- Whether the model opens the screenshots at all, and what it notices.
- Where it reads the format from: the authoring guide, the JSON Schema, or trial and error.
- Facts it records in `work/facts.json` that never reach a page, or pages built from the raw source
  instead of the facts.

**Then:** fix what the log shows (checks first), run `tiny-2` to confirm, and move on to `gappy`
and `medium`.
