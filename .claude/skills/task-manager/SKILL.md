---
name: task-manager
description: Project-scoped task management that lives in a /Tasks directory (backlog/active/done) at the project root. Use whenever the user wants to set up task tracking, create a task, extract tasks from a PRD/spec/document, work on or resume an existing task, check task status, list open tasks, move tasks between backlog/active/done, mark a task done, verify a task's acceptance criteria, write or update test cases for a task, or run a requirements interview / write a PRD for a complex task. Trigger on phrases like "set up tasks", "create a task", "new task: X", "add a ticket", "break this into tasks", "create tasks from this PRD", "extract tasks from this spec", "split this into tickets", "work on task N", "continue task X", "what's next", "what tasks are open", "show task progress", "what's in the backlog", "mark task done", "close task", "this task is complete", "verify task N", "does this actually work", "write test cases for X", "add test cases", "interview me about this feature", "write a PRD for this", "tm-start N", "tm-start-batch", "tm-status", "tm-next", "tm-close N", "tm-house-keep", "tm-explain-task N", "tm-help", or any time the user references a /Tasks folder. Also trigger when the user pastes a task description, PRD, spec, meeting notes, or feature list and asks Claude to track, plan, break down, or resume the work.
---

# Task Manager

A filesystem-based task tracking system for projects. Tasks live in `/Tasks/` at the project root and are organized by lifecycle (`backlog/`, `active/`, `done/`). Each task has its own folder with definition, progress log, and input resources.

## When this skill applies

Seven workflows. Pick the one matching the user's intent:

1. **Setup** — first-time initialization of `/Tasks/` in a project
2. **Create** — add a single new task (usually to backlog or active)
3. **Extract** — break a PRD, spec, or document into multiple tasks
4. **Work** — resume or progress an existing task
5. **Query** — answer questions about task status
6. **Close** — mark a task complete and move to `done/`
7. **Verify** — check that a task's acceptance criteria are actually met, with evidence

Nine typed commands (`tm-start`, `tm-start-batch`, `tm-night`, `tm-status`, `tm-next`, `tm-close`, `tm-house-keep`, `tm-explain-task`, `tm-help`) are described under "Commands" below.

Two capabilities cut across Create/Work rather than being standalone workflows:

- **Interview & PRD** — for complex or thin-but-large tasks, run a short interview and capture a PRD in the task's `resources/` before writing `task.md`. See "Interviewing and PRDs" below.
- **Test cases** — every task carries a `test-cases.md` describing how it will be proven done. See "Writing test cases" below.

If unsure which workflow applies, ask the user briefly. Don't guess — the wrong workflow can corrupt the task structure.

**Distinguishing Create vs Extract:** if the user's input describes one cohesive piece of work, use Create. If it's a document covering multiple features, sections, or deliverables, use Extract. When in doubt, ask: "Is this one task or should I break it into several?"

## Structure overview

```
/Tasks
├── README.md              ← human-facing conventions (from template)
├── index.md               ← machine-readable task registry (kept in sync by the skill)
├── /active                ← tasks currently being worked on
│   └── /001-task-slug
│       ├── task.md         ← immutable definition (goal, scope, criteria)
│       ├── progress.md     ← checklist + decision log (append-mostly)
│       ├── test-cases.md   ← how the task will be proven done
│       └── /resources      ← input files: specs, designs, references
│           └── prd.md      ← optional: PRD for complex tasks (from interview)
├── /backlog               ← defined but not started
└── /done                  ← completed (kept for history)
```

**Why this shape:** `task.md` and `progress.md` are split so the original intent doesn't get edited away as work happens. Lifecycle folders make state changes visible in `git mv` history. Numeric prefixes (`001-`, `002-`) give stable IDs for cross-referencing in commits and other tasks. Children of an epic use the epic's code instead (`DPP-01-`, see "Epics and child tasks").

## Epics and child tasks

An **epic** is a tracking task whose work lands in child tasks. It takes the next global number like any task, plus a `code`. Its children are named from that code, so a child's ID says which epic it belongs to.

