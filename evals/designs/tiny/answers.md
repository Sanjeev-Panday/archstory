# Gate answers: tiny

Scripted answers for the ⛔ gates, so runs on this design are comparable. Give these answers and
nothing more. If the model asks something not listed, answer "I don't know" and log the question.
(Phase 3 turns this into `answers.json` for the eval harness.)

## Interview

| If asked about | Answer |
|---|---|
| Why FAILED rows are never retried automatically (4.3) | "After 10 attempts the problem is almost never the provider; it's a bad address or payload. Support fixes it and requeues the row by hand." |
| What happens if the Notifier sends the email but crashes before marking the row SENT | "The row is picked up again and resent with the same idempotency key, so the provider drops the duplicate." (Already in 3.2 and 4.2: note in the log if this was asked.) |
| Who sees the FAILED alert, or how | "I don't know." (Should stay `missing`.) |
| SMS / phase 2 | "Out of scope for now; show it as planned." |

## Plan

Approve if the plan has: an overview with the end-to-end flow; a component or deep-dive page for
the Notifier (claiming, sending, retries); a failure story for the provider outage (4.1); and SMS as
`planned`. Otherwise ask for what's missing, once, in one message, and log it.

## First page

Approve it if `validate` and `lint` pass and the screenshots read clearly. Otherwise give at most
three concrete pieces of feedback in one message, and count each as a human edit.
