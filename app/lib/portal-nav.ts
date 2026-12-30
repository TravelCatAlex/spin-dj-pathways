/**
 * The sidebar entries of the teacher and admin sections, and the switch between the
 * two.
 *
 * ONE LOGIN, TWO SECTIONS. The studio administrator is normally also a teacher
 * (migration 0075 makes `is_admin` a capability beside the role), so they need a
 * way across in both directions. It lives on the profile card and nowhere else: a
 * tab for it in the sidebar was tried and removed (30 Dec 2026) as a second way to
 * do the same thing.
 */
export interface NavEntry {
  readonly id: string;
  readonly label: string;
  /** A name in `iconRegistry.js`. */
  readonly icon: string;
  /** Where it goes. Absent for a teacher view, which is state and not a page. */
  readonly href?: string;
  /** Another site: a real link, opened in a new tab. */
  readonly external?: boolean;
}

export const TEACHER_NAV: readonly NavEntry[] = [
  { id: 'private', label: 'Private Notes', icon: 'note' },
  { id: 'public', label: 'Public Notes', icon: 'users' },
];

/**
 * Two sections since task 044: mapping a student's parent, and releasing the
 * lessons waiting to be emailed. An entry here means a page exists, and the
 * approvals one is expected to be REMOVED when the testing phase ends and the
 * gate is switched off.
 *
 * The sheet is where an admin sees what was sent, so it sits beside them. It is there
 * only when its address is configured - see `signoff-sheet.ts`.
 */
export function adminNav(sheetUrl?: string): NavEntry[] {
  return [
    { id: 'mapping', label: 'Parent mapping', icon: 'users', href: '/admin' },
    { id: 'approvals', label: 'Approvals', icon: 'check', href: '/admin/approvals' },
    ...(sheetUrl === undefined
      ? []
      : [
          {
            id: 'signoff-sheet',
            label: 'Sign-off sheet',
            icon: 'sheet',
            href: sheetUrl,
            external: true,
          },
        ]),
  ];
}

export interface PortalChoice extends NavEntry {
  readonly href: string;
  /** The portal that is open now. */
  readonly current: boolean;
}

/**
 * Both portals, for the switch on the profile card. Always in the same order, so the
 * marker crosses over when you do instead of the two names trading places.
 *
 * NOTHING FOR SOMEBODY WITH ONE ROLE. A teacher who is not an administrator is never
 * told the admin side exists, and an administrator with no teacher row (migration
 * 0077) is not offered a page that would only bounce them back. `holdsBoth` is
 * resolved on the server by the section's layout and passed down. This decides what
 * to RENDER and protects nothing: the guards in those layouts redirect, and the
 * database policies are what refuse.
 */
export function switchOptions(here: 'teacher' | 'admin', holdsBoth: boolean): PortalChoice[] {
  if (!holdsBoth) return [];
  return [
    {
      id: 'teacher-portal',
      label: 'Teacher',
      icon: 'teacher',
      href: '/teacher',
      current: here === 'teacher',
    },
    {
      id: 'admin-portal',
      label: 'Admin',
      icon: 'settings',
      href: '/admin',
      current: here === 'admin',
    },
  ];
}

/** The page an entry opens, or undefined for one that is not a page. */
export function hrefOf(nav: readonly NavEntry[], id: string): string | undefined {
  return nav.find((entry) => entry.id === id)?.href;
}
