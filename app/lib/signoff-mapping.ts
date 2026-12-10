/**
 * The decisions the parent-mapping page makes, with no React and no database
 * around them — so they can be tested, and so the page cannot quietly disagree
 * with the database about who may sign.
 *
 * WHAT IS DELIBERATELY NOT HERE: the list of relationship types, and which of
 * them may sign. Both come from the database (`signoff_relationship_types()`,
 * migration 0076) because `app.student_parent`'s check constraint and
 * `app.signoff_can_sign()` are the real definitions. A copy here would be a
 * fourth statement of the same rule across two repositories, and the first time
 * one changed the page would either offer an option that fails on save or stop
 * offering one that is still valid.
 *
 * What IS here is how to SAY it to a human, which is this repository's job.
 */

/** One of WellnessLiving's ten, as the database stores it. */
export type RelationshipType = string;

export interface RelationshipOption {
  readonly value: RelationshipType;
  readonly can_sign: boolean;
}

export interface RosterRow {
  readonly uid: string;
  readonly student_name: string;
  readonly fi_titles: readonly string[];
  readonly parent_uid: string | null;
  readonly parent_name: string | null;
  readonly parent_email: string | null;
  readonly relationship_type: RelationshipType | null;
  readonly can_sign: boolean | null;
  readonly mapped_at: string | null;
  /**
   * How many relationships the student has in total (0083).
   *
   * THE ROW'S OWN FACT, which is why it may ride on the row when 0082 took
   * three counts OFF it. Those described the whole roster, so a view matching
   * nothing had no row to carry them and the page read an absence as a zero.
   * This describes THIS student and cannot outlive its row. The rule 0082
   * established is "a total must not travel on a row a filter can remove", not
   * "rows may not carry numbers".
   */
  readonly relationship_count: number;
  /** Decided by `signoff_admin_roster()` (0078), not here — see `RowState`. */
  readonly state: RowState;
  /**
   * How many attended lessons are stuck behind this student's missing mapping,
   * and the date of the earliest (migration 0090).
   *
   * THE ROW'S OWN FACT, like `relationship_count` and for the same reason: it
   * describes this student and cannot outlive the row. The whole-roster totals
   * are in `RosterCounts`.
   *
   * ZERO FOR A STUDENT WHO IS READY, decided in SQL and not here. A lesson's
   * `skip_reason` records what was true when it was processed, and 57 of the 64
   * students holding one on 10 Dec 2026 had been mapped since. The gate lives
   * beside the state it depends on so that this page and the approvals page
   * cannot disagree about who is waiting.
   *
   * OPTIONAL, because the database is migrated separately from this portal: a
   * portal deployed ahead of 0090 reads undefined and draws no badge, no tab
   * and no tile, rather than a zero that would read as "nothing is waiting".
   */
  readonly held_lesson_count?: number | null;
  readonly held_since?: string | null;
}

/**
 * One relationship recorded for a student, as `signoff_student_relations()`
 * returns it (0083). The panel's list is these; the roster row carries only the
 * one that receives.
 */
export interface RelationshipRow {
  readonly id: string;
  readonly uid: string;
  readonly parent_uid: string | null;
  readonly parent_name: string | null;
  readonly parent_email: string | null;
  readonly relationship_type: RelationshipType;
  readonly can_sign: boolean;
  readonly is_recipient: boolean;
  readonly mapped_at: string | null;
}

/**
 * The suffix the roster row shows after the recipient: `+2`, or '' for one.
 *
 * A COUNT, NOT A LINK. It tells the admin to open the row, which is where the
 * list already is — a link would be a second route to the same panel and a
 * second thing to keep in step with it.
 *
 * Counts the OTHERS, not the total: the row already shows one of them by name,
 * so "Ryan Deegan · Parent +2" means three relationships. Showing the total
 * would read as "Ryan plus two more" while meaning "Ryan, who is one of two".
 */
export function relationshipMore(total: number): string {
  const others = Math.trunc(total) - 1;
  return others > 0 ? `+${others}` : '';
}

