# Progress: Admin page — record which WellnessLiving client is a student's parent

## Checklist

- [x] Migration `0076` (other repo): admin-gated reads for the roster and search.
- [x] `is_admin` in the portal's role module, as a capability beside the role.
- [x] `/admin` guard, and the proxy's session rule.
- [x] The student list, unmapped first, with WL profile links.
- [x] Map / unmap, with the relationship type.
- [x] The cannot-sign warning at save time.
- [x] Tests for the decision logic. 32 tests, 10 mutations all red.
- [x] Docs.
- [ ] Run it against a real database. Needs 0075 and 0076 applied.
- [ ] A human should look at the page. It has been type-checked and built, never opened.

## Last step

Built and verified as far as it can be without a database: `npm run verify`
(tests + build) passes. The page has never been opened in a browser, because
migrations 0075 and 0076 are not applied anywhere.

## Blockers

- Migrations `0075` and `0076` are not applied anywhere, so nothing here has
  run against a real database. Everything below the UI is therefore unproven in
  the one way that matters: the RPC names, argument names and returned column
  names are written to match the migrations, and only an actual call confirms it.
- `npm run lint` is broken in this repository and was before this change:
  `next lint` was removed in Next 16 and there is no `eslint.config.*` file.
  A flat config was attempted and backed out - `eslint-config-next` here does
  not export one in the shape ESLint 9 expects, and chasing it is its own task.
  `npm run verify` is therefore tests + build, both of which do run.

## Log

### 2026-12-02

- Task created as the portal half of task 042.
- Read the existing auth shape: `requireRole` compares a role for **equality**,
  so it cannot express a capability. An admin is normally also a teacher, so
  `/admin` must not join `ROLE_PREFIXES` — `prefixOwner` drives the cross-role
  redirect, and an admin-teacher standing on `/admin` would be bounced to
  `/teacher` forever.
- Found the real constraint: **the portal cannot read `public`**. The roster,
  the FI groups and the parent search all live in the WellnessLiving mirror,
  which 0047 made unaddressable and which carries RLS with no policies. Chose
  admin-gated `security definer` functions over opening the mirror or using a
  service-role client.

### 2026-12-02 (build)

- Found the constraint that shaped everything: **the portal cannot read
  `public`**. The roster, the FI groups and the parent search all live in the
  WellnessLiving mirror, which 0047 deliberately made unaddressable and which
  carries RLS with no policies. Two alternatives were rejected - admin policies
  on the mirror reverse 0047 for one page, and `person` sits beside
  `purchase`; a service-role client is the hole `app/lib/supabase.ts` already
  records as open. Chose three admin-gated `security definer` functions,
  migration `0076` in the royalty repo.
- Those functions check `app.current_is_admin()` **themselves**. The route
  handlers deliberately contain no role check: a teacher calling them gets an
  empty list from the database, not a 403 from an `if`.
- The WRITE is the other way round - straight to `app.student_parent` through
  the viewer's session, so 0075's four policies are what permit it. Routing the
  write through a definer function would have made those policies decorative.
- `/admin` is NOT in `ROLE_PREFIXES`. `prefixOwner` drives the cross-role
  redirect, and the studio admin is also a teacher, so listing it there would
  bounce them off their own page forever. Added `requiresSession()` instead,
  which the proxy now uses: both kinds of prefix need a session, only one kind
  owns a role. There is a test for exactly this.
- The relationship list and the eligible set come from the database
  (`signoff_relationship_types()`), not from a constant here. Four statements
  of one rule across two repositories was the thing to avoid.
- `rowState` has a fourth state, `unreachable`: mapped, eligible, and the
  parent's profile has no email. It looks finished and sends nothing, and the
  only place to catch it cheaply is this screen. The search results show each
  candidate's address before the admin picks, for the same reason.
- 32 tests; 10 mutations each turned them red, including treating
  `care_receiver` as `caregiver`, making `/admin` a role prefix, and
  matching the prefix with a bare `startsWith` so `/administrators` would
  inherit the guard.
- Added vitest (2.1.9, matching the royalty repo) - this repository had no test
  framework at all.

### 2026-12-02 (admins who are not in WellnessLiving)

