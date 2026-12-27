---
name: action-items
description: Turn a findings/analysis doc into mechanical, anchor-verified work orders that a cheaper implementation agent can execute without interpretation. Use when the user asks to compile, distill, or convert findings/recommendations into action items for later implementation.
argument-hint: '[path/to/findings.md]'
---

# Action items

Convert the improvements in **{{args}}** (or the findings doc from this
conversation) into implementation-ready work orders **in place** inside that
same doc, written so a cheaper implementation model can execute them
mechanically via `/implement-action-items`.

## Verify every anchor first

Read every target file right now and confirm every `Find` string, path, and
snippet against current file contents — spend authoring tokens up front so
the implementer pastes instead of searching or guessing.

## Format

Replace or extend the doc's action-items section with:

1. **Preamble for the implementer:** one work order at a time; `Find` strings
   are unique anchors (report mismatches rather than improvising); line
   numbers may drift; exact format/lint commands; keep third-party/minified
   code (`js/vendor/`, `*.min.js`) untouched; commit locally after each item
   and leave pushing to the user.
2. **Numbered work orders**, ranked by impact, each tagged:
    - `[trivial]` — markup, attribute, or deletion only (include paste-ready
      snippets)
    - `[low]` — small logic change
    - `[visual]` — requires human visual review afterward
    - `[skip]` — requires design judgment or new tests (two-line pointer only;
      routed to a stronger model)

    Use a heading like `### Work Order 1: Keep navigation visible [visual]`.
    Put each field on its own line. List repository-relative paths separated
    by commas. Include the following fields for each actionable order.
    - **File** or **Files** lists the writable scope.
    - **Find** gives a unique anchor and **Change** describes the edit.
    - **Accept** states the observable outcome and a counterexample to test.
    - **Verify** gives the scoped command, such as `npx jest tests/js/<file>`.
    - **Protected** lists existing tracked acceptance tests that must stay
      unchanged. For critical behavior, pin these before assigning the work.
      Add new tests outside the protected paths.

    Include a one-line guardrail for any known trap.

## Finish

Format the doc with `./scripts/run-npx.sh prettier -w <doc>` and tell the user
where the work orders live and which items are tagged `[skip]`.
