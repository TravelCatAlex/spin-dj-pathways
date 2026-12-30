'use client';

import { usePathname, useRouter } from 'next/navigation';

import TopBar from '../components/organisms/TopBar';
import DashboardLayout from '../components/templates/DashboardLayout';
import { adminNav, hrefOf, switchOptions } from '../lib/portal-nav';
import { shellUser } from '../lib/shell-user';

/**
 * The administrator's shell — the same chrome the student and teacher portals
 * wear, for the same reason they wear each other's: somebody who signs in here
 * should not feel they have landed in a different application.
 *
 * WHY IT MIRRORS TeacherShell RATHER THAN INVENTING ANYTHING. `DashboardLayout`
 * already owns the sidebar, the responsive stack below 760px, the sign-out and
 * the profile block. An admin section that drew its own header would be a second
 * place to fix the day any of those change.
 *
 * IT READS NOTHING. The layout beside this file passes the name down, so it is
 * there from the first paint - see `lib/viewer-name.ts`.
 *
 * AND IT IS NOT A PERMISSION CHECK. The layout beside this file runs
 * `requireAdmin()`, and underneath both of them migration 0075's policies and
 * 0076's functions refuse a non-admin outright.
 */

/** The same date line the other two shells show. */
function todayLabel() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AdminShell({ children, isTeacher = false, name = '', sheetUrl }) {
  const router = useRouter();
  const nav = adminNav(sheetUrl);
  const portals = switchOptions('admin', isTeacher);
  const user = shellUser(name, 'Administrator');
  const pathname = usePathname();

  // Read from the URL rather than held in state, so a reload, a link or the
  // back button all leave the rail agreeing with the page under it.
  const active = pathname?.startsWith('/admin/approvals') ? 'approvals' : 'mapping';

  // A real sign-out - the shape both other shells use. POST so no <img> can
  // fire it; the local navigation happens whether or not the request did.
  async function signOut() {
    try {
      await fetch('/auth/signout', { method: 'POST' });
    } catch {
      // Deliberately swallowed - see StudentShell.
    }
    router.replace('/login');
    router.refresh();
  }

  return (
    <DashboardLayout
      user={user}
      navItems={nav}
      activeTab={active}
      // The logo sends 'home', which is no entry: it opens the first section.
      onTabChange={(id) => router.push(hrefOf([...nav, ...portals], id) ?? '/admin')}
      onLogout={signOut}
      // No administrator profile page: the block opens a card saying who is signed
      // in, which on a screen holding other people's contact details is worth having.
      profileMenu={portals}
    >
      {/*
        The greeting lives HERE rather than in the page: the page is a Server
        Component that reads the roster straight from the database, and should not
        have to know who is being greeted. The teacher portal keeps TopBar in its
        page, which is a client component, and hands the user down by context.
      */}
      <TopBar user={user} dateLabel={todayLabel()} />
      {children}
    </DashboardLayout>
  );
}
