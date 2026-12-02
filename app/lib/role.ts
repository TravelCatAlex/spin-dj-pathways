/**
 * The two roles, and where each one's portal starts.
 *
 * THIS LIVES IN ITS OWN FILE BECAUSE THREE PLACES NEED IT and a second copy
 * would drift: `/api/v1/me` answers the browser's "who am I", `/auth/verify`
 * chooses where to send somebody who has just signed in, and `proxy.ts` decides
 * which prefix each role may stand on. Three statements of "teachers go to
 * /teacher" is three chances for one of them to be wrong, and the wrong one
 * would be a redirect loop.
 *
 * It is also why this is not exported from the route handler. Next type-checks
 * `route.ts` against a fixed set of exports, so a shared helper living there is
 * a build error waiting for the next version to notice it.
 */

/**
 * `identity_one_role_check` (migration 0039) makes student and teacher
 * exclusive, so there is no case where both are set.
 *
 * `none` is a real state rather than an error: an identity exists and carries
 * neither role. RUNBOOK §10a covers it.
 */
export type Role = 'student' | 'teacher' | 'none';

/**
 * Where this role's portal starts.
 *
 * `none` goes to `/login`. There is nothing to show a human the database cannot
 * place, and a blank dashboard explains nothing - the same reasoning that makes
 * `/auth/verify` sign out a session it could not link.
 */
export function homeFor(role: Role): string {
  if (role === 'teacher') return '/teacher';
  if (role === 'student') return '/student';
  return '/login';
}

/**
 * Where to send somebody who has just signed in, once the admin capability is
 * taken into account as well as the role.
 *
 * ================ WHY `homeFor` COULD NOT ANSWER THIS ================
 * It takes a role, and an administrator with no WellnessLiving profile
 * (migration 0077) has none - `student_id` and `teacher_id` are both null, so
 * `currentRole()` answers `'none'`. `homeFor('none')` is `/login`, and
 * `requireRole` sends `'none'` to `/unlinked`. Either way the person who
 * administers the studio signs in successfully and is told they are not linked
 * to anybody.
 *
 * So this takes both facts. A role-less admin goes to `/admin`, which is the
 * only section they have, and `'none'` keeps meaning what it meant for everyone
 * else: an identity carrying no role and no capability, which is a real state
 * and not an error (RUNBOOK §10a).
 *
 * AN ADMIN WHO ALSO HAS A ROLE GOES TO THEIR ROLE'S HOME, not to `/admin`. The
 * studio admin is normally a teacher, and teaching is what they do all day;
 * mapping parents is an errand. They reach `/admin` from the link in their own
 * section rather than by being dropped there every morning.
 * =====================================================================
 */
export function landingFor(role: Role, isAdmin: boolean): string {
  if (role === 'none' && isAdmin) return ADMIN_PREFIX;
  return homeFor(role);
}

/**
 * The prefix each role owns, for the proxy's cross-role guard.
 *
 * A student on `/teacher` and a teacher on `/student` are both wrong, and both
 * must be sent somewhere that will not send them back. Deriving this from
 * `homeFor` rather than listing it twice is what makes that impossible.
 */
export const ROLE_PREFIXES: ReadonlyArray<{ prefix: string; role: Role }> = [
  { prefix: '/student', role: 'student' },
  { prefix: '/teacher', role: 'teacher' },
];

export function prefixOwner(pathname: string): Role | null {
  for (const { prefix, role } of ROLE_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return role;
  }
  return null;
}

/**
 * The admin section.
 *
 * ================ WHY THIS IS NOT IN `ROLE_PREFIXES` ================
 * Because admin is NOT A ROLE. It is a capability - `app.identity.is_admin`,
 * migration 0075 - and it composes with the role rather than replacing it.
 * `identity_one_role_check` (0039) makes student and teacher exclusive on the
 * stated grounds that "a teacher is a person WL marks with the staff profile
 * type and EVERYONE ELSE is a student", and the studio admin is staff. So the
 * admin is, in practice, also a teacher.
 *
 * Putting `/admin` in ROLE_PREFIXES would make `prefixOwner('/admin')` answer
 * with some role, and `requireRole` would then bounce the admin-teacher to
 * `/teacher` every time they opened the page they are allowed to see. The bug
 * would look like a redirect loop and would in fact be a category error.
 *
 * So the prefix is named here, beside the role prefixes, for the one thing it
 * genuinely shares with them: standing on it requires a session.
 * ====================================================================
 */
export const ADMIN_PREFIX = '/admin';

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PREFIX || pathname.startsWith(`${ADMIN_PREFIX}/`);
}

/**
 * Does standing here require a session at all?
 *
 * The proxy's question, and the only one it can answer cheaply: a role costs a
 * database round trip, a capability costs the same, but "is there a JWT" is
 * local. Both kinds of prefix need one, so both are named here rather than the
 * proxy listing them again.
 */
export function requiresSession(pathname: string): boolean {
  return prefixOwner(pathname) !== null || isAdminPath(pathname);
}
