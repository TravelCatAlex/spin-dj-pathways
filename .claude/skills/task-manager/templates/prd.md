# PRD — <task title>

> Reasoning artifact for a complex task, captured from the interview. `task.md`
> is the distilled contract derived from this. If a decision changes, update it
> here first, then reconcile `task.md`.

**Task:** <id>-<slug>
**Date:** <YYYY-MM-DD>
**Status:** draft | agreed

## 1. Problem & why now

<What's broken or missing, who feels it, and why it's worth doing now.>

## 2. Users & trigger

<Who performs this, and what event/screen/action starts the flow.>

## 3. Scope

**In:**
- <included>

**Out:**
- <explicitly excluded — the fence against scope creep>

## 4. Behavior

**Happy path:** <the main flow, step by step.>

**Edge & error cases:** <empty, loading, offline, failure, boundary, concurrency
— whichever apply. These become negative test cases.>

## 5. Constraints & dependencies

<API contracts, data shape, design tokens, platform quirks, other tasks this
depends on, deadlines.>

## 6. Success criteria

<How the user will know it's done. These seed the acceptance criteria in
`task.md` and the cases in `test-cases.md`.>

## 7. Open questions & assumptions

<Anything the interview left unresolved. For each, the default you chose so work
isn't blocked — flag these to the user.>
