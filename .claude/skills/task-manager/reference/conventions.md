# Conventions (deep reference)

Read this when filling out task files or handling edge cases. The SKILL.md
covers the common path; this covers detail and the awkward cases.

## Filling out `task.md`

- **Frontmatter is the source of truth.** `index.md` and any tooling are
  derived from it. Get `id`, `status`, `priority`, `depends_on`, and `created`
  right.
- **Goal is the *why*.** "Refactor auth" is a what. "Auth logic is duplicated
  across three screens and drifting out of sync, causing login bugs" is a why.
  A reader six weeks later should understand the motivation without asking.
- **Scope has an "Out" section on purpose.** The most useful line is often the
  one saying what this task will *not* touch. It prevents scope creep and makes
  the acceptance criteria honest.
- **Acceptance criteria are checkable.** "Works well" is not a criterion.
  "Login screen and profile screen both call `useAuth()`; no duplicate token
  refresh logic remains" is.

## Filling out `progress.md`

- The **checklist** mirrors the acceptance criteria plus any implementation
  sub-steps you discover. Tick items as they land.
- The **log** is append-mostly and dated. Each entry is a decision, a blocker,
  or a meaningful step. Enough that someone (including you) can resume the task
  cold. Don't rewrite past entries — add a new one.
- Don't restate `task.md` in `progress.md`. Link intent by reference.

## Editing rules

- **`task.md` is near-immutable.** Only edit it if the *goal or scope* genuinely
  changes, and when you do, note the change in `progress.md` with the date and
  reason. Everything else that happens during the work goes in `progress.md`.

## Edge cases

### Renaming a task

Change the title in `task.md` frontmatter and, if the slug is now misleading,
`git mv` the folder to the new slug — **keep the same ID**. Update `index.md`.

### Splitting a task

Create new tasks with fresh IDs for the split-off pieces. In the original
task's `progress.md`, log which parts moved where. Set `depends_on` on the new
tasks if they build on the original. Don't reuse IDs.

### Epics and child IDs

An epic has a global number and a `code` (`655`, `code: DPP`). Its children
are `DPP-01`, `DPP-02`, … with `parent: 655`, in folders `DPP-01-<slug>/`.
Rules in SKILL.md under "Epics and child tasks". The awkward cases:

- **Splitting a child:** the split-off piece is the next child of the same
  epic (`DPP-13`), never `DPP-01a`.
- **Moving a child to another epic or out of the epic:** it gets a new ID
  (the other epic's next child, or the next global number). `git mv` the
  folder, update `parent`, every `depends_on` that named the old ID, and
  `index.md`. Log the old ID in its `progress.md`.
- **Turning a standalone task into an epic later:** add `code` to it. Its
  existing children keep their numbers; only new children get `<CODE>-<NN>`.
- **Child ID collision** (two `DPP-05`): the older keeps it; renumber the newer
  to the epic's next free child number.

### Merging tasks

Pick the surviving task (usually the lower ID). Fold the other's scope and
criteria into it, log the merge in its `progress.md`, and move the absorbed
task to `done/` with a final log entry pointing at the survivor. Update
`index.md` for both.

### ID collisions / drift

IDs are assigned by scanning the highest-numbered folder across `active/`,
`backlog/`, and `done/`. If two tasks somehow share an ID, the older one keeps
it; renumber the newer to the next free ID and update every `depends_on` that
referenced it.

### Regenerating `index.md`

If the table drifts from reality, rebuild it: read the frontmatter of every
`task.md` under `/Tasks`, emit one row per task ordered by ID, and let the
folder each task sits in decide its status. Epic children go right under
their epic's row (title prefixed `↳ `); the epic's ID cell reads `655 · DPP`.

## Example: a well-formed task.md

```markdown
---
id: 012
title: Cache the vibe catalog with a TTL
status: active
priority: high
depends_on: [009]
created: 2026-08-21
---

# Cache the vibe catalog with a TTL

## Goal

The vibe catalog is refetched on every screen mount, adding a visible spinner
to a list that changes maybe once a week. Cache it so the list renders
instantly and only revalidates when stale.

## Scope

**In:**
- Persist the catalog in the existing Redux store with a fetched-at timestamp.
- Serve cached data when younger than the TTL; refetch otherwise.

**Out:**
- No change to the catalog's shape or the API contract.
- No offline-first / background sync — out of scope for this task.

## Acceptance criteria

- [ ] **AC-1:** Second mount within the TTL renders with no network request.
- [ ] **AC-2:** Data older than the TTL triggers a background refetch.
- [ ] **AC-3:** Manual pull-to-refresh always bypasses the cache.
```
