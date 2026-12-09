import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { sessionSupabase } from '../../../../lib/supabase-session';
import { typedAddressProblem } from '../../../../lib/signoff-mapping';

/**
 * PUT / DELETE /api/v1/admin/parent-mapping — record or remove a student's parent.
 *
 * ============ THE WRITE GOES STRAIGHT TO THE TABLE, NOT THROUGH A FUNCTION ============
 * `app.student_parent` is in the portal's own schema and carries four admin-only
 * policies (migration 0075). Writing through the viewer's session means those
 * policies are what permit or refuse the write - the database decides, next to
 * the data. Routing it through a SECURITY DEFINER function, as the READS have to
 * be because they touch the WellnessLiving mirror, would move that decision into
 * a function body and leave the policies decorative.
 *
 * So a teacher calling this gets a row-level-security failure from Postgres, not
 * a 403 from an `if` in this file. There is deliberately no role check here.
 * =====================================================================================
 *
 * ============ TWO WAYS TO NAME THE PARENT, AND EXACTLY ONE PER SAVE ============
 * `parent_uid` is the normal one: the address is then read from that person's
 * row, live, every time the sync sends, so it cannot go stale.
 *
 * An email address is the other, and it was deliberately not offered here until
 * 9 Dec 2026 - "until the studio meets one, the honest thing is to not build a
 * second way in". The studio met one. WellnessLiving's Relationships section
 * cannot show a person who is not a client, so for a second parent, a
 * grandparent or a guardian who never transacted there is nothing to point at,
 * and every lesson of that student was held as `no-parent` with no way out.
 *
 * Exactly one of the two, enforced by `student_parent_one_address_check` in the
 * database and refused here first so the admin reads a sentence instead of a
 * constraint name. The typed name (0089) rides with the address and is permitted
 * by the database ONLY on a row with no `parent_uid`, which is why it is dropped
 * rather than forwarded when a WL client was chosen.
 * ===============================================================================
 *
 * `mapped_by` is read from the caller's own identity rather than taken from the
 * body. A mapping decides where a child's lesson details are emailed, so it is
 * never anonymous and never self-reported.
 *
 * ============ BOTH VERBS RETURN THE STUDENT'S ROSTER ROW AFTERWARDS ============
 * So the portal can show the result in place without deciding what the result
 * IS. A row's `state` is defined once, in SQL (0078, 0082), and the portal
 * renders it; working out client-side that a saved mapping means "ready" would
 * be that definition written a second time, in TypeScript, free to disagree
 * about the case it exists for - a parent whose profile carries no email is
 * `unreachable`, not `ready`, and looks identical from here.
 *
 * Read back through `signoff_admin_roster` with the uid as the search, because
 * that function already matches an exact uid (0081) and already carries the
 * admin gate and the one definition of state. A dedicated "one row by uid"
 * function would have been a second copy of both.
 * ==============================================================================
 */
export const dynamic = 'force-dynamic';

