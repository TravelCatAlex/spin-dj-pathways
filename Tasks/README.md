# Tasks

Filesystem-based task tracking for this project. Managed by the `task-manager`
skill, but readable and editable by hand.

## Layout

```
/Tasks
├── README.md      ← this file (conventions)
├── index.md       ← registry table, mirrors each task's frontmatter
├── active/        ← tasks currently being worked on
├── backlog/       ← defined but not started
└── done/          ← completed, kept for history
```

Each task is a folder named `<id>-<slug>/` (e.g. `007-refactor-auth-module/`)
containing:

- `task.md` — immutable definition: goal, scope, acceptance criteria. The
  original intent. Don't edit this as work happens; only if the goal itself
  changes.
- `progress.md` — append-mostly checklist + decision log. This is where work
  gets recorded.
- `resources/` — inputs to the task: specs, designs, screenshots, references.
  Not work products — those go in the actual codebase.

## Conventions

- **IDs are global** and sequential across all three folders, zero-padded to
  three digits (`001`, `042`). The next ID is one past the highest that exists
  anywhere under `/Tasks`.
- **Epics** are tracking tasks with a `code` (e.g. `655`, `code: DPP`). Their
  children are named from it: `DPP-01`, `DPP-02`, … (folder
  `DPP-01-<slug>/`, branch `task-DPP-01-<slug>`, `parent: 655`). Codes and
  child numbers are never reused. Tasks made before this rule keep their
  numbers.
- **Status matches the folder.** A task in `active/` has `status: active`. If
  the frontmatter and folder disagree, the folder wins — fix the frontmatter.
- **Lifecycle moves use `git mv`** so state changes show up in history.
- **`index.md` is kept in sync** by the skill on every create / move / close.
  If it drifts, regenerate it from the frontmatter of every `task.md`.

## Frontmatter

```yaml
---
id: 001
title: Refactor authentication module
status: active        # backlog | active | done
priority: high        # low | medium | high
complexity: medium     # low | medium | high — size/risk of the change
thinking: medium       # low | medium | high — reasoning effort to request
model: sonnet          # haiku | sonnet | opus — suggested model
depends_on: []        # list of task IDs, e.g. [002, 005] or [DPP-01, 541]
created: 2025-11-14
---
```
