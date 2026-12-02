import Card from '../components/molecules/Card';
import { readOnlyClient } from '../lib/require-role';
import type { RelationshipOption, RosterRow } from '../lib/signoff-mapping';
import { needsAttention } from '../lib/signoff-mapping';
import MappingTable from './MappingTable';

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
 * BOTH READS GO THROUGH `public`, WHICH THE PORTAL OTHERWISE CANNOT TOUCH. The
 * roster joins `member_group`, `member_group_member` and `person` - the
 * WellnessLiving mirror, unaddressable since migration 0047 and carrying RLS
 * with no policies. `signoff_admin_roster()` (migration 0076) is a SECURITY
 * DEFINER function that checks `app.current_is_admin()` itself, so a non-admin
 * reaching this page is handed an empty list BY THE DATABASE rather than by the
 * guard in the layout. The guard is there so they get their own page instead;
 * the empty list is what makes the guard's absence survivable.
 */
export const dynamic = 'force-dynamic';

export default async function AdminParentMappingPage() {
  const supabase = await readOnlyClient();

  // `.schema('public')`: the client defaults to `app` (0047), and both of these
  // live in public beside the mirror they read.
  const [rosterResult, typesResult] = await Promise.all([
    supabase.schema('public').rpc('signoff_admin_roster'),
    supabase.schema('public').rpc('signoff_relationship_types'),
  ]);

  // A failed read is shown as a failed read. An empty table would say "every
  // student is mapped", which is the most misleading thing this page could
  // claim - it is exactly the state that means nobody needs to do anything.
  if (rosterResult.error || typesResult.error) {
    return (
      <Card title="Parent mapping" icon="users" action={null}>
        <p
          className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
          role="alert"
        >
          The student list could not be read. This is not the same as there being
          nothing to do, so nothing is shown. Details:{' '}
          {rosterResult.error?.message ?? typesResult.error?.message}
        </p>
      </Card>
    );
  }

  const roster = (rosterResult.data ?? []) as RosterRow[];
  const options = (typesResult.data ?? []) as RelationshipOption[];
  const outstanding = needsAttention(roster).length;

  return (
    <Card title="Parent mapping" icon="users" action={null}>
      <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-soft">
        Each lesson sign-off form is emailed to the student&rsquo;s parent. WellnessLiving
        has no way to tell us who that is, so it is recorded here: open a student&rsquo;s
        WellnessLiving profile, read the{' '}
        <strong className="font-semibold text-ink">Relationships</strong> section, and
        record the same person here.
      </p>

      <div className="mb-4 mt-4 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-canvas px-3 py-1.5 text-[12px] font-semibold text-ink-soft">
          {roster.length} SDC {roster.length === 1 ? 'student' : 'students'}
        </span>
        <span
          className={
            outstanding > 0
              ? 'rounded-full bg-amber-50 px-3 py-1.5 text-[12px] font-bold text-amber-700'
              : 'rounded-full bg-green-50 px-3 py-1.5 text-[12px] font-bold text-green-700'
          }
        >
          {outstanding} still {outstanding === 1 ? 'needs' : 'need'} attention
        </span>
      </div>

      {outstanding > 0 ? (
        <p className="mb-4 rounded-[12px] border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
          No sign-off form goes out for a student until a parent or guardian is
          recorded for them. Those students are listed first.
        </p>
      ) : null}

      <MappingTable roster={roster} options={options} />
    </Card>
  );
}
