---
id: 001
title: Admin page — record which WellnessLiving client is a student's parent
status: active
priority: high
depends_on: []
created: 2026-12-02
---

# Admin page — record which WellnessLiving client is a student's parent

## Goal

A studio admin can open this portal, see every SDC student, open that student's
WellnessLiving profile, read the Relationships section, and record who their
parent is. The royalty-reporting service then emails each lesson sign-off form
to that parent instead of to the studio admin, who forwards it by hand today.

This is the **portal half** of task 042 in the `Royalty-Reporting-Automation`
repository. The database and sync halves are written there (migration `0075`,
branch `features/HRRAFEBAV-178`) and **cannot be deployed without this page**:
with no way to create a mapping, every SDC lesson would be held and no sign-off
would go out at all. The two halves land together.

## Why a human records it

WellnessLiving has **no relationships API**. WL Support (George), Nov 2026: the
profile's Relationships section is UI-only, no endpoint returns it, no
credential level unlocks it, and seven candidate paths were probed and all 404.
The SDK's `Wl\Family\Relation\RelationModel` exists but is not exposed — and its
POST/DELETE create and delete real relationships, so it is never probed.

## Why the admin records a uid, not an email address

Measured 2 Dec 2026: a parent shown in that section is themself a WL client,
with their own uid, profile and email. Student Ryan Deegan (`uid 32277096`) →
Tara Deegan (`uid 57584618`), and both were already in `public.person` with a
non-null email. So the admin picks the **person**, and the address is read live
from `person.email`, which the royalty service's clients sync refreshes. An
address typed here would be a second copy of a value WellnessLiving owns, and it
would go stale silently — the symptom being a form nobody receives, weeks later.

## Scope

- `/admin`, a new prefix with its own guard. Admin is a **capability**
  (`app.identity.is_admin`), **not a third role**: `identity_one_role_check`
  (migration 0039) makes student and teacher exclusive, and the studio admin is
  normally also a teacher.
- A page listing SDC-group students, **unmapped first**: name, WL uid, FI
  group(s), the mapped parent, and a link to that student's WL profile.
- Map / unmap, choosing the parent by searching `person` and choosing the
  relationship type from WellnessLiving's own ten.
- A plain warning, **at the moment of saving**, when the chosen type cannot sign.
- The reads the page needs, as admin-gated `security definer` functions — see
  the constraint below.

## Out of scope

- Reading the relationship from WL. There is no endpoint.
- Parent logins. Parents receive email only.
- Changing what the royalty service sends, or who signs — that is task 042 and
  is already built in the other repository.
- Mapping the 217 students. That is studio data entry, done through this page.

## Acceptance criteria

- [ ] An admin sees every SDC student, unmapped first, and can open each one's
      WL profile from their row.
- [ ] Recording a parent stores a **uid**, and the page shows the address read
      from that person's row rather than one typed here.
- [ ] Choosing a relationship type that cannot sign still records the mapping,
      and says plainly that no form will be sent for it.
- [ ] A student, a teacher and a signed-out visitor can reach none of it.
- [ ] `npm run lint` and `npm run build` pass.

## Constraints & notes

- **The portal cannot read `public` at all, and that is deliberate.** Migration
  0047 moved the portal's tables into `app` precisely so the WellnessLiving
  mirror is "not addressable at all"; `person`, `member_group` and
  `member_group_member` have RLS on with **no policies**, so the viewer's
  session reads nothing from them. This page needs exactly three facts out of
  that mirror: the SDC roster, a student's FI groups, and a person search for
  the parent. They are exposed as `security definer` functions that check
  `app.current_is_admin()` themselves (migration `0076`, in the other repo) —
  not by opening the mirror to the portal, and not by handing the page a
  service-role client that asks nobody who is calling.
- **Writes go straight to `app.student_parent` under RLS**, not through a
  function. 0075's four admin-only policies are the protection, and routing the
  write through a definer function would move that decision out of the database.
- **This is Next.js 16.3.5**, whose conventions differ from older ones — see
  `AGENTS.md` and `node_modules/next/dist/docs/`.
- **This repository has no test framework.** One is added here for the pure
  decision logic rather than left absent on a page that handles a minor's
  parent's email address.

## Resources

- `resources/` — the two WellnessLiving screenshots are in the other repo, at
  `Tasks/active/042-signoff-parent-email-mapping/resources/`.
