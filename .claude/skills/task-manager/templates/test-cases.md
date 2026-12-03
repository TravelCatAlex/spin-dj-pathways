# Test Cases

How this task is proven done. Each case maps to one or more acceptance criteria
in `task.md`. Tag each as `automated` (a command/test to run) or `manual`
(steps to follow). Tick a case only when you've observed it pass — see the
Verify workflow.

## Cases

### TC-1 — <short name>  ·  covers: AC-1  ·  automated

- **Setup:** <preconditions / state>
- **Action:** <what you do — the command to run (using this repo's own test/build tooling), or the manual steps>
- **Expected:** <the observable result that confirms it>
- **Status:** [ ] not run · [ ] pass · [ ] fail · [ ] blocked
- **Evidence:** <output line, screenshot path, or observed value — filled at verify time>

### TC-2 — <short name>  ·  covers: AC-2  ·  manual

- **Setup:** <preconditions>
- **Action:** <steps>
- **Expected:** <result>
- **Status:** [ ] not run · [ ] pass · [ ] fail · [ ] blocked
- **Evidence:**

<For a task that changes our own app screens (intake flow, brief review, look picker,
HomeEditor, /structures), keep this case:>

### TC-n — Design review  ·  covers: <UI criteria>  ·  manual

- **Setup:** The changed screen running locally (`npm run dev`).
- **Action:** Run Impeccable `critique` and `audit` on the changed screen (see CLAUDE.md "Design skills"); fix or justify each finding. If motion changed, also run Emil `review-animations`.
- **Expected:** No unresolved high-severity findings; the rest fixed or noted in `progress.md`.
- **Status:** [ ] not run · [ ] pass · [ ] fail · [ ] blocked
- **Evidence:**

## Edge / negative cases

<Error, empty, loading, offline, boundary, and state-variant cases. Don't leave
this empty for non-trivial tasks — the happy path alone doesn't prove done.>

## Coverage check

Every acceptance criterion in `task.md` should appear in a `covers:` above. List
any criterion without a case here and tighten it — an untestable criterion is a
vague one.
