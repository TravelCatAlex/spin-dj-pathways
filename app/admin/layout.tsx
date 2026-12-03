import AdminShell from './AdminShell';
import { requireAdmin } from '../lib/require-admin';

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

  return <AdminShell>{children}</AdminShell>;
}
