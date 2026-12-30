'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import DashboardLayout from '../components/templates/DashboardLayout';
import { hrefOf, switchOptions, TEACHER_NAV } from '../lib/portal-nav';
import { shellUser } from '../lib/shell-user';

/**
 * The teacher's dashboard shell - the student's layout, with the teacher's nav.
 *
 * It reuses DashboardLayout (sidebar + scrollable main, responsive to a sticky
 * header under 760px) so the two roles share one rail and cannot drift apart. The
 * nav is the one thing that differs: Private Notes and Public Notes instead of the
 * student's sections.
 *
 * THE NAME DOES NOT COME FROM THE ROSTER. The layout passes it down, so it is there
 * from the first paint (`lib/viewer-name.ts`); `/api/v1/teachers/me/roster` fills
 * the student picker and nothing else. The roster used to supply both, so when it
 * failed (30 Dec 2026 - see that route) the page greeted "Welcome back, !" over an
 * empty profile. It carries the viewer's JWT, so there is no id to pass.
 *
 * The active view is state here, not a route: the teacher's two views are the same
 * page with a different list, so a query param or a second route would be a URL for
 * a filter. The sidebar switches it; `page.jsx` reads it from context. The admin
 * portal is the exception: it is another section, so it navigates and never becomes
 * the view.
 */

const TeacherLiveContext = createContext(null);

export function useTeacherLive() {
  const live = useContext(TeacherLiveContext);
  if (live === null) {
    throw new Error('useTeacherLive must be used inside <TeacherShell>');
  }
  return live;
}

function todayLabel() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function TeacherShell({ children, isAdmin = false, name = '' }) {
  const router = useRouter();
  const portals = switchOptions('teacher', isAdmin);
  const user = shellUser(name, 'Teacher');

  const [view, setView] = useState('private');
  const [state, setState] = useState({
    students: [],
    // 'loading' | 'ready' | 'error' - so the picker can tell "nobody yet" from
    // "not here yet" and "could not be read".
    rosterStatus: 'loading',
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch('/api/v1/teachers/me/roster');
        if (response.status === 401) {
          window.location.assign('/login');
          return;
        }
        if (!response.ok) throw new Error(`roster ${response.status}`);
        const body = await response.json();
        if (!cancelled) {
          setState({ students: body.students ?? [], rosterStatus: 'ready' });
        }
      } catch {
        // The picker says so; the notes below it still work.
        if (!cancelled) setState((prev) => ({ ...prev, rosterStatus: 'error' }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // A real sign-out - the same shape the student shell uses. POST so no <img>
  // can fire it; the local navigation happens whether or not the request did.
  async function signOut() {
    try {
      await fetch('/auth/signout', { method: 'POST' });
    } catch {
      // Deliberately swallowed - see StudentShell.
    }
    router.replace('/login');
    router.refresh();
  }

  function openTab(id) {
    const href = hrefOf(portals, id);
    if (href !== undefined) {
      router.push(href);
      return;
    }
    // The logo sends you 'home'; a teacher's home is their first view.
    setView(id === 'home' ? 'private' : id);
  }

  const value = {
    user,
    students: state.students,
    rosterStatus: state.rosterStatus,
    dateLabel: todayLabel(),
    view,
  };

  return (
    <TeacherLiveContext.Provider value={value}>
      <DashboardLayout
        user={user}
        navItems={TEACHER_NAV}
        activeTab={view}
        onTabChange={openTab}
        onLogout={signOut}
        // There is no teacher profile page: the block opens a card instead.
        profileMenu={portals}
      >
        {children}
      </DashboardLayout>
    </TeacherLiveContext.Provider>
  );
}
