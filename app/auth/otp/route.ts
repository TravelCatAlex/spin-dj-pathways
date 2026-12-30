import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { maySayWhy, whyRefused } from '../../lib/refused-address';
import { sessionSupabase } from '../../lib/supabase-session';
import { serverSupabase } from '../../lib/supabase';

/**
 * POST /auth/otp - send a one-time code to an address the roll already admits.
 *
 * IT SAYS WHEN AN ADDRESS CANNOT SIGN IN, SINCE 30 DEC 2026. Until then every outcome
 * returned the same 202, so that the form could not be used to find out who has an
 * account here - and somebody who mistyped waited for a code that was never coming. The
 * message was asked for with that trade known. Two refusals are told apart, 404
 * `not_registered` and 409 `not_usable`: see `lib/refused-address.ts`, which also holds
 * the limit on how many one connection is told.
 *
 * EVERYTHING ELSE STILL ANSWERS 202: a lookup that failed, a provider that refused, a
 * connection over the limit. None of those says anything true about the address.
 * RUNBOOK §10a is where an operator tells them apart.
 *
 * ============================= WHY IT PROVISIONS =============================
 * Measured 8 Oct 2026, through this form, against live:
 *
 *   POST /auth/v1/otp  ->  422 otp_disabled "Signups not allowed for otp"
 *   auth.users ......... 0 rows
 *
 * `shouldCreateUser: false` is the closed door, and it was closed against
 * EVERYONE. The rule says a code goes only to "an address already in the
 * database" - but that database is `app.student`, and the table Supabase Auth
 * consults is `auth.users`, which nothing in this flow had ever written to. The
 * sign-in was unreachable from the first commit, and the uniform 202 meant it
 * looked exactly like the unconfigured SMTP everyone assumed was the cause.
 *
 * So the roll is consulted HERE, by this server, and an auth user is created
 * only for an address it admits. The door stays shut: `shouldCreateUser` is
 * still false, so Supabase Auth still refuses to invent an account on its own,
 * and the only thing that can open one is a student row that already exists.
 * `app.identity_for_email()` (migration 0054) is the admission test, and it is
 * THE SAME FUNCTION `link_signed_in_identity()` uses at verification - which is
 * the point of it being a function. Two copies of that rule would drift, and the
 * drift would mail codes to people the verify step then refuses.
 * ==========================================================================
 *
 * DELIVERY WAS THE OTHER HALF OF THE SAME FAILURE, AND IS NOW CONFIGURED. A code
 * needs custom SMTP and a `{{ .Token }}` template - Supabase's built-in sender
 * reaches project members only, a few messages an hour, and the default template
 * mails a magic link rather than the six digits the next screen asks for.
 * RUNBOOK §4f. Both were set on 9 Oct 2026, and a student has since signed in
 * end to end. Before that this returned 202 and nothing arrived, which was
 * indistinguishable from every other failure by design - and is precisely why
 * the otp_disabled above sat unnoticed from the first commit.
 *
 * A REFUSED ADDRESS IS ALSO FASTER, because it makes no account and sends nothing. Over
 * the limit the replies read the same and still differ in timing.
 */
export const dynamic = 'force-dynamic';

/** Vercel writes this header itself, so a caller cannot choose it. Absent locally. */
function connectionOf(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

export async function POST(request: NextRequest) {
  let email: unknown;

  try {
    ({ email } = await request.json());
  } catch {
    return NextResponse.json({ error: 'malformed' }, { status: 400 });
  }

  // A missing or non-string field is the caller's bug, not a sign-in attempt,
  // so this one DOES answer differently. It says nothing about any account.
  if (typeof email !== 'string' || email.trim() === '') {
    return NextResponse.json({ error: 'malformed' }, { status: 400 });
  }

  const address = email.trim().toLowerCase();
  const { supabase, commit } = sessionSupabase(request);

  // ---------------------------------------------------------------------------
  // Is this address on the roll?
  // ---------------------------------------------------------------------------
  // SERVICE ROLE, DELIBERATELY. `identity_for_email` is granted to `service_role`
  // alone, so a signed-in student cannot call it and probe addresses around the
  // limit below. The identity it returns never reaches the response.
  const admin = serverSupabase();

  const { data: identityId, error: rollError } = await admin.rpc('identity_for_email', {
    p_email: address,
  });

  if (rollError) {
    // A broken admission test must refuse, not admit. Logged without the
    // address - server logs are read by more people than the database is.
    console.warn('[auth] roll lookup failed', { code: rollError.code, message: rollError.message });
    return commit(NextResponse.json({ ok: true }, { status: 202 }));
  }

  if (identityId == null) {
    // Zero matches or several, and no code sent either way. Asked only while this
    // connection may be told, so a guesser over the limit costs no more queries.
    const reason = maySayWhy(connectionOf(request)) ? await whyRefused(admin, address) : null;
    if (reason !== null) {
      const status = reason === 'not_registered' ? 404 : 409;
      return commit(NextResponse.json({ error: reason }, { status }));
    }
    return commit(NextResponse.json({ ok: true }, { status: 202 }));
  }

  // ---------------------------------------------------------------------------
  // Make sure Supabase Auth has somebody to send to
  // ---------------------------------------------------------------------------
  // `email_confirm: true` because the roll IS the confirmation. This address was
  // put there by the studio, and a student cannot confirm an address before
  // signing in when signing in is the thing that needs confirming. Leaving it
  // false creates the user in an unconfirmed state that then refuses the very
  // code this route is about to send.
  //
  // No password is set and none can be: nothing in this portal signs in with
  // one, so the account is reachable only by a code mailed to the address the
  // studio already holds.
  //
  // THE SECOND SIGN-IN LANDS HERE TOO and must be harmless. `createUser` answers
  // `email_exists` for an address it already has, which is the expected reply on
  // every sign-in after the first - not a failure, and not logged as one.
  const { error: createError } = await admin.auth.admin.createUser({
    email: address,
    email_confirm: true,
  });

  if (createError && createError.code !== 'email_exists') {
    console.warn('[auth] provisioning refused', {
      status: createError.status,
      code: createError.code,
    });
    // Falls through on purpose. The send below is the authority on whether an
    // account exists; if provisioning really did fail it refuses, and the
    // student sees the same 202 as every other refusal.
  }

  // ---------------------------------------------------------------------------
  // Send the code
  // ---------------------------------------------------------------------------
  // `shouldCreateUser: false` STAYS. The account above was created against a row
  // the studio already had; this flag is what stops Supabase Auth creating one
  // for an address nobody vouched for, which is what would turn this form into
  // public sign-up against a studio's private roll.
  const { error } = await supabase.auth.signInWithOtp({
    email: address,
    options: { shouldCreateUser: false },
  });

  if (error) {
    // Logged without the address, for the reason above. The status code is
    // enough to find it in RUNBOOK §10a.
    console.warn('[auth] otp request refused', { status: error.status, code: error.code });
  }

  // 202 whether or not it was sent. See the header.
  return commit(NextResponse.json({ ok: true }, { status: 202 }));
}
