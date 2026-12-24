# Repository setup

## Checks

- `ci.yml` runs lint, types, unit tests and the build on each pull request. `gate` passes only when all four pass. The browser suite runs once for each push to `main`.
- `commit-authors.yml` runs the copy of `scripts/check-commit-authors.ts` from the base branch, never the pull request's own copy. It checks the identities, the `Checked:` trailer, tool credits and private links and names. It removes only the exact footer that a tool adds to the end of a description.

A change to the script takes effect after it merges. The script had to exist on `main` before the first pull request, so the first commit put it there directly. Everything since goes through a pull request.

## Rules for `main`

Changes need a pull request, `gate` and `commit-authors`. Only merge commits are allowed. Force-pushes and deletion are blocked. No approval count is required because there is one owner. REVIEW.md asks for an independent review instead.

## Pull requests

The last paragraph of each owner commit has a `Checked:` line that says what was actually run. The description ends with `Requested by **McThayDT**`.
