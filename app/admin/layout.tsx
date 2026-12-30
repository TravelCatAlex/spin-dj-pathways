import AdminShell from './AdminShell';
import { requireAdmin } from '../lib/require-admin';
import { currentRole } from '../lib/require-role';
import { signoffSheetUrl } from '../lib/signoff-sheet';
import { viewerName } from '../lib/viewer-name';

/**
 * LAYOUT — /admin
 *
 * The same split the student and teacher layouts made: a Server Component so
 * the guard can run here, with the chrome as a client component beside it,
 * because a layout cannot both `await` a guard and be `'use client'`.
 *
 * `requireAdmin` is navigation, not protection — see its own header. Migration
 * 0075's policies on `app.student_parent` and 0076's admin-gated functions are
 * what refuse a non-admin; this redirect exists so that person gets their own
 * page instead of a correct-but-empty one.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();

  const [isTeacher, name] = await Promise.all([
    // Only for the switch on the profile card (`lib/portal-nav.ts`). A failed lookup
    // hides the switch; it must not take down the admin section.
    currentRole().then(
      (role) => role === 'teacher',
      () => false,
    ),
    viewerName(),
  ]);

  return (
    <AdminShell isTeacher={isTeacher} name={name} sheetUrl={signoffSheetUrl()}>
      {children}
    </AdminShell>
  );
}
