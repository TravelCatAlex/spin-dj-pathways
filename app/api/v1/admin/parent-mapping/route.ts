import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { sessionSupabase } from '../../../../lib/supabase-session';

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
 * WHAT IS NOT ACCEPTED FROM THE CALLER. An email address. The parent is
 * identified by `parent_uid` and the address is read from that person's row,
 * live, every time the sync sends. `parent_email` exists in the schema for a
 * parent with no WellnessLiving profile at all, and that case is not offered
 * here yet: until the studio meets one, the honest thing is to not build a
 * second way in.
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
  relationship_type?: unknown;
  note?: unknown;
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

  // A check constraint - an unknown relationship type, a student named as their
  // own parent - reads perfectly well as itself.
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
  const relationshipType = text(body.relationship_type);

  if (uid === '' || parentUid === '' || relationshipType === '') {
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'bad_request',
            message: 'uid, parent_uid and relationship_type are all required.',
          },
        },
        { status: 400 },
      ),
    );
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
  const { error } = await db.from('student_parent').upsert(
    {
      uid,
      parent_uid: parentUid,
      parent_email: null,
      relationship_type: relationshipType,
      mapped_by: mappedBy,
      mapped_at: new Date().toISOString(),
      note: text(body.note) === '' ? null : text(body.note),
    },
    { onConflict: 'uid' },
  );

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

  return commit(NextResponse.json({ ok: true, row: await rosterRowFor(db, uid) }));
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

  const uid = (request.nextUrl.searchParams.get('uid') ?? '').trim();
  if (uid === '') {
    return commit(
      NextResponse.json(
        { error: { code: 'bad_request', message: 'uid is required.' } },
        { status: 400 },
      ),
    );
  }

  const { error } = await db.from('student_parent').delete().eq('uid', uid);

  if (error) {
    const failure = describeWriteFailure(error);
    return commit(
      NextResponse.json(
        { error: { code: failure.code, message: failure.message } },
        { status: failure.status },
      ),
    );
  }

  // After a removal the student is still on the roster - unmapped now, which is
  // a state the roster function names, so the row comes back the same way.
  return commit(NextResponse.json({ ok: true, row: await rosterRowFor(db, uid) }));
}
