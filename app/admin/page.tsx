import Card from '../components/molecules/Card';
import { readOnlyClient } from '../lib/require-role';
import type { RelationshipOption, RosterCounts, RosterRow } from '../lib/signoff-mapping';
import {
  hasWaiting,
  heldCount,
  pageWindow,
  parsePage,
  parseSearch,
  parseView,
  rosterHref,
  totalForView,
} from '../lib/signoff-mapping';
import RosterSearch from './RosterSearch';
import ViewTabs from './ViewTabs';
import MappingTable from './MappingTable';
import Pager from './Pager';

/**
 * PAGE — /admin
 *
 * The shell (AdminShell) owns the rail, the greeting, the profile block and the
 * sign-out, exactly as it does for the student and teacher portals. This renders
 * what sits in the main column.
 *
 * WHY THE ROSTER IS READ HERE AND NOT FETCHED BY THE BROWSER. It is the page.
 * Rendering a shell and then asking for its contents would show an admin an
 * empty table first and the work second, and this screen exists to answer one
 * question on sight: what still needs doing. It is also why this stays a Server
 * Component while the other portals' pages are client ones.
 *
 * PAGING IS IN THE URL, not in component state, and that follows from the above.
 * A server-rendered page cannot hold a cursor between renders; putting the page
 * number in the query string means it survives a refresh, it can be linked to,
 * and the browser's back button walks back through the roster the way anybody
 * would expect.
 *
 * THE COUNTS COME FROM THE DATABASE. They describe the whole roster, not this
 * page - window functions, computed before the LIMIT (migration 0078). Counting
 * the rows in hand would make the summary shrink as the admin paged forward and
 * read as progress.
 *
 * BOTH READS GO THROUGH `public`, WHICH THE PORTAL OTHERWISE CANNOT TOUCH. The
 * roster joins `member_group`, `member_group_member` and `person` - the
 * WellnessLiving mirror, unaddressable since migration 0047 and carrying RLS
 * with no policies. `signoff_admin_roster()` is a SECURITY DEFINER function that
 * checks `app.current_is_admin()` itself, so a non-admin reaching this page is
 * handed an empty list BY THE DATABASE rather than by the guard in the layout.
 */
export const dynamic = 'force-dynamic';

/** Enough to work through without scrolling forever; small enough to load fast. */
const PAGE_SIZE = 25;

