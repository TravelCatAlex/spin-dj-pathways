---
id: 000
title: <task title>
status: backlog        # backlog | active | done
priority: medium       # low | medium | high
complexity: medium     # low | medium | high — size/risk of the change
thinking: medium       # low | medium | high — reasoning effort to request
model: sonnet          # haiku | sonnet | opus — suggested model
depends_on: []         # list of task IDs, e.g. [002, 005] or [DPP-01, 541]
# code: DPP            # epics only: 2-4 capitals, unique, never reused
# parent: 655          # epic children only (their id is <CODE>-<NN>, e.g. DPP-01)
prd_refs: []           # optional: PRD requirement/decision IDs covered, e.g. [M3, OQ7]
created: <YYYY-MM-DD>
---

# <task title>

## Goal

<The why. What underlying problem does this solve? One or two sentences.>

## Model guidance

**Complexity <c> · thinking <t> · suggested model <m>.** <Why: what makes this
task hard or easy (domain knowledge, subtle edge cases, prompt tuning, plain UI work).>

## Scope

**In:**
- <what this task covers>

**Out:**
- <explicitly excluded, to prevent scope creep>

## Acceptance criteria

Number each criterion `AC-n` so test cases can reference it (`covers: AC-1`).

- [ ] **AC-1:** <concrete, checkable condition that means "done">
- [ ] **AC-2:** <another>

## Notes

<Optional. Anything that clarifies intent but isn't scope or criteria.>
