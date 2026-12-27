---
name: implement-action-items
description: Execute the work orders in an action-items doc one at a time, verifying and committing after each item without pushing. Use when the user points you at a doc containing tagged work orders (Find/Change/Verify) and asks you to implement them.
argument-hint: '[path/to/action-items.md]'
---

# Implement action items

Execute the work orders in **{{args}}** (or the doc from the conversation) in
order, one at a time. Apply the verified anchors and snippets literally and
report anything that doesn't fit.

Invoking this skill (including via `/goal`) authorizes a local commit per
verified work order. Pushing stays with the user.

## Register or resume

Use the same explicit state file throughout. Pick a fresh task name on first
use. Replace the sample path and work order number as needed.

```sh
site_ledger() { python3 -m tools.task_harness --state-file .agents/state/site-fix.json "$@"; }
site_ledger init docs/research/site-fix.md
site_ledger reconcile
site_ledger current
site_ledger render-worker-prompt 1
```

Run `init` only once. After interruption or compaction, check
`git status --short`, `git log -n 5 --oneline` and `site_ledger reconcile`.
Inspect unresolved work with `site_ledger current`. Stop on changed acceptance
criteria, verification commands or protected tests. Ask the coordinator
to review the change before starting a replacement plan.

## Per work order

1. **Tags.** `[skip]` → record as skipped (routed to a stronger model).
   `[visual]` → implement, and flag "visual — human review required" in the
   report.
2. **Anchor.** Find the exact `Find` string in the named file. If it doesn't
   match exactly, record the mismatch with `site_ledger record-failure`
   and flag it for the author.
3. **Change.** Make exactly the stated change and nothing else, keeping
   `js/vendor/` and `*.min.js` untouched.
4. **Verify.** Run each Verify command unchanged and the preamble's lint and
   format commands. Try to disprove the stated outcome with a counterexample
   on a synthetic fixture. Show a failure before and a pass after the change.
   Keep the existing acceptance tests intact. Record a failure with a concise
   summary, for example
   `site_ledger record-failure 1 --expected 'one visible card' --actual 'two cards' --attempt 'deduplicated IDs'`.
   Never paste credentials, raw logs or image metadata. For a retry, read
   `site_ledger render-worker-prompt 1` and try the stated fallback once.
   If a failure repeats or the ledger escalates, preserve the work and stop
   that item for review.
5. **Commit that item alone.** Stage only the edited files. Use
   `type(scope): summary` with the work order number in the commit body.
   Leave earlier commits and the remote as they are. Run
   `site_ledger record-commit 1 "$(git rev-parse HEAD)"` for the verified item.

## Final report

Run `site_ledger verify-all`. Report each completed item with its commit, commands,
counterexample and result. List skipped, failed or escalated work separately.
Identify the hardest change to undo, anything left untested and decisions
made without user input. For critical behavior, have an independent reviewer
try another counterexample on the recorded commit before accepting it.

## Unattended runs

A `/goal` session can use all non-skipped orders committed with passing
checks as its completion criterion. An escalated order remains unresolved.