export default async function AdminParentMappingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const page = parsePage(params['page']);
  const view = parseView(params['view']);
  const search = parseSearch(params['q']);
  const supabase = await readOnlyClient();

  // `.schema('public')`: the client defaults to `app` (0047), and both of these
  // live in public beside the mirror they read.
  const [rosterResult, countsResult, typesResult] = await Promise.all([
    supabase
      .schema('public')
      .rpc('signoff_admin_roster', {
        p_limit: PAGE_SIZE,
        p_offset: (page - 1) * PAGE_SIZE,
        p_filter: view,
        p_search: search,
      }),
    // SEPARATE FROM THE ROWS, deliberately (0082). These counts used to ride on
    // each roster row, so a view matching no students returned no rows and the
    // page read every total as zero - it told an admin who had just removed
    // their only link that the studio had 0 students and 0 needing attention,
    // when it had 216 of each. A number describing the whole roster cannot
    // travel on a row from one page of one view of it.
    supabase.schema('public').rpc('signoff_admin_roster_counts', { p_search: search }),
    supabase.schema('public').rpc('signoff_relationship_types'),
  ]);

  // A failed read is shown as a failed read. An empty table would say "every
  // student is mapped", which is the most misleading thing this page could
  // claim - it is exactly the state that means nobody needs to do anything.
  if (rosterResult.error || countsResult.error || typesResult.error) {
    return (
      <Card title="Parent mapping" icon="users" action={null}>
        <p
          className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
          role="alert"
        >
          The student list could not be read. This is not the same as there being
          nothing to do, so nothing is shown. Details:{' '}
          {rosterResult.error?.message ??
            countsResult.error?.message ??
            typesResult.error?.message}
        </p>
      </Card>
    );
  }

  const roster = (rosterResult.data ?? []) as RosterRow[];
  const options = (typesResult.data ?? []) as RelationshipOption[];

  // signoff_admin_roster_counts ALWAYS returns exactly one row - an aggregate
  // with no GROUP BY does, even over nothing - so an empty tab now reports a
  // true zero rather than an absence that renders as one.
  const counts = (countsResult.data ?? [])[0] as RosterCounts | undefined;
  const outstanding = Number(counts?.attention_count ?? 0);
  const linked = Number(counts?.linked_count ?? 0);
  const all = Number(counts?.all_count ?? 0);
  // 0090. `waiting` is null, not zero, when the database has not been migrated:
  // a studio with nothing waiting and a portal running ahead of its migration
  // are different states, and only one of them is worth drawing a tile about.
  const waiting = hasWaiting(counts) ? heldCount(counts?.waiting_count) : null;
  const waitingLessons = heldCount(counts?.waiting_lesson_count);
  const total = totalForView(view, counts);
  const window = pageWindow(page, PAGE_SIZE, total, roster.length);

  return (
    <Card title="Parent mapping" icon="users" action={null}>
      <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-soft">
        Each lesson sign-off form is emailed to the student&rsquo;s parent. WellnessLiving
        has no way to tell us who that is, so it is recorded here: open a student&rsquo;s
        WellnessLiving profile, read the{' '}
        <strong className="font-semibold text-ink">Relationships</strong> section, and
        record the same person here.
      </p>

      {/*
        THE TWO NUMBERS THAT ARE THE STATUS OF THE JOB, read as numbers (9 Dec
        2026). They were two pills of equal weight in a row of pills, so the
        figure an admin opens this page for - how much is left - was the same
        size as the word beside it. The number now leads and its label follows,
        and the outstanding count takes the colour.

        "SDC students" only when the list IS the roster. Under a search these
        counts describe what the search left (0081), and calling 3 matches
        "3 SDC students" would misreport the size of the studio.
      */}
      <div className="mb-5 mt-4 flex flex-wrap items-stretch gap-2.5">
        <div className="rounded-[12px] border border-line bg-canvas px-3.5 py-2">
          <div className="text-[18px] font-bold leading-tight tabular-nums text-ink">{all}</div>
          <div className="text-[11.5px] text-ink-soft">
            {search === ''
              ? `SDC ${all === 1 ? 'student' : 'students'}`
              : `matching ${all === 1 ? 'student' : 'students'}`}
          </div>
        </div>
        <div
          className={
            outstanding > 0
              ? 'rounded-[12px] border border-amber-200 bg-amber-50 px-3.5 py-2'
              : 'rounded-[12px] border border-green-200 bg-green-50 px-3.5 py-2'
          }
        >
          <div
            className={
              outstanding > 0
                ? 'text-[18px] font-bold leading-tight tabular-nums text-amber-700'
                : 'text-[18px] font-bold leading-tight tabular-nums text-green-700'
            }
          >
            {outstanding}
          </div>
          <div
            className={
              outstanding > 0 ? 'text-[11.5px] text-amber-800' : 'text-[11.5px] text-green-800'
            }
          >
            still {outstanding === 1 ? 'needs' : 'need'} attention
          </div>
        </div>

        {/*
          THE ONLY NUMBER ON THIS PAGE THAT IS URGENT (0090). "Needs attention"
          counts every student without a parent recorded - 131 on 10 Dec 2026 -
          but only 7 of them were holding an attended lesson that cannot be
          emailed until somebody acts. The rest are children nobody has taught
          yet. Given equal weight, the seven are invisible.

          Drawn only when there ARE some: an amber tile reading 0 is a standing
          warning about nothing. And not at all from a database without 0090,
          which is why `waiting` is null rather than zero there.
        */}
        {waiting === null || waiting === 0 ? null : (
          <div className="rounded-[12px] border border-amber-300 bg-amber-50 px-3.5 py-2">
            <div className="text-[18px] font-bold leading-tight tabular-nums text-amber-700">
              {waiting}
            </div>
            {/* "of those" for the reason the tab carries a denominator: this
                number is PART of the one beside it, not a third group, and three
                tiles in a row read as a total waiting to be added. */}
            <div className="text-[11.5px] text-amber-800">
              of those, holding up{' '}
              {waitingLessons === 1 ? 'a lesson' : `${String(waitingLessons)} lessons`}
            </div>
          </div>
        )}
      </div>

      {/*
        ONE LINE: tabs left, search right. They are the two ways of narrowing the
        same list, so they belong on the same line rather than stacked - and the
        search sits at the far end because the tabs are what the eye reads first
        to see where the work is.

        `justify-between` with `flex-wrap`: on a narrow window the search drops
        to its own line under the tabs instead of squeezing them.
      */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <ViewTabs
          view={view}
          attentionCount={outstanding}
          linkedCount={linked}
          waitingCount={waiting}
          search={search}
        />
        <RosterSearch view={view} search={search} />
      </div>

      {outstanding > 0 ? (
        <p className="mb-4 rounded-[12px] border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
          No sign-off form goes out for a student until a parent or guardian is
          recorded for them. Those students are listed first, so the work is at the
          front of the list rather than scattered through it.
        </p>
      ) : null}

      {roster.length === 0 ? (
        <p className="rounded-[12px] border border-line bg-canvas px-4 py-6 text-center text-[13px] text-ink-soft">
          {total > 0
            ? 'There is nothing on this page. Go back to the first one.'
            : search !== ''
              ? `No student matches "${search}".`
              : view === 'linked'
                ? 'No parent has been linked yet. Link one and it will appear here.'
                : view === 'attention'
                  ? 'Every student has a parent linked. Nothing needs attention.'
                  : 'No students are in the SDC Clients group.'}
        </p>
      ) : (
        <MappingTable roster={roster} options={options} view={view} />
      )}

      <Pager
        page={page}
        hrefFor={(p) => rosterHref(view, p, search)}
        total={total}
        window={window}
        hideWhenSingle={total <= PAGE_SIZE}
      />
    </Card>
  );
}