/**
 * Would removing this relationship leave the student with nobody to send to?
 *
 * The panel asks before removing a recipient, because the consequence is
 * invisible from the row: the student stops receiving sign-off forms and
 * nothing on the page says so until the next lesson does not arrive. Removing
 * a non-recipient changes nothing about where the form goes, so it is not
 * worth a confirmation.
 *
 * Deliberately does NOT suggest a replacement. Promoting whoever remains would
 * be this code choosing a child's sign-off address, which is the one decision
 * the schema refuses to make (0083).
 */
export function removalLeavesNoRecipient(
  relations: readonly RelationshipRow[],
  id: string,
): boolean {
  const going = relations.find((r) => r.id === id);
  if (going === undefined || !going.is_recipient) return false;
  return !relations.some((r) => r.id !== id && r.is_recipient);
}

/**
 * How many students the search leaves, split by whether they are ready.
 *
 * SEPARATE FROM `RosterRow` since 0082, and that separation is the whole point.
 * These three used to be columns on every roster row, read off the first one —
 * so a view matching no students returned no rows, and every total on the page
 * fell back to zero. An admin who removed their only link was told the studio
 * had 0 students and 0 needing attention, when it had 216 of each.
 *
 * A number describing the whole roster cannot travel on a row from one page of
 * one view of it. `signoff_admin_roster_counts` always returns exactly one row,
 * so zero now means zero rather than "the query discarded this".
 */
export interface RosterCounts {
  readonly all_count: number;
  readonly attention_count: number;
  readonly linked_count: number;
  /**
   * How many students are holding attended lessons, and how many lessons that
   * is (migration 0090). Two numbers because they answer two questions: the
   * first is how many mappings would clear the backlog, the second how big the
   * backlog is - 7 students and 12 lessons on 10 Dec 2026.
   *
   * Optional for the reason the row's own count is: the database migrates
   * separately from this portal.
   */
  readonly waiting_count?: number | null;
  readonly waiting_lesson_count?: number | null;
}

/**
 * The held-lesson count as a number, from a row or a counts object that may not
 * carry one at all.
 *
 * ABSENT AND ZERO ARE NOT THE SAME THING and this is the one place that decides
 * what to do about it. Absent means a database that has not been migrated: the
 * page draws nothing rather than claiming nothing is waiting. Both arrive here
 * as 0 - what differs is `heldCount` being asked at all, which the callers gate
 * on `hasWaiting` below.
 *
 * Numbers rather than `?? 0` at every call site because PostgREST sends bigint
 * as a STRING: `count(*)` over 12 lessons arrives as "12", and "12" > 0 is true
 * while "12" + 1 is "121". Every other count on this page goes through
 * `Number()` for the same reason.
 */
