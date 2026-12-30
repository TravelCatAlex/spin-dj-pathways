import { currentIsAdmin } from '../lib/require-admin';
import { requireRole } from '../lib/require-role';
import { viewerName } from '../lib/viewer-name';
import TeacherShell from './TeacherShell';

/**
 * LAYOUT — /teacher
 *
 * A SERVER COMPONENT so `requireRole` can run here - the same split the student
 * layout made. The guard sends a student to `/student` and an unlinked identity
 * to `/unlinked`, so by the time TeacherShell renders the viewer is a teacher.
 * The shell (sidebar, nav, profile, sign-out) is a client component beside this
 * file, because a layout cannot both `await` a guard and be `'use client'`.
 *
 * IT IS NAVIGATION, NOT PROTECTION. A student who reached this page anyway would
 * see a page with nothing on it, because `app.current_teacher_id()` is NULL for
 * them and every policy compares with `=`. The redirect exists so that person
 * gets their own dashboard instead of a correct-but-blank one.
 *
 * THE WAY TO `/admin` IS A SIDEBAR TAB (30 Dec 2026), asked for by the studio. It
 * was a link above the shell, on the reasoning that mapping parents is a rare
 * errand; it is now daily work, and the admin side had no way back at all. See
 * `lib/portal-nav.ts` for both directions.
 *
 * Resolved on the server, so a teacher who is not an admin is not sent markup
 * mentioning a section they cannot open.
 */
export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  await requireRole('teacher');

  const [isAdmin, name] = await Promise.all([currentIsAdmin(), viewerName()]);

  return (
    <TeacherShell isAdmin={isAdmin} name={name}>
      {children}
    </TeacherShell>
  );
}
