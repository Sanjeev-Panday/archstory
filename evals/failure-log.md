# Failure log

Everything that went wrong in a skill run, one row per failure. This becomes the first eval set:
each row should end as a check, a tool change, a schema change or (last resort) a prompt line.

**Rule:** if a failure can be caught in code, the fix is a validator or lint rule with a broken
fixture in `tests/fixtures/broken/`, not a line in `SKILL.md`.

| Column | Values |
|---|---|
| Run | Run id, e.g. `tiny-1` (see `evals/README.md`) |
| Phase | `ingest`, `facts`, `interview`, `plan`, `page`, `checks`, `shots`, `review`, `deliver`, `update` |
| Category | `invented-why` (a reason the source doesn't state, tagged sourced), `wrong-fact` (contradicts the source), `missed` (a component, flow or failure case left out), `naming` (two names for one thing, or not the source's name), `layout` (bad picture that passed lint), `format` (schema or reference errors), `fix-loop` (didn't converge, or made it worse), `gate` (skipped or blurred a ⛔ gate), `question` (unhelpful, already answered, or missing), `tool` (a check or command was wrong, unclear or slow) |
| Fix type | `check` (validator/lint rule), `tool` (command or output), `schema`, `prompt` (SKILL.md), `none` |
| Status | `open`, `fixed <commit>`, `won't fix` (say why) |

| # | Run | Phase | What went wrong | Category | Fix type | Fix | Status |
|---|---|---|---|---|---|---|---|
| 1 | tiny-1 | shots | A 3-column view with no `compactRows` passed lint, but on a phone the boxes came out too small to read. The model caught it in the screenshots and added `compactRows`. `LAYOUT_GRID_TOO_WIDE` only fires above `MAX_COLS` | layout | check | Fire `LAYOUT_GRID_TOO_WIDE` (or a new warn code) for 3+ columns without `compactRows`, with a broken fixture | open |
| 2 | tiny-1 | shots | On a phone the live table's last column header (`next_attempt_at`) is cut off at the right edge. Lint can't see it | layout | tool | Engine: let the table scroll sideways or wrap headers on narrow screens | open |
| 3 | tiny-1 | page | The `change` legend preset lists kinds that aren't on the page ("Existing, unchanged", "Moved out") and leaves out `planned` | layout | schema | Build the legend from the kinds on the page (Story 2.5) | open |
| 4 | tiny-1 | page | The "Decisions" section items restate `decisions.json` by hand, and the wording already differs ("Polling every 2 seconds" vs "Polling instead of database notifications"). Edit one and the other drifts | naming | schema | A section item that references a decision id and renders its title and why; or a check that flags section text duplicating a decision | open |
