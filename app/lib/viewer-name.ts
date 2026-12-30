import { readOnlyClient } from './require-role';

/**
 * The name the shells greet somebody by.
 *
 * SENT WITH THE PAGE, NOT FETCHED BY IT. The teacher and admin shells each asked
 * `/api/v1/me` after they appeared, so a person who is both saw their own name
 * turn into a grey bar on every switch between the two (30 Dec 2026). The layouts
 * already run on the server; they ask here and pass the answer down.
 */

interface NamedIdentity {
  readonly admin_name: string | null;
  readonly teacher_id: string | null;
  readonly student_id: string | null;
}

type Db = Awaited<ReturnType<typeof readOnlyClient>>;

/**
 * READ FROM THEIR OWN ROLE ROW, through their own session: `student_self_select`
 * and `teacher_self_select` each return exactly one row - theirs - so there is no
 * filter here to get wrong. An administrator with no WellnessLiving profile
 * (migration 0077) has no role row at all, which is what `admin_name` is for.
 */
export async function nameFor(db: Db, identity: NamedIdentity): Promise<string> {
  const adminName = identity.admin_name ?? '';
  if (adminName !== '') return adminName;

  const table =
    identity.teacher_id !== null ? 'teacher' : identity.student_id !== null ? 'student' : null;
  if (table === null) return '';

  const { data } = await db.from(table).select('first_name, last_name').limit(1);
  const row = (data as { first_name: string | null; last_name: string | null }[] | null)?.[0];
  return `${row?.first_name ?? ''} ${row?.last_name ?? ''}`.trim();
}

/**
 * The signed-in person's name, or '' when it cannot be read.
 *
 * NEVER THROWS. A greeting that fails must not take down the page under it, which
 * is the actual work.
 */
export async function viewerName(): Promise<string> {
  try {
    const db = await readOnlyClient();
    // No filter: `identity_self_select` resolves the row from the JWT.
    const { data } = await db
      .from('identity')
      .select('admin_name, teacher_id, student_id')
      .limit(1);
    const identity = (data as NamedIdentity[] | null)?.[0];
    return identity === undefined ? '' : await nameFor(db, identity);
  } catch {
    return '';
  }
}
