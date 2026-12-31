---
name: pr-description
description: Use after committing changes to a working branch and whenever the branch is likely to be pushed, or when the user asks for a PR/MR description. Generates a concise, accurate, copy-pasteable merge/pull request description from the branch diff and commits.
---

# PR/MR Description

Whenever changes are committed to a branch and the branch is likely to be pushed, proactively generate a copy-pasteable PR/MR description for the branch. Do this without waiting to be asked unless the user explicitly says not to.

## Workflow

1. **Inspect the branch diff and commits** against the base branch (for example `git log --oneline <base>..HEAD` and `git diff --stat <base>...HEAD`). Use `git diff` and changed files to understand the actual scope; do not rely only on commit subjects.
2. **Gather verification evidence** from commands that were actually run (tests, typechecks, lint, boundary checks, build, OpenSpec validation, manual checks). Never claim a check passed if it was not run or was skipped.
3. **Write a reviewer-ready description** in Markdown:
   - Short title matching the branch's purpose.
   - `## Summary` explaining the problem and what the branch delivers.
   - `## Changes` grouped by area or commit, with concrete behavior/features/files.
   - `## Verification` with exact commands and outcomes, plus any skipped checks.
   - `## Notes` for risks, follow-ups, migration/environment impact, or pending manual QA.
4. **Keep it copy-pasteable** and concise: no fabricated details, no raw log dumps, no secret values. Include relevant OpenSpec change/archive references when present.
5. If the branch is updated with additional commits later, refresh the description so it reflects the full branch diff, not only the latest commit.
