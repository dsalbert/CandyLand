---
name: parallel-orchestration
description: Default workflow for implementing features and multi-file changes with parallel worker subagents in Git worktrees, diff-based reviews, and minimal token usage. Load when implementing a feature, decomposing tasks, dispatching worker subagents, or reviewing worker output.
---

# Cost-Efficient Parallel Orchestration

Use this skill by default when implementing a feature or any non-trivial multi-file change. Follow these rules across orchestrator, worker, and reviewer roles to keep context small, avoid duplicate work, and prevent merge conflicts.

## 1. Orchestrator Rules (Dispatching)
- **Attempt multi-agent implementation first.** When implementing a feature or non-trivial change, do not default to solo edits: split the work into independent file-disjoint workstreams, dispatch parallel worker subagents in isolated worktrees, review their diffs, and integrate the result. Fall back to solo implementation only when the change is genuinely trivial or single-file, the work is inherently serial/tightly coupled, or subagent dispatch is unavailable or repeatedly fails; state the concrete reason when falling back. "Solo work is possible" is not a reason to skip multi-agent implementation.
- **Decompose by disjoint file ownership.** Never assign two parallel workers to the same file or tightly coupled module.
- **Isolate parallel edits in Git worktrees.** Before spawning multiple editing workers, create one worktree per worker under the persistent host-mounted worktree directory (`${WORKTREES_DIR:-/home/node/worktrees}`), for example `git worktree add -b feat/<task> "${WORKTREES_DIR:-/home/node/worktrees}/wt-<task>"`, and pass the exact target directory in the prompt. Never create worktrees under `/tmp` or `/tmp/bun-tmp`; those paths are ephemeral tmpfs mounts that disappear when the container is stopped or destroyed.
- **Give narrow, self-contained prompts.** Include only:
  1. Target directory/worktree path
  2. Exact files to read or touch
  3. Goal and acceptance criteria
  4. Exact test/lint command to run
- **Avoid dumping broad repo history or full files** into worker prompts; let workers read only what they need.
- **Escalate models only on failure.** Dispatch on the default cheap worker first. If a worker fails verification twice, re-dispatch to a stronger model or narrower subtask.
- **Integrate and verify after worker handoffs.** Review each worker diff, merge or apply the verified changes into the target branch/worktree, resolve overlap, then rerun the full relevant verification suite in the integrated workspace before reporting completion.

## 2. Worker Rules (Execution & Handoff)
- **Verify workspace first.** Run `pwd` and `git rev-parse --show-toplevel` before editing to confirm you are in the assigned worktree/branch and that its path is under the persistent worktree directory (`${WORKTREES_DIR:-/home/node/worktrees}`), not under `/tmp`.
- **Keep tool output terse.** Pipe noisy test/build logs to `tail -n 40` or filter for errors so raw logs do not bloat context.
- **Do not commit unless explicitly asked.** Leave changes unstaged or staged in the assigned worktree so the diff is clean to inspect.
- **Return a compact handoff report** using the exact template below—never paste full file contents.

### Required Worker Handoff Format
```text
STATUS: PASS | FAIL
WORKTREE: <path or branch>
FILES:
- <path/to/file>: <1-line summary of change>
CHECKS: <command> -> <pass/fail + 1-line summary>
BLOCKERS: <none or concise error>
```

## 3. Reviewer Rules (Diff-Only Auditing)
- **Inspect diffs, not full files.** Run `git status -s` and `git diff -U3` inside the worker's worktree. Only open a surrounding file if a diff hunk lacks context to verify safety.
- **Exclude lockfiles and generated assets** from diff reads (`git diff -- . ':(exclude)*lock*' ':(exclude)*.min.*'`).
- **Audit against the task acceptance criteria** for: logic bugs, unhandled edge cases, security/secrets exposure, and missing tests.
- **Report findings in severity order** (`BLOCKER`, `WARNING`, `NIT`) with `file:line` references and concrete fixes. If clean, respond with `APPROVED` and a 1-sentence summary.
