import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { sessionSupabase } from '../../../../lib/supabase-session';

/**
 * GET /api/v1/admin/parent-search?q=… — find the WellnessLiving client who is
 * this student's parent, by name, email address or uid.
 *
 * WHY A SEARCH ENDPOINT AND NOT A TABLE READ. `public.person` is in the
 * WellnessLiving mirror, which the portal cannot address at all (migration 0047)
 * and which carries RLS with no policies. The read is
 * `public.signoff_admin_person_search()` (migration 0076), a SECURITY DEFINER
 * function that checks `app.current_is_admin()` ITSELF.
 *
 * SO THIS ROUTE IS NOT THE PERMISSION CHECK, and must never become one. It runs
 * through the viewer's own JWT; a teacher calling it gets an empty list from the
 * database, not from an `if` in this file. That is deliberate: the one thing
 * `app/lib/supabase.ts` warns about is a route that "takes a studentId from the
 * caller and asks nobody who they are", and the fix it names is the viewer's
 * session rather than a check bolted on top.
 *
 * WHAT IT RETURNS. Names, uids and email addresses of clients - the most
 * sensitive thing this portal serves. It is why the search is capped, why the
 * query must be non-empty (an empty one would be "list every client we have"),
 * and why nothing here is cached.
 */
export const dynamic = 'force-dynamic';

interface PersonRow {
  uid: string;
  full_name: string;
  email: string | null;
  phone: string | null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  let session: ReturnType<typeof sessionSupabase>;

  try {
    session = sessionSupabase(request);
  } catch (error) {
    // Configuration is a 500. "Not set up" must never be reported as "you are
    // nobody" - the rule /api/v1/me states at length.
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
        { error: { code: 'not_signed_in', message: 'Sign in to read this.' } },
        { status: 401 },
      ),
    );
  }

  const query = (request.nextUrl.searchParams.get('q') ?? '').trim();

  // An empty search is "show me everyone", and everyone is every client of this
  // business with their email address. Answered here rather than in SQL so the
  // intent is visible to the next reader of this file.
  if (query.length < 2) {
    return commit(NextResponse.json({ people: [] }));
  }

  // `.schema('public')`: the client defaults to `app` (migration 0047), and this
  // function lives in public beside the mirror it reads.
  const { data, error } = await db
    .schema('public')
    .rpc('signoff_admin_person_search', { p_query: query, p_limit: 20 });

  if (error) {
    return commit(
      NextResponse.json(
        { error: { code: 'query_failed', message: error.message } },
        { status: 500 },
      ),
    );
  }

  // A non-admin lands here with an empty list, which is the correct answer and
  // not an error: "not allowed" and "nothing matched" look the same on purpose,
  // because telling them apart is a probe.
  return commit(NextResponse.json({ people: (data ?? []) as PersonRow[] }));
}
