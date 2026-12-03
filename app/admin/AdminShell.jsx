'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import TopBar from '../components/organisms/TopBar';
import DashboardLayout from '../components/templates/DashboardLayout';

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
 * WHAT IT READS. `/api/v1/me`, not a roster: an administrator need not be a
 * teacher, and one with no WellnessLiving profile (migration 0077) has no role
 * row at all. That endpoint is also the only one that knows about `is_admin`.
 *
 * AND IT IS NOT A PERMISSION CHECK. The layout beside this file runs
 * `requireAdmin()`, and underneath both of them migration 0075's policies and
 * 0076's functions refuse a non-admin outright. If this fetch were forged to say
 * `is_admin: true`, the page would render and the table would be empty.
 */

/**
 * The sections, named for the work rather than for the page.
 *
 * Two of them since task 044: mapping a student's parent, and releasing the
 * lessons waiting to be emailed. Still no filler - an entry here means a page
 * exists, and the approvals one is expected to be REMOVED when the testing
 * phase ends and the gate is switched off.
 */
const ADMIN_NAV = [
  { id: 'mapping', label: 'Parent mapping', icon: 'users' },
  { id: 'approvals', label: 'Approvals', icon: 'check' },
];

/** Which URL each section is. Kept beside the list so adding one is one edit. */
const ADMIN_ROUTES = { mapping: '/admin', approvals: '/admin/approvals' };

/** The same date line the other two shells show. */
function todayLabel() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AdminShell({ children }) {
  const router = useRouter();
  const pathname = usePathname();

  // Read from the URL rather than held in state, so a reload, a link or the
  // back button all leave the rail agreeing with the page under it.
  const active = pathname?.startsWith('/admin/approvals') ? 'approvals' : 'mapping';

  const [state, setState] = useState({
    loading: true,
    user: { firstName: '', lastName: '', role: 'Administrator', avatarUrl: null },
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch('/api/v1/me');
        if (response.status === 401) {
          window.location.assign('/login');
          return;
        }
        const body = await response.json();
        if (cancelled || !response.ok) {
          if (!cancelled) setState((prev) => ({ ...prev, loading: false }));
          return;
        }
        // One name arrives; split only to feed the greeting and the avatar
        // initial, exactly as the teacher shell does. The rest rides along as
        // lastName rather than being thrown away.
        const [firstName, ...rest] = (body.name ?? '').split(' ');
        setState({
          loading: false,
          user: {
            firstName: firstName ?? '',
            lastName: rest.join(' '),
            role: 'Administrator',
            avatarUrl: null,
          },
        });
      } catch {
        // Swallowed deliberately, like the other two shells: a failed greeting
        // must not blank the page under it, which is the actual work.
        if (!cancelled) setState((prev) => ({ ...prev, loading: false }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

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
      user={state.user}
      loading={state.loading}
      navItems={ADMIN_NAV}
      activeTab={active}
      onTabChange={(id) => router.push(ADMIN_ROUTES[id] ?? '/admin')}
      onLogout={signOut}
      // No administrator profile page. The block still shows who is signed in,
      // which on a screen holding other people's contact details is worth having.
      onProfileClick={() => {}}
    >
      {/*
        The greeting lives HERE rather than in the page, because the page is a
        Server Component - it reads the roster straight from the database - and
        the user it would greet is only known on the client. The teacher portal
        keeps TopBar in its page and passes the user down through context; that
        shape needs the page to be a client component, which this one must not be.
      */}
      <TopBar loading={state.loading} user={state.user} dateLabel={todayLabel()} />
      {children}
    </DashboardLayout>
  );
}
