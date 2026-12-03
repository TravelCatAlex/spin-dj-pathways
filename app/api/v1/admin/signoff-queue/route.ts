import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { currentIsAdmin } from '../../../../lib/require-admin';
import { fetchAwaiting, requestSend, serviceTarget } from '../../../../lib/signoff-service';
import { sessionSupabase } from '../../../../lib/supabase-session';

/**
 * GET  /api/v1/admin/signoff-queue — the lessons awaiting an admin's release.
 * POST /api/v1/admin/signoff-queue — approve one, then ask the service to send it.
 *
 * ============ THE TWO VERBS ARE GUARDED BY DIFFERENT THINGS ============
 * POST is guarded BY THE DATABASE. It calls `public.signoff_approve`, which
 * checks `app.current_is_admin()` in its own body - so a teacher calling this
 * gets `insufficient_privilege` from Postgres, not a 403 from an `if` here. That
 * is the shape every admin write in this portal already has.
 *
 * GET CANNOT BE, and that is the one thing to be careful about in this file. The
 * queue is read over HTTP from the royalty service, which reads those lessons as
 * service_role: there is no RLS behind it. So `currentIsAdmin()` below is the
 * ONLY gate on a list of children's lesson details and their parents' email
 * addresses. It is not a convenience, and it is not belt-and-braces.
 * =======================================================================
 *
 * ============ THE APPROVAL IS WRITTEN BEFORE THE SEND IS ASKED FOR ============
 * In that order, and the order is the design. The approval is the authoritative
 * record; the immediate send is an optimisation on top of it. If the service
 * call fails - cold start, network blip - the lesson is still approved and the
 * service's own release pass emails it on its next run. An implementation where
 * the click only fires an HTTP request LOSES THE CLICK when the request fails,
 * and the admin cannot tell that from a slow one.
 *
 * So a POST can answer `approved: true, sent: false` and that is not an error
 * state - it is "recorded, going out shortly". The page says so.
 * ==============================================================================
 *
 * THE SERVICE TOKEN NEVER REACHES THE BROWSER. It is read from the environment
 * inside signoff-service.ts, on the server, and this route is the browser's
 * whole view of the service.
 */
export const dynamic = 'force-dynamic';

// No `request`: the queue takes no parameters. A page of it is the whole thing,
// deliberately - the phase is temporary, and a filter added here is something to
// remove later.
export async function GET(): Promise<NextResponse> {
  // THE ONLY GATE - see the header. Not `requireAdmin()`: a route answers, it
  // does not redirect, and a 403 is what a fetch can act on.
  if (!(await currentIsAdmin())) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const result = await fetchAwaiting(serviceTarget());
  if (!result.ok) {
    // 503, not 500: the queue is unavailable, nothing is broken here. The page
    // says which reason, because "not configured" is somebody's to fix and
    // "unreachable" is somebody else's.
    return NextResponse.json({ ok: false, reason: result.reason }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    require_approval: result.requireApproval,
    allow_test_recipient: result.allowTestRecipient,
    count: result.lessons.length,
    lessons: result.lessons,
  });
}

/** A lesson id must be a uuid before it reaches the database or the service. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * And an address must look like one. Checked here, in `signoff_approve` and in
 * the service: this one is the earliest, not the authoritative one. The
 * database's check is what actually stands between a typo and a later pass
 * handing it to SMTP without asking anybody again.
 */
const EMAIL = /^[^\s@]+@[^\s@]+$/;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: { id?: unknown; to?: unknown };
  try {
    body = (await request.json()) as { id?: unknown; to?: unknown };
  } catch {
    return NextResponse.json({ error: 'a lesson id is required' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!UUID.test(id)) {
    return NextResponse.json({ error: 'a lesson id is required' }, { status: 400 });
  }

  // An address the admin typed, or none. Blank is NOT an address: an empty
  // field means "the mapped parent", which is the ordinary approval.
  const typed = typeof body.to === 'string' ? body.to.trim() : '';
  const to = typed === '' ? null : typed;
  if (to !== null && !EMAIL.test(to)) {
    return NextResponse.json({ error: 'that is not an email address' }, { status: 400 });
  }

  const { supabase, commit } = sessionSupabase(request);

  // `public`, not `app`: the session client addresses the portal's own schema by
  // default (migration 0047's separation), and lesson_signoff is the sync's.
  // p_to TRAVELS WITH THE APPROVAL, and that is the whole point of recording it
  // here rather than passing it to the send. The approval is what survives a
  // failed HTTP call - the service's release pass reads this row on its next
  // run - so an address carried only in that call would be dropped by the
  // backstop, and the lesson released TO THE PARENT an hour later while this
  // page said the send was queued.
  const { error } = await supabase
    .schema('public')
    .rpc('signoff_approve', { p_id: id, p_to: to });

  if (error) {
    // 42501 is insufficient_privilege - the function's own admin check refusing.
    // Told apart from a missing lesson so the admin is not hunting for a row
    // that is there.
    const status = error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : 400;
    return commit(
      NextResponse.json({ ok: false, approved: false, error: error.message }, { status }),
    );
  }

  // Approved. From here nothing can lose the decision, so every outcome below
  // is a 200 with `approved: true` and a different `sent`.
  const send = await requestSend(serviceTarget(), id);

  return commit(
    NextResponse.json({
      ok: true,
      approved: true,
      sent: send.ok,
      // Why it did not go out NOW. The lesson is approved either way, and the
      // release pass is the backstop - except for a refusal, which is the
      // service saying this lesson should not be sent at all.
      send_reason: send.ok ? null : send.reason,
      send_kind: send.ok === false && send.reason === 'refused' ? send.kind : null,
    }),
  );
}