The studio said a WellnessLiving profile must not be compulsory for an
administrator. It was, because every identity comes from the sync’s
projection. Migration `0077` in the royalty repo closes that; this repo
carries the half that decides where such a person lands.

- `landingFor(role, isAdmin)` is new beside `homeFor(role)`. It had to be a
  second function rather than a change to the first: `homeFor` takes a role,
  and an admin with no WL profile has none, so it answered `/login` while
  `requireRole` answered `/unlinked`. Either way the person who administers
  the studio signed in and was told they were not linked to anybody.
- `/auth/verify` and `/api/v1/me` now read `is_admin` alongside the role, and
  both use `landingFor`. An admin who ALSO teaches still lands on `/teacher`:
  teaching is what they do all day and mapping parents is an errand.
- `requireRole` sends a role-less admin to `/admin` rather than `/unlinked`.
  The import of `require-admin` is dynamic there, because that module imports
  this one and a static import would be a cycle.
- The `/admin` link finally exists — in `app/teacher/layout.tsx`, resolved on
  the server so a non-admin teacher is not sent markup for a section they
  cannot open. It is deliberately NOT in `TEACHER_NAV`: that list drives a
  view switch inside one page (`onTabChange`, not `href`) and `DashboardLayout`
  is shared with the student portal, so teaching it about routes to hang one
  link off it would change a component two sections depend on.
- 4 more tests (36 total). 3 mutations on the landing rule each turned them
  red, including the one that matters most: making every role-less identity
  land on `/admin`, which would send genuinely unlinked people to a section
  they cannot read.

`0077` is **not applied**. `0075` and `0076` are, in dev — confirmed by probe.

### 2026-12-02 (the page had no styling, then no chrome)

Two corrections, both mine, both found by the user opening the page.

- **It rendered as raw HTML.** I had written CSS class names — `admin-table`,
  `admin-page` — and this repository has no component CSS at all. `globals.css`
  says so in its header: "All component styling is expressed as Tailwind
  utilities in the JSX." Every class I wrote styled nothing. Rewritten with
  utilities and the `@theme` tokens (purple, ink, ink-soft, line, surface,
  canvas).
- **It still did not look like the rest of the app.** Styling it was not the
  same as wearing the same chrome. Added `AdminShell`, mirroring `TeacherShell`:
  the shared `DashboardLayout` (sidebar, responsive stack below 760px,
  sign-out, profile block) with `TopBar` above the content and the page itself
  inside a `Card`, which is how the teacher page is built.

Two decisions worth recording:

- `TopBar` sits in **AdminShell**, not in the page, which is the opposite of
  the teacher portal. The teacher page is a client component and takes the
  user from context; this page is a Server Component because it reads the
  roster straight from the database, and the user it would greet is only known
  on the client.
- `/api/v1/me` now returns a display name, read from the caller’s own teacher
  or student row through their own session — or from `identity.admin_name`
  (0077) for an administrator who has neither. A name is not a WellnessLiving
  key, so the rule that route states about never returning `uid` or `k_staff`
  is untouched.

The sidebar carries one item. That is honest rather than sparse: it is the
only thing an administrator does here, and filler entries would be navigation
for pages that do not exist.

36 tests, type-check and build all pass. The page has still only been seen
unstyled; nobody has looked at the chromed version.

### 2026-12-02 (pagination)

- 25 a page, with the page number in the **URL** rather than component
  state: the page is a Server Component and cannot hold a cursor between
  renders, and the query string means a refresh keeps your place, the page
  can be linked to, and the back button walks back through the roster.
- `rowState()` and `needsAttention()` are **gone**. The counts had to move to
  SQL (a page of twenty-five cannot count 216), and counting what needs
  attention means defining it — so `state` comes from
  `signoff_admin_roster()` (0078) and this repo renders it.
- `parsePage()` and `pageWindow()` were extracted so the arithmetic stays
  testable after the state logic left. The last page is counted from the rows
  actually returned, not from arithmetic, which would claim "201-225 of 216".
- Also fixed: a search under two characters said "Nobody matched", which was
  a lie — nobody was looked for. It now says to type more, and a genuine
  miss quotes what was searched for.
- 45 tests. 6 new mutations all red, including trusting the page number
  straight from the URL (which reaches the database inside an OFFSET) and
  assuming a full last page.
