/**
 * The sidebar entries of the teacher and admin sections, and the one entry in
 * each that leads to the other.
 *
 * ONE LOGIN, TWO SECTIONS. The studio administrator is normally also a teacher
 * (migration 0075 makes `is_admin` a capability beside the role), so they need a
 * way across in both directions. Until 30 Dec 2026 there was a link above the
 * teacher shell and nothing at all on the admin side: getting back meant typing
 * the URL.
 *
 * SHOWN ONLY TO SOMEBODY WHO CAN OPEN IT. A teacher who is not an administrator
 * never sees "Admin portal", and an administrator with no teacher row (migration
 * 0077) never sees "Teacher portal", which would only bounce them back. Both
 * answers are resolved on the server by the section's layout and passed down.
 * This decides what to RENDER and protects nothing: the guards in those layouts
 * redirect, and the database policies are what refuse.
 */
export interface NavEntry {
  readonly id: string;
  readonly label: string;
  /** A name in `iconRegistry.js`. */
  readonly icon: string;
  /** Where it goes. Absent for a teacher view, which is state and not a page. */
  readonly href?: string;
  /** A light line above it: this entry leaves the section the others belong to. */
  readonly divided?: boolean;
}

export function teacherNav(isAdmin: boolean): NavEntry[] {
  return [
    { id: 'private', label: 'Private Notes', icon: 'note' },
    { id: 'public', label: 'Public Notes', icon: 'users' },
    ...(isAdmin
      ? [
          {
            id: 'admin-portal',
            label: 'Admin portal',
            icon: 'settings',
            href: '/admin',
            divided: true,
          },
        ]
      : []),
  ];
}

/**
 * Two sections since task 044: mapping a student's parent, and releasing the
 * lessons waiting to be emailed. An entry here means a page exists, and the
 * approvals one is expected to be REMOVED when the testing phase ends and the
 * gate is switched off.
 */
export function adminNav(isTeacher: boolean): NavEntry[] {
  return [
    { id: 'mapping', label: 'Parent mapping', icon: 'users', href: '/admin' },
    { id: 'approvals', label: 'Approvals', icon: 'check', href: '/admin/approvals' },
    ...(isTeacher
      ? [
          {
            id: 'teacher-portal',
            label: 'Teacher portal',
            icon: 'teacher',
            href: '/teacher',
            divided: true,
          },
        ]
      : []),
  ];
}

/**
 * The same way across, worded for the profile card: "Switch to Admin". Short, or it
 * wraps in a card the width of the rail. Empty for somebody with one role.
 */
export function switchOptions(nav: readonly NavEntry[]): NavEntry[] {
  return nav
    .filter((entry) => entry.divided)
    .map((entry) => ({ ...entry, label: `Switch to ${entry.label.replace(/ portal$/, '')}` }));
}

/** The page an entry opens, or undefined for one that is not a page. */
export function hrefOf(nav: readonly NavEntry[], id: string): string | undefined {
  return nav.find((entry) => entry.id === id)?.href;
}