interface Body {
  uid?: unknown;
  parent_uid?: unknown;
  /** The typed fallback, for a parent WL has no profile for (task 046). */
  parent_email?: unknown;
  parent_first_name?: unknown;
  parent_last_name?: unknown;
  relationship_type?: unknown;
  note?: unknown;
  /** The relationship to make the recipient (PATCH). */
  id?: unknown;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * What a write failure actually was.
 *
 * ===================== WHY THIS IS NOT A ONE-LINER =====================
 * The first version read `error.code === '42501'` and reported "Only an
 * administrator can record a parent." On 2 Dec 2026 an administrator saw that
 * message, and it was false in every part: they were an administrator, and the
 * database had refused because `app.student_parent` had never been GRANTed to
 * `authenticated` at all (fixed by migration 0079).
 *
 * 42501 is raised BOTH for "permission denied for table" - a missing grant,
 * which is our bug - and for "new row violates row-level security policy" - a
 * caller who genuinely may not do this. Telling a developer's mistake and a
 * visitor's lack of permission apart needs the message, not the code.
 *
 * So: only the row-level-security wording is reported as "you may not". Anything
 * else is reported in the database's own words, because a message that confidently
 * names the wrong cause costs more time than one that admits it does not know.
 * =======================================================================
 */
function describeWriteFailure(error: { code?: string; message: string }): {
  status: number;
  code: string;
  message: string;
} {
  if (/row-level security/i.test(error.message)) {
    return {
      status: 403,
      code: 'not_permitted',
      message: 'Only an administrator can change a parent mapping.',
    };
  }

  if (/permission denied/i.test(error.message)) {
    return {
      status: 500,
      code: 'not_granted',
      message:
        'The database refused this write outright, which is a configuration fault ' +
        'rather than a permission one. Check that app.student_parent is granted to ' +
        'the authenticated role (migration 0079). The database said: ' +
        error.message,
    };
  }

  // RECORDING THE SAME PERSON TWICE is the mistake 0083 made possible by
  // allowing several relationships at all, and it is an ordinary slip rather
  // than a fault: the admin is working down a list of 216 students with WL open
  // beside them. Saying so plainly beats the database's own wording, which
  // names an index.
  if (error.code === '23505' || /duplicate key value/i.test(error.message)) {
    return {
      status: 409,
      code: 'already_recorded',
      message:
        'That person is already recorded as a relationship for this student. ' +
        '(For a typed address, the same address - ignoring capitals and spaces - ' +
        'is already recorded for them.)',
    };
  }

  // A check constraint - an unknown relationship type, a student named as their
  // own parent, a type that cannot sign being made the recipient - reads
  // perfectly well as itself.
  return { status: 400, code: 'write_failed', message: error.message };
}

/**
 * The student's roster row as it stands now, straight from the function the
 * page itself reads.
 *
 * A null return is not an error: the write succeeded either way, and the portal
 * falls back to refreshing the page. Failing the request because the read-back
 * failed would report a successful save as a failure, which is the one lie that
 * costs an admin the most - they would record the parent a second time.
 */
async function rosterRowFor(
  db: ReturnType<typeof sessionSupabase>['supabase'],
  uid: string,
): Promise<unknown | null> {
  const { data, error } = await db.schema('public').rpc('signoff_admin_roster', {
    p_limit: 1,
    p_offset: 0,
    p_filter: 'all',
    p_search: uid,
  });

  if (error) return null;
  return (data as unknown[] | null)?.[0] ?? null;
}

/**
 * Every relationship the student now has, for the panel's list (0083).
 *
 * Returned ALONGSIDE the roster row rather than instead of it, because the two
 * answer different questions: the row is what the table behind the panel shows
 * (the recipient, and how many others), the list is what the open panel shows.
 * Deriving either from the other in the browser would put a second copy of
 * "which one receives" in TypeScript, where `signoff_student_relations` already
 * orders them by when they were recorded (0084).
 *
 * Like the row, a failed read is not a failed write: the save happened, and the
 * portal falls back to refreshing.
 */
async function relationsFor(
  db: ReturnType<typeof sessionSupabase>['supabase'],
  uid: string,
): Promise<unknown[] | null> {
  const { data, error } = await db
    .schema('public')
    .rpc('signoff_student_relations', { p_uid: uid });

  if (error) return null;
  return (data as unknown[] | null) ?? null;
}

/**
 * GET - every relationship recorded for one student.
 *
 * FETCHED WHEN THE PANEL OPENS, not carried on every roster row. The table
 * shows 25 students and the admin opens one; shipping every relationship for
 * all 25 would be 25 lists nobody reads to save one request that happens on a
 * click. The roster row carries the recipient and a count, which is all it
 * draws.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  let session: ReturnType<typeof sessionSupabase>;
  try {
    session = sessionSupabase(request);
  } catch (error) {
    return NextResponse.json(
      { error: { code: 'not_configured', message: (error as Error).message } },
      { status: 500 },
    );
  }

  const { supabase: db, commit } = session;

  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || auth?.user == null) {
    return commit(
      NextResponse.json(
        { error: { code: 'not_signed_in', message: 'Sign in to do this.' } },
        { status: 401 },
      ),
    );
  }

  const uid = (request.nextUrl.searchParams.get('uid') ?? '').trim();
  if (uid === '') {
    return commit(
      NextResponse.json(
        { error: { code: 'bad_request', message: 'uid is required.' } },
        { status: 400 },
      ),
    );
  }

  const { data, error } = await db
    .schema('public')
    .rpc('signoff_student_relations', { p_uid: uid });

  // A FAILED READ IS SHOWN AS A FAILED READ, as the page itself does. An empty
  // list would say "nobody is recorded for this student", which is the one
  // claim that would send an admin to record a parent who is already there.
  if (error) {
    return commit(
      NextResponse.json(
        { error: { code: 'read_failed', message: error.message } },
        { status: 500 },
      ),
    );
  }

  return commit(NextResponse.json({ ok: true, relations: data ?? [] }));
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  let session: ReturnType<typeof sessionSupabase>;
  try {
    session = sessionSupabase(request);
  } catch (error) {
    return NextResponse.json(
      { error: { code: 'not_configured', message: (error as Error).message } },
      { status: 500 },
    );
  }

  const { supabase: db, commit } = session;

  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || auth?.user == null) {
    return commit(
      NextResponse.json(
        { error: { code: 'not_signed_in', message: 'Sign in to do this.' } },
        { status: 401 },
      ),
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return commit(
      NextResponse.json(
        { error: { code: 'bad_request', message: 'Expected a JSON body.' } },
        { status: 400 },
      ),
    );
  }

  const uid = text(body.uid);
  const parentUid = text(body.parent_uid);
  const parentEmail = text(body.parent_email);
  const relationshipType = text(body.relationship_type);

  if (uid === '' || relationshipType === '') {
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'bad_request',
            message: 'uid and relationship_type are both required.',
          },
        },
        { status: 400 },
      ),
    );
  }

  // EXACTLY ONE WAY TO REACH THE PARENT. The check constraint says the same
  // thing and is the real guarantee; this says it in a sentence, and says it
  // before the write so neither mistake arrives as a Postgres error string.
  //
  // Neither is the mistake a caller makes by forgetting a field. BOTH is the
  // one that matters: it means a screen let somebody pick a WL client and type
  // an address, and there is no rule for choosing between two addresses.
  if (parentUid === '' && parentEmail === '') {
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'bad_request',
            message:
              'Name the parent either by their WellnessLiving profile (parent_uid) ' +
              'or by a typed email address (parent_email).',
          },
        },
        { status: 400 },
      ),
    );
  }

  if (parentUid !== '' && parentEmail !== '') {
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'bad_request',
            message:
              'A parent is named by their WellnessLiving profile or by a typed ' +
              'email address, not both — there would be two addresses and no rule ' +
              'for choosing between them.',
          },
        },
        { status: 400 },
      ),
    );
  }

  // The shape of the address is checked by the SAME function the page uses, so
  // a hand-rolled request cannot store an address the panel would have refused.
  // What it does not do is decide whether a well-formed address is real - see
  // typedAddressProblem for why that trade is deliberate.
  if (parentEmail !== '') {
    const problem = typedAddressProblem(parentEmail);
    if (problem !== null) {
      return commit(
        NextResponse.json(
          { error: { code: 'bad_request', message: problem } },
          { status: 400 },
        ),
      );
    }
  }

  // Checked here as well as by `student_parent_not_self_check`, because the
  // constraint's message is a Postgres error string and this one is a sentence.
  if (uid === parentUid) {
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'bad_request',
            message: 'A student cannot be their own parent.',
          },
        },
        { status: 400 },
      ),
    );
  }

  // The caller's own identity row. `identity_self_select` (migration 0053)
  // resolves it from the JWT, so there is no filter to get wrong and no way to
  // claim somebody else's id.
  const { data: rows, error: identityError } = await db
    .from('identity')
    .select('id')
    .limit(1);

  if (identityError) {
    return commit(
      NextResponse.json(
        { error: { code: 'query_failed', message: identityError.message } },
        { status: 500 },
      ),
    );
  }

  const mappedBy = (rows as { id: string }[] | null)?.[0]?.id ?? null;

  // The relationship type is NOT validated here. `app.student_parent`'s check
  // constraint is the list, and a copy in this file would be a second list to
  // keep in step with migration 0075. An unknown value comes back as a
  // constraint violation, which is reported below.
  // INSERT, NOT UPSERT, AND THAT IS THE WHOLE OF TASK 043 IN ONE WORD.
  // `upsert(..., { onConflict: 'uid' })` was correct while a student could hold
  // one row: recording the father REPLACED the mother, silently, because the
  // conflict target was the student. Since 0083 a student holds one row per
  // relationship, so adding one is an insert and the same person twice is a
  // unique violation the database reports (see describeWriteFailure).
  //
  // is_recipient is deliberately not set here. The trigger in 0083 gives the
  // flag to an eligible relationship when the student has none, and never moves
  // one that is held - choosing between two parents is the admin's call, made
  // through PATCH below.
  //
  // THE TYPED NAME IS SENT ONLY WITH A TYPED ADDRESS. 0089 permits
  // parent_first_name / parent_last_name only where parent_uid is null, because
  // a name beside a WL profile would be the stale second copy 0088 refused -
  // and the live resolution would hide it, since the person's own name is read
  // first. Dropped here rather than forwarded so a page that sends both gets a
  // saved mapping, not a check violation.
  const typed = parentEmail !== '';
  const { error } = await db.from('student_parent').insert({
    uid,
    // Stored as typed, trimmed, NOT lower-cased. 0083's unique index folds case
    // and spaces for the duplicate check; the local part of an address is
    // case-sensitive by the spec, so what the studio typed is what is kept.
    parent_uid: typed ? null : parentUid,
    parent_email: typed ? parentEmail : null,
    parent_first_name: typed && text(body.parent_first_name) !== '' ? text(body.parent_first_name) : null,
    parent_last_name: typed && text(body.parent_last_name) !== '' ? text(body.parent_last_name) : null,
    relationship_type: relationshipType,
    mapped_by: mappedBy,
    mapped_at: new Date().toISOString(),
    note: text(body.note) === '' ? null : text(body.note),
  });

  if (error) {
    // RLS refuses a non-admin here, and a check constraint refuses an unknown
    // relationship type. Both are the database doing its job, and both are
    // reported as what they are rather than flattened to "something went wrong".
    const failure = describeWriteFailure(error);
    return commit(
      NextResponse.json(
        { error: { code: failure.code, message: failure.message } },
        { status: failure.status },
      ),
    );
  }

  return commit(
    NextResponse.json({
      ok: true,
      row: await rosterRowFor(db, uid),
      relations: await relationsFor(db, uid),
    }),
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  let session: ReturnType<typeof sessionSupabase>;
  try {
    session = sessionSupabase(request);
  } catch (error) {
    return NextResponse.json(
      { error: { code: 'not_configured', message: (error as Error).message } },
      { status: 500 },
    );
  }

  const { supabase: db, commit } = session;

  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || auth?.user == null) {
    return commit(
      NextResponse.json(
        { error: { code: 'not_signed_in', message: 'Sign in to do this.' } },
        { status: 401 },
      ),
    );
  }

  // BY RELATIONSHIP, NOT BY STUDENT (0083). This took `uid` while a student
  // held one row, and the same call now would delete EVERY relationship they
  // have - the admin asked to remove one person from a list and would lose the
  // lot. Removal has to name which one, which is why the panel puts Remove on
  // each row rather than at the foot of the panel.
  const id = (request.nextUrl.searchParams.get('id') ?? '').trim();
  if (id === '') {
    return commit(
      NextResponse.json(
        { error: { code: 'bad_request', message: 'id is required.' } },
        { status: 400 },
      ),
    );
  }

  // The student is read BEFORE the delete, because afterwards there is nothing
  // left to read it from and the response still has to say which row changed.
  // RLS applies, so a caller who may not see the relationship gets the same
  // answer as one naming a relationship that does not exist.
  const { data: owner } = await db
    .from('student_parent')
    .select('uid')
    .eq('id', id)
    .maybeSingle();

  const uid = (owner as { uid?: string } | null)?.uid ?? '';
  if (uid === '') {
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'not_found',
            message: 'No such relationship, or not yours to change.',
          },
        },
        { status: 404 },
      ),
    );
  }

  // NOTHING IS PROMOTED IN ITS PLACE. Removing the recipient leaves the student
  // held, which the roster row then says. Picking whoever remains would be this
  // code choosing where a child's lesson details are emailed - the one decision
  // 0083 refuses to make, in SQL and here.
  const { error } = await db.from('student_parent').delete().eq('id', id);

  if (error) {
    const failure = describeWriteFailure(error);
    return commit(
      NextResponse.json(
        { error: { code: failure.code, message: failure.message } },
        { status: failure.status },
      ),
    );
  }

  // After a removal the student is still on the roster - unmapped if that was
  // their last relationship, held if others remain but none receives. Both are
  // states the roster function names, so the row comes back the same way.
  return commit(
    NextResponse.json({
      ok: true,
      row: await rosterRowFor(db, uid),
      relations: await relationsFor(db, uid),
    }),
  );
}

/**
 * PATCH - move the sign-off recipient to a different relationship.
 *
 * THROUGH THE FUNCTION, NOT TWO UPDATES FROM HERE. Clearing the old flag and
 * setting the new one are one decision, and from the browser they would be two
 * requests: a crash between them leaves a student with no recipient, and a
 * student with no recipient receives nothing. `signoff_set_recipient` does both
 * in one transaction, in the order the partial unique index requires.
 *
 * A type that cannot sign is refused by the table's check constraint rather
 * than by a test here, so the rule holds for a hand-written UPDATE too.
 */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  let session: ReturnType<typeof sessionSupabase>;
  try {
    session = sessionSupabase(request);
  } catch (error) {
    return NextResponse.json(
      { error: { code: 'not_configured', message: (error as Error).message } },
      { status: 500 },
    );
  }

  const { supabase: db, commit } = session;

  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || auth?.user == null) {
    return commit(
      NextResponse.json(
        { error: { code: 'not_signed_in', message: 'Sign in to do this.' } },
        { status: 401 },
      ),
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return commit(
      NextResponse.json(
        { error: { code: 'bad_request', message: 'Send JSON.' } },
        { status: 400 },
      ),
    );
  }

  const id = text(body.id);
  const uid = text(body.uid);
  if (id === '' || uid === '') {
    return commit(
      NextResponse.json(
        { error: { code: 'bad_request', message: 'id and uid are both required.' } },
        { status: 400 },
      ),
    );
  }

  const { error } = await db.schema('public').rpc('signoff_set_recipient', { p_id: id });

  if (error) {
    const failure = describeWriteFailure(error);
    return commit(
      NextResponse.json(
        { error: { code: failure.code, message: failure.message } },
        { status: failure.status },
      ),
    );
  }

  return commit(
    NextResponse.json({
      ok: true,
      row: await rosterRowFor(db, uid),
      relations: await relationsFor(db, uid),
    }),
  );
}
