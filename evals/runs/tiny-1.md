# tiny-1
2026-10-16 · tiny · engine bc00493 · claude-opus-5-5 · skill bc00493

**Status: stopped at the first-page gate.** The overview page was built and the run was waiting for
approval when the review request was typed into the run session by mistake. The deep-dive page
(`notifier-outbox`) is planned but not built, so the Phase 1 exit (overview + deep dive) is not met
yet. Output is committed in the run project as `19c942e`.

| Measure | Value |
|---|---|
| Skill triggered without being named | yes |
| Stopped at each gate (interview, plan, first page) | yes, yes, yes |
| Questions asked / already answered by the source | 7 / 1 partly (Q4, why not LISTEN/NOTIFY: 5.2 gives "no extra infrastructure") |
| Pages · stories · steps | 1 built of 2 planned · 3 · 14 |
| Whys: sourced / confirmed / inferred / missing / decision / none | 2 / 0 / 0 / 0 / 5 / 7 on the page (decisions.json: 4 sourced, 1 confirmed, 2 inferred) |
| Whys tagged sourced whose section doesn't state the reason | 0 |
| First write: validate errors · lint errors (per page) | 0 · 0 |
| Fix rounds to pass (per page) | 0 |
| Shots taken and actually looked at | 28 taken, 6 opened; it found tiny phone boxes and added `compactRows`, and noted the cut-off table column |
| Human edits before approval | 0 |
| Cost and time (`/cost`) | `/cost` not run. 19.7k output tokens, 1.35M cache read, 62k cache write. About 11 min wall time, about 3 min of it the model |

## Compared with the reference

- **Same as the reference:** one overview page with view `flow`. Box kinds: Order Service and Orders database `changed`, Notifier `new`, Email Provider and Customer `external`. A live `notification_outbox` table and an Email Provider status chip. `outbox-table` and `polling` are in `decisions.json` with sourced reasons, and `outbox-table` has its rejected alternative.
- **Traps:**
  - 4.3: asked in the interview, and recorded as a `confirmed` decision (`failed-manual`) with the user's exact wording.
  - 3.2/4.2 (idempotency): not asked; it reused 3.2 as the `idempotency-key` decision.
  - Two replicas and `SKIP LOCKED`: recorded as decisions, with the replica reason correctly `inferred` after "I don't know".
  - Section 6, SMS: planned as a LATER box on the deep dive, but that page isn't built, so on the overview SMS appears only as a "Later phases" section item. The reference has a `planned` box on the canvas.
- **Different from the reference:** the third story is "Order Service crashes after saving" (5.1, suggested) instead of the Notifier crash. The Notifier crash and FAILED stories are planned for the deep dive.
- **Beyond the reference:** it found a real inconsistency in the design. 10 attempts at this backoff run out after about 20 min, but provider outages last up to 30 min (2.3), so rows can reach FAILED during an outage the design expects. It went in as an open item. Consider adding it to the README's trap table.
- **Format:** it read the authoring guide, then walked `schema/json/*.schema.json` with `node -e` scripts to list fields before the first write. It looked for `examples/` (absent) and never read outside the run folder.

## Watch when the run continues
- It applied its stated defaults to unanswered Q5–Q7: the alert comes from the Notifier, and a crash doesn't count as an attempt. These are only in `work/facts.json` gaps for now. If they reach the deep dive as plain facts, without a marker, log it as `wrong-fact`.

## Failures (also in failure-log.md)
Rows 1–4. None was a model mistake that passed the checks. All four are engine or check gaps the run exposed.
