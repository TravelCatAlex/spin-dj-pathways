import { redirect } from 'next/navigation';

import { readOnlyClient } from './require-role';
import { currentRole } from './require-role';
import { homeFor } from './role';

/**
 * The admin guard, for a Server Component layout.
 *
 * ================== A CAPABILITY, NOT A ROLE ==================
 * `requireRole` compares a role for EQUALITY, and that is right for student and
 * teacher because `identity_one_role_check` (migration 0039) makes those two
 * exclusive. It cannot express an admin, because an admin is not instead of
 * something - `app.identity.is_admin` (migration 0075) sits beside the role, and
 * the studio admin is in practice also a teacher. Asking `requireRole('admin')`
 * would be asking the wrong question in a shape that cannot be answered.
 *
 * So this asks its own question, and sends a non-admin to their own home rather
 * than to `/unlinked`: being a teacher and not an admin is not a broken account,
 * it is simply somebody else.
 * ==============================================================
 *
 * AND IT IS STILL NOT THE SECURITY BOUNDARY - the same disclaimer `requireRole`
 * carries, and it matters more here. Migration 0075's four policies on
 * `app.student_parent` are the protection, and 0076's functions check
 * `app.current_is_admin()` themselves rather than trusting the page to have run
 * this first. A teacher who somehow reached this page would see an empty one.
 * This redirect is navigation; the database is what refuses.
 */
export async function currentIsAdmin(): Promise<boolean> {
  const supabase = await readOnlyClient();

  // getUser(), not getSession(). The latter trusts the cookie without
  // revalidating the JWT, and a forged one would be believed - the rule stated
  // in require-role.ts and in the proxy, repeated here because a new file is
  // exactly where it gets broken.
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || auth?.user == null) return false;

  // No filter: `identity_self_select` (migration 0053) resolves the row from the
  // JWT, so this returns exactly one - theirs. An `.eq('auth_user_id', …)` here
  // would be a second opinion about who is asking.
  const { data: rows, error } = await supabase.from('identity').select('is_admin').limit(1);

  // A failure is NOT an admin. Treating an unreadable answer as permission is
  // how an outage becomes an escalation.
  if (error) return false;

  const identity = (rows as { is_admin: boolean | null }[] | null)?.[0];
  return identity?.is_admin === true;
}

export async function requireAdmin(): Promise<void> {
  if (await currentIsAdmin()) return;

  // Signed out is left to the proxy, which has already redirected with a `next`
  // parameter so signing in finishes the journey. If it somehow has not, the
  // role lookup below answers `null` and sends them to `/login` anyway.
  const role = await currentRole();
  if (role === null) redirect('/login');
  if (role === 'none') redirect('/unlinked');
  redirect(homeFor(role));
}