- **Epic code:** 2–4 capital letters from the epic's title (Dynamic page planner → `DPP`), stored as `code:` in the epic's frontmatter. It must be unique across `/Tasks` (all lifecycle folders, `done/` included) and is never reused, even after the epic closes.
- **Child ID:** `<CODE>-<NN>`, two digits counting up inside the epic (`DPP-01`, `DPP-02`). The next child takes one past the highest child number that exists for that code anywhere under `/Tasks`. Numbers are never reused, so a dropped child leaves a gap.
- **Child frontmatter:** `id: DPP-01`, `parent: 655` (the epic's number).
- **Folder:** `<CODE>-<NN>-<slug>/`, flat in the lifecycle folders like any task, so each child moves backlog → active → done on its own. The epic keeps its `<id>-epic-<slug>/` folder.
- **Everywhere a task ID shows up, use the child ID:** branch `task-DPP-01-<slug>`, session title `DPP-01 <title>`, commit and PR title `DPP-01: <title>`.
- **`depends_on`** mixes freely: `[DPP-01, 541]`.
- **When to make an epic:** an Extract (Workflow 3) or a split that yields 4 or more tasks toward one goal, or when the user asks for one. Propose the code with the breakdown so the user can change it.
- **Older epics:** epic 655 (`DPP`) was renamed to this format (656–667 became DPP-01 to DPP-12). Other tasks made before this rule keep their numbers unless the user asks to rename them.

The epic's `progress.md` holds a checklist of its children by ID. It closes when every child is in `done/`.

## Workflow 1: Setup

When the user asks to initialize task management in a project (and `/Tasks/` does not yet exist), run the setup script from the project root:

```bash
bash .claude/skills/task-manager/scripts/setup.sh
```

The script is idempotent — it creates the `/Tasks/` structure, copies `README.md` from templates, and creates an empty `index.md`. If `/Tasks/` already exists, it does nothing and tells the user.

After setup, briefly confirm to the user what was created and point them at `Tasks/README.md` for the conventions. Don't dump the full conventions inline — they're already in the file.

## Workflow 2: Create a single task

When the user asks to create one task, follow this order:

### Step A: Assess the input

The input is **thin** if any of these are missing or unclear:
- A clear goal (the *why*, not just the *what*)
- Scope boundaries (what's in, what's out)
- At least one concrete acceptance criterion

The input is **sufficient** when the user gave you a detailed paragraph, a spec, or explicit acceptance criteria. In that case, skip Step B and go directly to Step C.

### Step A.5: Check for multi-frame decomposition (UI tasks only)

If the task is UI / design-driven, count the distinct frames or state variants in the provided resources (mockups, screenshots, design exports):

- **1-2 frames** (a single screen, or a screen plus one variant) → keep as one task. Continue to Step B.
- **3+ frames** (default screen + additional layouts + expanded/collapsed + modal/overlay + loading/empty state + etc.) → **propose decomposition** before continuing. Pause and surface a split:
  - **Primary task**: build one coherent frame in its default state, end-to-end. Components are created in their default state.
  - **Follow-up task per additional frame / state**: alternate layouts, expanded state, modal/overlay, scroll behavior, etc. Each reuses the components from the primary task and adds the variant/state logic.

Why split: a single task spanning many frames invites conflating sizes, missing token gaps, and wide diffs that hide regressions. One frame per task = one source of truth, one acceptance screenshot, one tight iteration loop.

Wait for the user's call before proceeding. They may prefer to keep it omnibus for tiny designs, but for anything non-trivial (≥3 frames or ≥2 state variants beyond simple layout), default to recommending the split.

### Step B0: Is this a complex task? (interview instead of quick questions)

Before the quick questions in Step B, decide whether the task is **complex** — because complex tasks get an interview and a PRD instead, and that decision happens here, not after the task is created.

Treat a task as complex when **two or more** of these hold:
- It spans several files/modules or crosses a boundary between distinct layers (e.g. client↔server, UI↔data).
- Success depends on behavior you can't see from the description (edge cases, error states, data migration, concurrency).
- There are open product decisions the user hasn't made yet.
- The user's request is a direction ("make onboarding better") rather than a defined change.

If complex → run the **interview** and produce a PRD (see "Interviewing and PRDs"), then continue to Step C. If not complex → the Step B quick questions are enough; don't over-ceremony a small task.

### Step B: Ask 1-3 focused questions (only if thin)

Ask the **minimum** needed to fill missing fields. One question per missing field, maximum three. Bundle them into a single message so the user answers in one turn.

| Missing field | Ask something like |
|---|---|
| Goal | "What's the underlying problem this solves? / Why does this matter?" |
| Scope | "Should this also cover X, or is it limited to Y?" |
| Acceptance criteria | "How will you know this is done — what does success look like?" |

If the input has all three, don't ask anything. Asking unnecessary questions is worse than asking none.

After the user answers, **draft the task and create it** — don't go back for more rounds of questions. If something else is unclear, fill in a sensible default and tell the user what you assumed.

### Step B.5: Confirm understanding

Before writing any files, run the **Confirm understanding** check (see that section below) on what you've gathered — goal, scope, acceptance criteria. Wait for the user's yes or correction, then continue. Skip it only for a trivial, fully specified task (a rename, a docs-only edit).

### Step C: Create the task

1. Determine the next task ID by looking at the highest-numbered folder across `active/`, `backlog/`, `hold/` and `done/`. IDs are global, not per-folder. Increment by 1, zero-pad to 3 digits (`007`, `042`, `158`). If the task belongs to an epic that has a `code`, give it the next child ID instead (`DPP-04`, see "Epics and child tasks") and set `parent`.
2. Build a slug from the task title: lowercase, hyphenated, ~3-5 words max. Example: "Refactor the authentication module" → `refactor-auth-module`.
3. Decide placement: `active/` if the user wants to start now or it's clearly in-flight, `backlog/` otherwise. If ambiguous, ask.
4. Create the folder `<placement>/<id>-<slug>/` with subfolder `resources/`.
5. Copy `templates/task.md`, `templates/progress.md`, and `templates/test-cases.md` into the new folder, filling in the frontmatter and prose based on what the user provided. Draft the test cases from the acceptance criteria (see "Writing test cases").
6. If this is a **complex task** and you ran an interview, save the resulting PRD to `resources/prd.md` (see "Interviewing and PRDs").
7. Update `/Tasks/index.md` to include the new task (see "Updating the index" below).
8. Tell the user the task ID, where it landed, the test cases you drafted, and any assumptions you made.

For details on filling out `task.md` and `progress.md`, see `reference/conventions.md`.

## Workflow 3: Extract tasks from a document

When the user pastes a PRD, spec, meeting notes, feature list, or other multi-task document, **do not start creating folders immediately**. Use a propose-confirm-create flow:

### Step A: Read and identify candidate tasks

Read the document fully. Identify discrete, independently-actionable pieces of work. Skip background, motivation, success metrics, and other non-task content.

Aim for tasks that are roughly comparable in size — if one section describes a feature in detail and another mentions it in one line, both might be one task. Don't split too fine; "implement login form" is one task, not five (markup, validation, submit handler, error states, success redirect).

### Step B: Propose the breakdown

Show the user a numbered list before creating anything. Format:

```
I see N candidate tasks in this document:

1. <Title> — <one-line summary>
2. <Title> — <one-line summary> (depends on 1)
3. <Title> — <one-line summary>
...

Want me to create all of these, or should I adjust? You can:
- Drop any (just say "skip 3")
- Merge any ("combine 2 and 4")
- Add ones I missed
- Reword titles
```

If the breakdown is 4 or more tasks toward one goal, propose it as an epic: show the epic and its code first, and number the candidates as children (`DPP-01`, `DPP-02`, …) instead of `1.`, `2.` (see "Epics and child tasks").

Flag dependencies you detect inline (`depends on 1`). Don't ask follow-up questions for each task at this stage — that turns into 30 questions. The propose-confirm loop is the only checkpoint. Open the proposal with a 1–2 sentence restatement of what the document is trying to achieve (the **Confirm understanding** check, kept short), so a misread of the document's intent is caught before the breakdown, not after.

**Requirement coverage.** If the document numbers its requirements or decisions (e.g. `M1`–`M29`, `FR-3`, section headings), tag each candidate task with the ones it covers, and end the proposal with a line listing any requirement that no task covers:

```
Not covered by any task: M7, M12 — intentional, or should I add tasks?
```

Only requirements the document marks as must-have/in-scope count; skip background and non-goals. If the document has no numbering, skip this.

### Step C: Create on confirmation

Once the user confirms (or after they adjust the list), create all approved tasks in sequence. For each:

1. Assign the next sequential ID. For an epic: create the epic first (next global ID plus `code`), then its children as `<CODE>-01`, `<CODE>-02`, … with `parent` set.
2. Place in `backlog/` by default (extracted tasks rarely start active). If the user said "and let's start on task 1," put that one in `active/`.
3. Fill `task.md` from the document content — extract goal, scope, and any acceptance criteria you can find. For criteria not explicit in the doc, draft sensible ones and note in the log that they were inferred. Also copy `templates/test-cases.md` and draft cases from those criteria (keep them lightweight here — flesh them out when the task moves to active).
4. Set `depends_on` based on the dependencies you flagged, and `prd_refs` to the requirement IDs the task covers (omit if the document has none).
5. Update `index.md` once at the end, after all tasks are created — not after each one.

### Step D: Summarize

After creating, give the user a single short summary: "Created tasks 003–008 in backlog. Task 003 also moved to active per your request." Don't recap every task.

## Workflow 4: Work on a task

When the user asks to work on, continue, or resume a task:

1. Find the task folder. The user may reference it by ID (`task 007`), slug (`the auth refactor`), or title. Search `active/` first, then `backlog/`. If found in backlog, ask whether to move it to active first, and run the **readiness check** before moving it (below).
2. Read `task.md` fully — this is the goal, scope, and acceptance criteria. Treat it as authoritative.
3. Read `progress.md` to see what's been done, what's checked off, what the last entry says, and any open blockers.
3.5. **Confirm understanding** (see that section below) when the task is non-trivial or has sat idle: give the user a short restatement of the goal and where things stand, and let them correct it before you start. Skip it when the user just said "continue" on a task you worked on earlier in this same conversation.
4. List the resources in `resources/` so the user knows what's available.
5. **Read the project's own docs and conventions before grepping raw code.** If the project has design/standards/architecture docs (e.g. `CLAUDE.md`, `DESIGN.md`, `ARCHITECTURE.md`, a `docs/` folder), treat those as the source of truth for tokens, conventions, and patterns. Re-deriving conventions from config or generated files is fragile and wastes rounds.
6. **If the task is UI / design-driven and a specialized design-to-code skill is available**, consider invoking it rather than translating freehand — those skills know the canonical extraction patterns.
7. Proceed with the work. After each meaningful step (a checklist item completed, a decision made, a blocker hit), append to `progress.md`. Do not edit `task.md` unless the user explicitly changes the goal.
8. Before telling the user a piece of work is done, **verify it** against `test-cases.md` — don't just claim completion. Run the relevant checks (see the Verify workflow), and log the result in `progress.md`. If new edge cases surface during the work, add test cases for them as you go.

Don't dump the full task content back to the user — summarize where things stand and propose the next step.

### Readiness check (backlog → active)

Extracted tasks often have inferred criteria and lightly drafted cases. Before a task starts, confirm in one pass:

- Every acceptance criterion has at least one test case (fill in the lightweight cases drafted at extraction).
- Each case says whether it is automated or manual, and automated ones name a command that exists in this repo.
- Every task in `depends_on` is in `done/`. If not, say which one blocks and ask whether to start anyway.
- No open question in the PRD or task Notes would change the work. If one would, ask it now, in one message.

Fix what is cheap to fix and log it in `progress.md`. Stop and ask only for blockers. This is a checklist, not a ceremony: for a small task it should take seconds.

## Workflow 5: Query status

When the user asks about open tasks, what's next, or what's blocked:

- For a one-line overview: read `/Tasks/index.md` and summarize.
- For details on a specific task: read its `progress.md` (not `task.md` — progress is what changes).
- For dependencies: parse the `depends_on` frontmatter field across `active/` and `backlog/`.

Keep query responses short. The user wants the answer, not a recap of the structure.

## Workflow 6: Close a task

When the user says a task is done:

1. **Run the Verify workflow first.** Don't close on the user's say-so alone — walk `test-cases.md`, confirm each acceptance criterion has passing evidence, and record it. If some criteria can't be verified (or fail), tell the user which ones and ask whether to close anyway or finish them.
2. Append a final entry to `progress.md` with the completion date, the verification result, and a 1-2 sentence summary of the outcome.
3. Move the task folder from `active/` to `done/` using `git mv` if the project is a git repo, otherwise plain `mv`.
4. Update `/Tasks/index.md` — change status to `done` and update the path.

## Workflow 7: Verify a task

Verification proves acceptance criteria are met with evidence — it is not "I think it works." Run it before marking any work or task done (Work step 8, Close step 1), or on demand when the user asks "does this actually work?"

1. Read `task.md` (acceptance criteria) and `test-cases.md` (the checks).
2. Execute each test case and record the actual result — pass, fail, or blocked. Prefer real evidence over assertion:
   - **Automated:** run the project's own test / lint / build commands (whatever this repo uses — check its README or package/manifest for the script names), ideally targeting the task's area. Paste the relevant output line, not the whole log.
   - **Manual / UI:** follow the steps and capture what you observed — a screenshot, the rendered value, the navigation that happened. Actually run the app and look; don't reason about the result from the source alone.
   - **Unrunnable:** if a case can't be checked (missing dependency, needs a real device or external service), mark it `blocked` and say why — never mark it `pass`.
3. Map each acceptance criterion in `task.md` to at least one test-case result. A criterion with no passing evidence is not met.
4. Record the outcome in `progress.md`: date, what you ran, and the pass/fail/blocked tally. Update the checkboxes in `test-cases.md`.
5. Report honestly. If something failed or is blocked, say so plainly with the evidence — don't round up to "done."

### Independent check (non-trivial tasks)

The session that did the work tends to confirm its own work. For a task with `complexity: medium` or `high`, or one that touched several files, have a fresh subagent re-check before you close:

- Give it only `task.md`, `test-cases.md`, the list of changed files (`git diff --stat` against the task's start), and how to run the project's checks. Do **not** hand it your conclusions or your pass tally.
- Ask it to re-run each case, report pass/fail/blocked with the command and output line, and name any acceptance criterion with no evidence or any changed behavior no test case covers.
- Compare its tally with yours. Any disagreement is a finding: re-run that case yourself, then log both results in `progress.md`.
- The subagent only reports; it does not edit code or mark checkboxes. You apply the results.

Skip this for `low` complexity tasks, docs-only changes, and renames.

Never claim a criterion passes without having actually observed it. A failed or skipped check reported truthfully is worth more than a green tick you can't back up.

## Interviewing and PRDs

For complex tasks (see Step B0 in Workflow 2 for when a task counts as complex), replace the 1-3 quick questions with a short structured interview, then capture the outcome as a PRD in `resources/prd.md`.

**The interview.** Ask in **one batched message**, grouped so the user answers in a single turn. Cover only what's genuinely open — skip anything the user already specified. The dimensions:

- **Problem & why now** — what's broken or missing, and who feels it.
- **Users & trigger** — who does this, and what starts the flow.
- **Scope boundaries** — explicitly in vs. explicitly out (the "out" list prevents scope creep).
- **Behavior & edge cases** — happy path, plus error/empty/loading/offline states that matter here.
- **Constraints** — API contracts, data shape, design tokens, platform quirks, deadlines.
- **Success** — how the user will know it's done (this seeds acceptance criteria and test cases).

Keep it to one round. If the user leaves something open, pick a sensible default, write it into the PRD as an assumption, and flag it — don't loop. Once the answers are in, run the **Confirm understanding** check on them before drafting the PRD; that restatement, plus the user's correction, is the one extra round this workflow allows.

**The PRD.** Copy `templates/prd.md` into `resources/prd.md` and fill it from the interview. The PRD is the reasoning artifact; `task.md` is the distilled contract derived from it. Order of operations: interview → PRD → `task.md` (goal/scope/criteria pulled from the PRD) → `test-cases.md`.

For a single complex task this PRD lives in that task's `resources/`. If the user hands you a PRD that clearly covers *multiple* features, that's the **Extract** workflow instead — don't cram it into one task.

## Confirm understanding

A task written from a misread goal wastes the whole task. Before locking in a task definition (Create, Interview/PRD), starting a non-trivial resume (Work), or breaking down a document (Extract), have the user confirm your reading of it.

1. **If the `in-your-own-words` skill is available** (listed in the available skills, or present at `.claude/skills/in-your-own-words/`), invoke it. Give it the context you've gathered; it restates the goal and the problem in your own words.
2. **If it isn't available**, do the same inline: restate the goal and problem in your own words, in two or three sentences. Then, **once per conversation**, add one line suggesting the install and show the command (see "Installing `in-your-own-words`" below). Don't block on it or repeat the suggestion.
3. Add to the restatement what the task needs confirmed: scope in/out, the acceptance criteria you'd write, and any assumptions you filled in.
4. Ask the user to confirm or correct, and wait. Fold corrections in, then continue. One round only — don't loop; if something is still unclear after the correction, pick a default and flag it as an assumption.

Skip the check for trivial, fully specified tasks, and when the user said "just do it" or already confirmed this exact understanding in the conversation.

### Installing `in-your-own-words`

MIT-licensed, from Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack/skills/in-your-own-words). The skill is one sentence, with no scripts or dependencies. Install it into this project (run from the project root):

```bash
mkdir -p .claude/skills/in-your-own-words && gh api -H "Accept: application/vnd.github.raw" repos/cursor/plugins/contents/pstack/skills/in-your-own-words/SKILL.md > .claude/skills/in-your-own-words/SKILL.md
```

The upstream file sets `disable-model-invocation: true`, so only the user could run it as `/in-your-own-words`. Delete that line from the installed copy so this skill can call it.

## Writing test cases

Every task gets a `test-cases.md` (from `templates/test-cases.md`), authored at creation time and kept current as work reveals new cases. Test cases are the bridge between fuzzy acceptance criteria and verifiable checks.

Guidelines:

- **Derive from acceptance criteria.** Each criterion in `task.md` should map to one or more test cases. A criterion with no test case is untestable — tighten the criterion.
- **Cover more than the happy path.** For non-trivial work, include error, empty, loading, and boundary cases. For UI, include the responsive/state variants that matter (the same frames that drive decomposition in Step A.5).
- **Make each case checkable.** A case has a clear *action* and an *expected result* a reader can confirm without guessing. "Login works" is not a case; "Submit with a valid email + password → lands on Home, token stored" is.
- **Say how it's verified.** Tag each case `automated` (a test/command to run) or `manual` (steps to follow), so the Verify workflow knows what to do.
- **Match the project's test story.** If the repo has a test runner and conventions, write automated cases that fit them and note the command. If a case genuinely can't be automated (native permissions, third-party UI), write it as a manual case rather than skipping it.

Keep `test-cases.md` in sync: when work uncovers a new edge case, add a case for it before fixing it.

## Updating the index

`/Tasks/index.md` is a markdown table that mirrors the YAML frontmatter of each `task.md`. Maintain it manually for now (Claude updates it as part of create/move/close workflows). The columns are:

| ID  | Title | Status | Priority | Complexity / thinking / model | Depends on | Path |

When adding or changing a row, keep alphabetical/numerical ordering by ID, except for epic children: they sit right under their epic's row, in child order, with the title prefixed `↳ `. The epic row's ID cell shows its code too: `655 · DPP`. If the table gets out of sync, regenerate it by reading the frontmatter from every `task.md` under `/Tasks/` and rebuilding the table.

## Frontmatter format

Every `task.md` starts with YAML frontmatter. This is the source of truth for index.md and for any future tooling:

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
prd_refs: []          # optional: PRD requirement/decision IDs this task covers, e.g. [M3, OQ7]
created: 2025-11-14
---
```

Epics add `code: DPP`. Epic children use `id: DPP-01` and add `parent: 655` (see "Epics and child tasks").

`complexity`, `thinking` and `model` tell whoever picks up the task which model and reasoning
effort to use. Set them when creating a task, and explain the rating in the task's
`## Model guidance` section:

- **opus / high**: domain-heavy or high-risk work: subtle correctness, prompt design for weak
  models, legal or language quality, refactors that must change no behavior.
- **sonnet / medium–high**: multi-file features that follow a clear spec or contract, with
  careful fallbacks.
- **sonnet / low–medium**: UI wiring, tests or evals that copy existing patterns.
- **haiku / low**: mechanical edits, docs-only changes, renames.

Status should match the lifecycle folder the task lives in. If they disagree, the folder location wins (it's harder to fake) — fix the frontmatter.

## Commands

Typed commands the user can give in any message. Wherever a command takes a task number, a child ID (`DPP-01`) works the same way. Each hands real work to a **new app session** (`mcp__ccd_session__start_session`, load it with ToolSearch if deferred), never a subagent, so the user can open, steer and stop it. Don't run the task in the current session.

### `tm-start <task number>`

1. Find the task (`active/` then `backlog/`). Read `task.md`, `progress.md`, `test-cases.md`.
2. Run the **readiness check** (Workflow 4). If a dependency isn't in `done/`, or a blocking question remains, stop and tell the user. Don't start.
3. Skip the **Confirm understanding** round here: the user's command is the go-ahead. The new session runs it itself if the task is non-trivial.
4. If the task is in `backlog/`, move it to `active/` (`git mv`) and update `index.md`, in this session, before launching, so two launches can't both claim it.
5. Call `start_session` with `initiation: "user_asked"`, `context: "fresh"`, a worktree, and:
   - `model` from `task.md` `model:` (haiku / sonnet / opus), effort from `thinking:` (low / medium / high). If a value is missing, use sonnet / medium.
   - A short `title`: `<id> <title>` (`DPP-01 Page signals` for an epic child).
   - Branch name `task-<id>-<slug>` (`task-DPP-01-page-signals`).
   - A brief: "Work task <id> with the task-manager skill, from its `task.md` and `test-cases.md`. Log in `progress.md`. Verify per Workflow 7, run `npm run lint` and `npm run build`, then open a PR (base per project rules) and don't merge it. Stop and ask on any blocker." Name the task folder path.
6. Tell the user the session link, model/effort chosen, and any assumption.

### `tm-start-batch <from>-<to>` or `tm-start-batch <n> <n> <n>` or `tm-start-batch from <n>`

The range or list may include several tasks; `from <n>` means every backlog/active task from `<n>` upward, which is a large launch, so confirm the count first. Epics: `tm-start-batch DPP` takes every open child of that epic, and `tm-start-batch DPP-01-04` takes a child range. The epic task itself is never launched; it has no code of its own.

1. Resolve the set of tasks. Drop tasks already in `done/` or already running a session (check `list_sessions`, linked and recent).
2. Build **waves** from `depends_on`:
   - **Wave 1**: tasks whose dependencies are all in `done/`.
   - Later waves wait. They start only after the user merges the earlier PRs and says so (or runs `tm-start-batch` again).
3. Within a wave, never launch two tasks that touch the same files. Compare each task's scope/paths; on overlap, keep the lower ID and defer the other to the next wave.
4. Show the plan in one message (wave 1 launching, waiting tasks and what blocks them, deferred overlaps), cap a launch at **5 sessions**, and ask once to confirm.
5. On yes, run `tm-start` steps 4-5 for each wave-1 task, as `start_session` calls in one message with `mark_chapter` first. Report each session link with its model/effort.

### `tm-night <ids | range | epic>`

An unattended run of named tasks, with a report in the morning. It takes the same arguments as `tm-start-batch`; with none, ask which tasks (never pick on its own). The current session is the **orchestrator**: it launches, evaluates, merges and reports, and writes no task code. All of the night's work collects on a **night branch**, `night/<YYYY-MM-DD>` (add `-2` if taken), which the user merges in the morning. Typing the command is the permission to merge this run's PRs into the night branch, never into `main` or any other branch; it ends with the report and carries to no later session.

**Before the user leaves** (everything that needs them happens here, in one message):

1. Resolve the tasks and build waves as in `tm-start-batch` steps 1-3.
2. Run the readiness check on every task, later waves included. Ask any open question now.
3. Mark up front what the night will park: manual test cases, product decisions, database migrations, paid AI calls.
4. Check the environment: `gh auth status`; the database name in the main checkout's `.env` is not production (print only the name); whether Docker is running (optional).
5. Pick the **base branch** (where PRs currently target: `gh pr list --state merged`; the user may name another). After the confirm in step 7, cut the night branch from `origin/<base>` and push it. Pushes to it don't deploy ("Deploy preview" runs only on `main`).
6. Remind the user to leave the app open and to pick a permission mode that won't stall on prompts (never change it yourself). Ask to keep the machine awake (`mcp__ccd_host__request_keep_awake`).
7. Show the plan (base branch, night branch, waves, models, what will be parked) and ask once to confirm.

**During the night**

- Launch ready tasks as in `tm-start` steps 4-5, with the night branch as `source_branch` and as the PR base, **at most 3 running at once**. No stop time: run until every task is merged or parked. Add to each brief: this is an unattended run, don't merge, don't deploy, don't wait for an answer (log the question in `progress.md` and end), don't make paid AI calls or apply migrations to a shared database; Docker may be used for local checks if available.
- When a session ends, **evaluate** before merging, one PR at a time: merge it with the latest night branch locally, run the task's checks plus related ones, `npm run lint` and `npm run build`; the task must be in `done/` with every test case passed with evidence (all passed but still in `active/` → close it on the branch). Push the result, confirm the PR's base is the night branch, then `gh pr merge --merge`. Never `--auto`, never skip or narrow a check.
- Start the next task only when its dependencies are merged; its brief says to fetch and merge the night branch first.
- **Park, don't stop.** Leave the PR open, don't merge, launch nothing that depends on it, and carry on with unrelated tasks when:
  - a check or test case fails or is blocked, or the session hits a blocker or asks a question
  - a manual test case is left (never self-passed, even with a browser screenshot)
  - the task settles a product decision (switches a default, answers an open question)
  - it adds or changes a database migration (a throwaway Docker database may be used to test it)
  - proving it needs a paid AI call
- A new npm dependency is allowed; record the package and why it was needed for the report.
- Never deploy.
- If the app refuses to start a session on an automated turn, don't work around it: report the task as not started.

**In the morning**

When nothing is left to run, merge `origin/<base>` into the night branch, run `npm run lint` and `npm run build` on the result, and open one PR, night branch → base, listing the tasks in it. **The user merges it** (or names another branch); don't merge it yourself.

Write `Tasks/nightly/<YYYY-MM-DD>.md` (date the run started) and give the same content in chat. Leave the file uncommitted unless the user asks. Write it as soon as nothing is left to run, and update it after each task so a cut-off run still leaves a report.

1. **Needs you**, first: the night branch PR with its lint and build result, then each parked task with its PR link, why, and the exact steps or question (manual cases: what to open, what to click, what to expect).
2. **Results** table: task, result (merged / parked / not started), PR, checks run with pass/fail counts, model, session link.
3. **Merge order**: the night branch PR first, then the parked PRs (retarget them to the base branch once it's merged).
4. **New dependencies**: package, task, reason.
5. **Deploys**: if the base is `main`, merging the night branch PR can deploy the live preview; say so.
6. **Found along the way**: failures already on `main`, bugs and follow-ups noticed but not fixed.
7. **Cleanup**: suggest `tm-house-keep` (don't run it).

### `tm-house-keep`

Dry run first, one confirmation, then clean. Never touch anything unmerged or dirty.

1. List candidates:
   - **Worktrees** under `D:\Projects\CLAUDE-Worktrees\AI ECOM\` (`git worktree list`) whose branch is merged (PR merged, or contained in the base branch) **and** whose tree is clean, or whose task is in `done/`.
   - **Local branches** merged into the base branch, not checked out anywhere.
   - **Sessions** (`list_sessions`) that ended, whose task is in `done/` or PR is merged, and that aren't running.
2. Mark and skip, with the reason: dirty trees, unpushed commits, unmerged branches, detached HEADs with no matching task, the current session's worktree and the main checkout.
3. Show the list (worktree, branch, session, reason) and ask for **one** confirmation. Offer "all", or drop by number.
4. On yes: for each worktree, unlink any `node_modules` junction first (`cmd /c rmdir <path>\node_modules`, which removes the link, not the target), then `git worktree remove` (no `--force`); delete the merged branch (`git branch -d`, never `-D`); archive the session (`archive_session`). Run `git worktree prune`.
   If `git worktree remove` leaves the folder behind (pnpm `node_modules` and `.next` paths over 260 characters defeat `Remove-Item` and `rmdir`), empty it from an empty directory, then delete it:

   ```powershell
   $empty = Join-Path $env:TEMP 'tm-empty-dir'; New-Item -ItemType Directory -Force -Path $empty | Out-Null
   robocopy $empty '<worktree path>' /MIR /NFL /NDL /NJH /NJS /NP
   Remove-Item -LiteralPath '<worktree path>' -Force
   ```

   Only for folders already confirmed clean and merged. `/MIR` doesn't follow links out of the folder. If a process holds the folder open (often an idle session's working folder), report it and skip; delete it after that session closes.
5. Report what was removed and what was kept and why. Remote branches are not deleted.

### `tm-explain-task <task number>`

1. Find the task, read `task.md`, `progress.md`, `test-cases.md` and `resources/prd.md` if present.
2. Invoke the `in-your-own-words` skill with that context (inline restatement if it isn't installed; see Confirm understanding). Cover: the goal and the problem, scope in/out, acceptance criteria, where it stands now, dependencies and what they block.
3. Read-only: change no files, start no session. Answer in the current session, briefly.

### `tm-status`

**Reading tasks:** list only the task folders under `backlog/`, `active/`, `done/` (skip `.gitkeep`), and trim frontmatter values (files may use CRLF). **Matching a PR to a task:** by head branch containing `task-<id>` or `<id>-` (`task-DPP-01`, `DPP-01-` for a child; `gh pr list --state all --head <branch>`), never by searching the number, which matches unrelated PRs. Match the whole child ID: `DPP-1` must not match `DPP-10`.

**Epics:** group rows under their epic (in `tm-status` and `tm-next`) with a progress line such as `DPP — Dynamic page planner: 3/12 done`.

Read-only. One table of every task in `active/` (and any backlog task with a session): ID, title, session (link and state from `list_sessions`), PR state (`gh pr list`, matching the task's branch), checklist progress from `progress.md` (done/total), and a flag: `blocked` (unmet `depends_on` or a logged blocker), `needs merge` (PR open, checks green), `needs you` (session waiting on an answer), `stale` (no session and no PR). End with one line of what needs the user next.

### `tm-next`

Read-only proposal. List backlog tasks that are ready: every `depends_on` in `done/`, readiness check passes, no file overlap with a running task (see `tm-start-batch` step 3). Order by `priority`, then ID. Show up to 5 with model/effort, plus what each blocked task is waiting on. End with: "Run `tm-start-batch <ids>` to launch these."

### `tm-close <task number>`

Run after the user has merged the task's PR.

1. Find the task in `active/`. Confirm its PR is merged (find it by head branch as in `tm-status`, then `gh pr view`); if not, stop and say so, and don't close.
2. Check `test-cases.md` is fully ticked with passing evidence in `progress.md`. If not, stop and ask whether to close anyway (Workflow 6 step 1); never narrow scope to close.
3. Append the final `progress.md` entry (date, PR link, verification result, 1-2 sentence outcome), `git mv` to `done/`, update `index.md`.
4. List tasks that were waiting only on this one and are now ready; offer `tm-next`. For an epic child, tick it in the epic's `progress.md`; if it was the last open child, say the epic can close.
5. Offer to clean this task's worktree, branch and session using the `tm-house-keep` rules (one confirmation, merged and clean only).

### `tm-help`

Print this table and nothing else (no file reads, no sessions):

| Command | What it does |
|---|---|
| `tm-start <n>` | Check readiness, then start task `n` in a new session (model/effort from the task) |
| `tm-start-batch <from>-<to>` | Start a range or list in dependency waves, max 5 at once (`tm-start-batch DPP` = a whole epic) |
| `tm-night <ids>` | Unattended run: confirm once, run in waves, merge what passes into a night branch, report in the morning |
| `tm-status` | Table of tasks in flight: session, PR, progress, what needs you |
| `tm-next` | Tasks ready to start now, with the launch command |
| `tm-close <n>` | After merge: verify, move to `done/`, update index, offer cleanup |
| `tm-house-keep` | Dry-run, confirm once, then clean merged worktrees, branches, sessions |
| `tm-explain-task <n>` | Explain a task in plain words (read-only) |
| `tm-help` | This list |

`<n>` can be a task number (`655`) or an epic child ID (`DPP-01`).

## Reference files

For deeper detail, read these only when needed:

- `reference/conventions.md` — full conventions, template field meanings, examples of well-formed task.md and progress.md, edge cases (renaming, splitting, merging tasks)

Templates copied into each task folder:

- `templates/task.md` — immutable definition
- `templates/progress.md` — checklist + decision log
- `templates/test-cases.md` — verifiable checks per acceptance criterion
- `templates/prd.md` — PRD for complex tasks (goes in `resources/prd.md`)

## Notes

- Resources in `/resources` are **inputs** to the task (specs, designs, screenshots, reference docs). Work products go in the actual codebase, not the task folder. The one exception is `resources/prd.md` — a PRD produced by the interview is a planning input for the task, so it lives with the other resources.
- `progress.md` is committed to git. To keep history clean, batch progress updates into meaningful commits rather than committing after every checkbox tick.
- If the user works in a non-git project, the workflow is identical — just skip the `git mv` step.