export function heldCount(value: number | string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Does this database know about held lessons at all?
 *
 * The question a tile and a tab must ask before drawing themselves, and it is
 * NOT "is the count more than zero": a studio with nothing waiting and a portal
 * running ahead of its migration look identical through `heldCount`. Only the
 * presence of the field tells them apart.
 */
export function hasWaiting(counts: RosterCounts | undefined): boolean {
  return (
    counts !== undefined &&
    counts.waiting_count !== undefined &&
    counts.waiting_count !== null
  );
}

/**
 * The first option whose label starts with what the admin has typed, or -1.
 *
 * Type-to-select, which a native `<select>` provides and a custom listbox has
 * to implement. Matched on the LABEL rather than the stored value, because the
 * label is what the admin is reading: typing "c" should reach "Care receiver",
 * and `care_receiver` and `caregiver` both start with the same letters anyway.
 *
 * Case-insensitive, and an empty string matches nothing rather than the first
 * option — a stray modifier key should not silently move the selection.
 */
export function optionStartingWith(
  options: readonly { readonly value: string }[],
  text: string,
): number {
  if (text === '') return -1;
  const needle = text.toLowerCase();
  return options.findIndex((o) => relationshipLabel(o.value).toLowerCase().startsWith(needle));
}

/**
 * A row the admin has just saved, held in place in a view it no longer belongs
 * to, with the position it occupied when they saved.
 */
export interface PinnedRow {
  readonly row: RosterRow;
  readonly index: number;
}

/**
 * The roster to render, with a just-saved row kept where it was.
 *
 * WHY THIS EXISTS. Linking a parent from "Needs attention" makes the student
 * ready, so the next render of that view correctly does not contain them — the
 * row vanishes from under the admin mid-confirmation, taking the open panel
 * with it. In a 216-student backfill that is the moment the work disappears,
 * and the scroll position with it.
 *
 * So the row stays until the admin closes it. The row held here is the one the
 * SAVE ENDPOINT returned, read back through `signoff_admin_roster` — not one
 * assembled here. Deciding client-side that a saved mapping means "ready" would
 * copy the definition of `state` out of SQL (0078, 0082) into TypeScript, where
 * it would be wrong for the case it exists for: a parent whose profile carries
 * no email is `unreachable`, and looks identical from the portal.
 *
 * The pin outlives one refresh, not the session: closing the panel, or opening
 * another student, drops it and the row leaves.
 */
export function withPinnedRow(
  roster: readonly RosterRow[],
  pinned: PinnedRow | null,
): readonly RosterRow[] {
  if (pinned === null) return roster;

  const at = roster.findIndex((r) => r.uid === pinned.row.uid);

  // Still in this view — the save did not move it (a change of relationship
  // type, say, or an unreachable parent that leaves it needing attention).
  // Substituted rather than left alone so the row shows the saved result.
  if (at !== -1) {
    const next = roster.slice();
    next[at] = pinned.row;
    return next;
  }

  // Gone from this view: put it back where it was.
  //
  // No upper clamp. The list it returns to is one row shorter than the one it
  // left, so the last row of a page saves at an index past the end — and
  // `splice` already appends in that case. A `Math.min` here read as prudent
  // and changed nothing, which a mutation proved by surviving its removal.
  //
  // The lower guard is real: a negative index makes `splice` count back from
  // the end and insert the row somewhere arbitrary.
  const next = roster.slice();
  next.splice(Math.max(0, pinned.index), 0, pinned.row);
  return next;
}

/**
 * How many students the view the admin is standing on contains — the number
 * that pages it.
 *
 * CHOSEN HERE RATHER THAN ASKED OF THE DATABASE. `all`, `attention` and
 * `linked` are all three of the counts, so a `p_filter` argument on the counts
 * function would be the view logic written a second time, in a second place,
 * free to disagree with the roster's own `WHERE`. One definition, in SQL;
 * one selection, here.
 *
 * Counts arrive from PostgREST as `bigint`, which can come back as a string —
 * hence `Number()` at the boundary rather than trusting the shape.
 */
export function totalForView(view: RosterView, counts: RosterCounts | undefined): number {
  const all = Number(counts?.all_count ?? 0);
  const attention = Number(counts?.attention_count ?? 0);
  const linked = Number(counts?.linked_count ?? 0);

  if (view === 'attention') return attention;
  if (view === 'linked') return linked;
  // 0090. Absent - an un-migrated database - pages as though the view were
  // empty, which is what the table will show anyway; the tab that reaches it
  // is not drawn at all.
  if (view === 'waiting') return heldCount(counts?.waiting_count);
  return all;
}

/**
 * WellnessLiving writes "Care receiver"; the database stores `care_receiver`.
 *
 * Spelled out rather than title-cased from the stored value, because
 * `care_receiver` would become "Care Receiver" and WL's own screen - the one the
 * admin is reading in the next tab - says "Care receiver". An admin comparing
 * two screens should not have to wonder whether they are the same word.
 */
const LABELS: Readonly<Record<string, string>> = {
  parent: 'Parent',
  guardian: 'Guardian',
  spouse: 'Spouse',
  sibling: 'Sibling',
  child: 'Child',
  dependent: 'Dependent',
  friend: 'Friend',
  caregiver: 'Caregiver',
  care_receiver: 'Care receiver',
  other: 'Other',
};

export function relationshipLabel(value: RelationshipType): string {
  return LABELS[value] ?? value;
}

/**
 * The three types that describe someone who depends on the STUDENT.
 *
 * WellnessLiving names the same relationship from both ends - the student's
 * profile says "Parent(s) of Ryan", the parent's says "Children of Tara" - so a
 * type only means something once you say which side it is read from. These are
 * read from the student's side.
 *
 * This list exists in three places on purpose: here, in the sync's
 * `chooseRecipient`, and in migration 0075's trailing check. Duplication is
 * normally a defect; for the one rule whose failure emails a child's lesson
 * details to their own dependant, it is the design. Here it buys the page the
 * ability to warn in stronger words than "this will not send".
 */
const DEPENDS_ON_STUDENT: ReadonlyArray<RelationshipType> = ['child', 'dependent', 'care_receiver'];

export function dependsOnStudent(value: RelationshipType): boolean {
  return DEPENDS_ON_STUDENT.includes(value);
}

// ---------------------------------------------------------------------------
// A parent WellnessLiving does not have (task 046)
// ---------------------------------------------------------------------------

/**
 * The parent as the admin typed them, for somebody WL has no client profile for.
 *
 * WHY THIS EXISTS AT ALL. `app.student_parent.parent_email` has been the
 * fallback since 0075 and nothing had ever written it: the panel only offered
 * parents chosen from the person search, so a parent WL cannot show - a second
 * parent, a grandparent, a guardian who never transacted - could not be
 * recorded, and every lesson of that student was held as `no-parent` forever.
 * The studio met one on 9 Dec 2026.
 *
 * THE NAMES ARE STORED, UNLIKE EVERY OTHER NAME ON THIS PAGE, and that is not
 * an inconsistency. A WL parent's name is read live from `public.person`
 * (0088) because a copy would go stale the first time WL corrected a spelling.
 * This person is not in WL, so there is no row to go stale against and nothing
 * to read from - 0089 permits the two columns ONLY where `parent_uid` is null
 * and the database refuses them anywhere else.
 */
export interface TypedParent {
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
}

/**
 * How the parent being saved was identified. Exactly one of the two, ever.
 *
 * A DISCRIMINATED UNION RATHER THAN THREE OPTIONAL FIELDS, because
 * `student_parent_one_address_check` permits exactly one of `parent_uid` and
 * `parent_email` and a shape that can hold both can be built wrong. This one
 * cannot: there is no value of this type that names a WL client and an address.
 */
export type ParentChoice =
  | { readonly kind: 'wl'; readonly uid: string }
  | { readonly kind: 'typed'; readonly typed: TypedParent };

/**
 * What is wrong with a typed address, in a sentence, or null if nothing is.
 *
 * ================== DELIBERATELY LOOSE, AND HERE IS THE REASONING ==================
 * This rejects addresses that cannot be addresses - no @, two @, nothing either
 * side of it, a domain with no dot, whitespace in the middle. It does NOT try to
 * decide whether a well-formed address is real.
 *
 * A stricter regex buys nothing and costs the thing this feature exists for. The
 * failure that matters is a form nobody receives, and a typo inside a
 * well-formed address produces exactly that while passing any syntax check -
 * `tara@gmial.com` is valid. Meanwhile every strict email regex rejects
 * addresses that work: a single-label intranet domain, a plus tag, an apostrophe
 * in the local part. Refusing a parent's real address is a held lesson with no
 * way round it, which is worse than accepting one that bounces.
 *
 * So: catch the shape of a mistake, never the content of one. The studio owns
 * the address, which is the trade 0075 named when it made `parent_email` the
 * fallback - "the admin types the address and owns keeping it right".
 * ==================================================================================
 */
export function typedAddressProblem(email: string): string | null {
  const value = email.trim();

  if (value === '') return 'Type the parent’s email address.';
  if (/\s/.test(value)) return 'An email address cannot contain a space.';

  const at = value.split('@');
  if (at.length !== 2) {
    return at.length < 2
      ? 'An email address needs an @ in it.'
      : 'An email address cannot contain more than one @.';
  }

  const [local, domain] = at as [string, string];
  if (local === '') return 'There is nothing before the @.';
  if (domain === '') return 'There is nothing after the @.';
  if (!domain.includes('.')) return 'The part after the @ needs a dot in it, like example.com.';
  if (domain.startsWith('.') || domain.endsWith('.')) {
    return 'The part after the @ cannot start or end with a dot.';
  }

  return null;
}

/**
 * The typed parent ready to send, or the first thing wrong with it.
 *
 * THE NAME IS OPTIONAL AND THE ADDRESS IS NOT. The address is how the form
 * reaches the family; the name only decides whether the email opens "Hello
 * Tara," or "Hello," - which 0088 already made the sender cope with. Refusing
 * the mapping for want of a display name would hold a child's lessons over a
 * greeting.
 *
 * Trimmed here rather than at the route, so what the admin sees in the field is
 * what gets stored. Blank becomes null, which is what the database wants: ''
 * would be a name that exists and says nothing, and the three functions that
 * resolve a name would then have two kinds of absent to normalise instead of
 * one.
 */
export function readyTypedParent(
  draft: TypedParent,
): { readonly ok: true; readonly typed: TypedParent } | { readonly ok: false; readonly problem: string } {
  const problem = typedAddressProblem(draft.email);
  if (problem !== null) return { ok: false, problem };

  return {
    ok: true,
    typed: {
      email: draft.email.trim(),
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
    },
  };
}

/**
 * The receipt line after saving a typed parent: their name if they gave one,
 * otherwise the address.
 *
 * NOT "(no name) saved as Parent". The admin just typed this person in; echoing
 * a placeholder back reads as though the save lost something. The address is
 * what they typed and is the thing worth confirming.
 */
export function typedParentReceipt(typed: TypedParent): string {
  const name = `${typed.firstName} ${typed.lastName}`.trim();
  return name === '' ? typed.email : name;
}

export type WarningLevel = 'none' | 'held' | 'wrong-direction';

export interface SaveWarning {
  readonly level: WarningLevel;
  readonly text: string;
}

/**
 * What to tell the admin at the moment they save.
 *
 * THREE OUTCOMES, NOT TWO. "Will send" and "will not send" misses the case that
 * matters: a type that points the wrong way is not merely ineligible, it is
 * almost certainly a mistake, and saying so in the same grey tone as "Spouse
 * cannot sign" invites the admin to click past it.
 *
 * None of these refuses the save. The studio may genuinely want a sibling on
 * file. What is not allowed is saving one SILENTLY, because a mapping that will
 * never send looks exactly like a mapping that works until the month-end report
 * arrives.
 */
export function saveWarning(
  value: RelationshipType,
  options: readonly RelationshipOption[],
): SaveWarning {
  if (dependsOnStudent(value)) {
    return {
      level: 'wrong-direction',
      text:
        `"${relationshipLabel(value)}" describes someone who depends on this student, ` +
        'not someone responsible for them. No sign-off form will ever be sent to them. ' +
        'If you meant the person who looks after the student, choose Parent or Guardian.',
    };
  }

  const option = options.find((o) => o.value === value);

  // An unknown type. The database would refuse it on save, so saying so now is
  // the difference between a sentence and a stack trace.
  if (option === undefined) {
    return {
      level: 'held',
      text: `"${value}" is not a relationship type WellnessLiving records. Choose one from the list.`,
    };
  }

  if (!option.can_sign) {
    return {
      level: 'held',
      text:
        `A ${relationshipLabel(value).toLowerCase()} cannot sign a lesson sign-off. ` +
        'The mapping will be saved, but this student’s lessons will be held and no ' +
        'form will go out until a parent or guardian is recorded.',
    };
  }

  return { level: 'none', text: '' };
}

/**
 * The four states a row can be in.
 *
 * ============ DECIDED IN SQL, NOT HERE, AND THAT IS DELIBERATE ============
 * This used to be a `rowState(row)` function. Paging took it away: the page now
 * holds twenty-five rows and the summary line has to count the whole roster, so
 * the database had to decide what "needs attention" means in order to count it.
 * Having decided, it may as well say so per row - otherwise the badge on a row
 * and the number above the table would be two statements of one rule, in two
 * repositories, free to drift apart. `signoff_admin_roster()` (migration 0078)
 * holds the single CASE; this type is the vocabulary the portal renders.
 *
 *   unmapped     nobody recorded. Waiting on an admin.
 *   held         recorded, but that relationship may not sign.
 *   unreachable  recorded, may sign, and no address on their profile - looks
 *                finished and sends nothing.
 *   ready        a parent who may sign, with somewhere to send it.
 *
 * The first three are all `no-parent` to the sync: it holds the lesson, and what
 * the admin does next is the same in each case - open the mapping. They are
 * separate here because *why* it is held is what the admin needs to read.
 * =========================================================================
 */
export type RowState = 'unmapped' | 'held' | 'unreachable' | 'ready';

/**
 * The student's FI, in the words the report uses.
 *
 * Two FI groups is a real state the royalty service refuses to guess at - it
 * holds the lesson as `multiple-fi` - so the page says so rather than showing
 * the first one and looking fine.
 */
export function fiSummary(fiTitles: readonly string[]): string {
  if (fiTitles.length === 0) return 'No FI group';
  if (fiTitles.length === 1) return fiTitles[0] as string;
  return `${fiTitles.join(', ')} (two FI groups — lessons are held)`;
}

/**
 * The student's WellnessLiving profile.
 *
 * The host is a constant here and nowhere else: this is the one place the portal
 * deliberately points at WellnessLiving, because the whole workflow is "read the
 * Relationships section, then come back". It is a link for a human to click, not
 * a call, and nothing is sent to it.
 */
export function wlProfileUrl(uid: string): string {
  return `https://app.wellnessliving.com/rs/profile.html?uid=${encodeURIComponent(uid)}`;
}

// ---------------------------------------------------------------------------
// Paging
// ---------------------------------------------------------------------------

/**
 * The page number out of the URL.
 *
 * A query string is a string from a stranger. Anything that is not a whole
 * number above zero is page one, because the alternatives - a crash, or an
 * `OFFSET -50` - are both worse than showing somebody the start of the list.
 */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export interface PageWindow {
  readonly firstOnPage: number;
  readonly lastOnPage: number;
  readonly lastPage: number;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
}

/**
 * What the pager says, and which steps it offers.
 *
 * `rowsOnPage` is counted rather than assumed: the last page is short, and
 * arithmetic alone would claim "Showing 201-225 of 216".
 *
 * An empty roster reports 0-0 of 0 rather than 1-0, which is what a bare
 * `(page - 1) * size + 1` produces and which reads like a bug to anybody
 * looking at it.
 */
export function pageWindow(
  page: number,
  pageSize: number,
  total: number,
  rowsOnPage: number,
): PageWindow {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  return {
    firstOnPage: total === 0 || rowsOnPage === 0 ? 0 : (page - 1) * pageSize + 1,
    lastOnPage: (page - 1) * pageSize + rowsOnPage,
    lastPage,
    hasPrevious: page > 1,
    hasNext: page < lastPage,
  };
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/**
 * Which slice of the roster the admin is looking at.
 *
 * `attention` is the working view during a backfill; `linked` is where you
 * check what you just did, which the sort otherwise hides at the far end of the
 * list; `all` is both, and stays the default so a bare /admin behaves as it
 * always has.
 */
export type RosterView = 'all' | 'attention' | 'linked' | 'waiting';

const VIEWS: ReadonlyArray<RosterView> = ['all', 'attention', 'linked', 'waiting'];

/**
 * The view out of the URL.
 *
 * An unrecognised value falls back to `all`, matching what the database does
 * with an unknown filter. The two must agree: if this sent `attention` where
 * SQL understood `all`, the tab would highlight one thing and the table show
 * another, and nothing would look broken enough to investigate.
 */
export function parseView(raw: string | string[] | undefined): RosterView {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  return VIEWS.includes(value as RosterView) ? (value as RosterView) : 'all';
}

/**
 * A link to one page of one view.
 *
 * Both live in the query string, so every link has to carry both - a pager that
 * dropped the view would quietly move the admin from "Needs attention" back to
 * "All" on the second page, which reads as rows appearing out of nowhere.
 *
 * `all` and page 1 are left out rather than spelled out, so the common link is
 * just `/admin` and the URL says only what differs from the default.
 */
export function rosterHref(view: RosterView, page: number, search = ''): string {
  const params = new URLSearchParams();
  if (view !== 'all') params.set('view', view);
  if (page > 1) params.set('page', String(page));
  // The search is carried like the view: a pager that dropped it would silently
  // widen the list back to every student on page two.
  const q = search.trim();
  if (q !== '') params.set('q', q);
  const query = params.toString();
  return query === '' ? '/admin' : `/admin?${query}`;
}

/** The search text out of the URL, trimmed. Any shape of absent means empty. */
export function parseSearch(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (value ?? '').trim();
}
