import Link from 'next/link';

import { currentIsAdmin } from '../lib/require-admin';
import { requireRole } from '../lib/require-role';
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
 * ================== WHY THE ADMIN LINK IS HERE ==================
 * The studio administrator is normally also a teacher (migration 0075 makes
 * `is_admin` a capability precisely so it can sit beside the role), and they
 * land on `/teacher` when they sign in. Without a link, `/admin` is reachable
 * only by typing the URL - which is how a page built for somebody gets used by
 * nobody.
 *
 * It is NOT in `TEACHER_NAV`. That list drives a view switch inside one page
 * (`onTabChange`, not `href`), and `DashboardLayout` is shared with the student
 * portal; teaching it about routes to hang one link off it would change a
 * component two sections depend on. A link above the shell is the smaller
 * change, and an errand that happens a few times a term does not need to live
 * in the sidebar.
 *
 * Resolved on the server, so a teacher who is not an admin is not sent markup
 * mentioning a section they cannot open.
 * ================================================================
 */
export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  await requireRole('teacher');

  const isAdmin = await currentIsAdmin();

  return (
    <>
      {isAdmin ? (
        <p className="border-b border-line bg-purple-50 px-4 py-2 text-center text-[12px] font-semibold text-purple">
          <Link href="/admin" className="hover:underline">
            Lesson sign-off &mdash; parent mapping &rarr;
          </Link>
        </p>
      ) : null}
      <TeacherShell>{children}</TeacherShell>
    </>
  );
}
