import * as React from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The name is IN the page, not fetched after it.
 *
 * Both shells asked for it once they were on screen, so an administrator who
 * teaches watched their name turn into a grey bar on every switch between the two
 * (30 Dec 2026). A server render runs no effects, so a name that appears in one
 * cannot have been fetched by the browser.
 */

const { rows, client } = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[] | null>,
  client: { fails: false },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin',
}));
vi.mock('../app/lib/require-role', () => ({
  readOnlyClient: () =>
    client.fails
      ? Promise.reject(new Error('not configured'))
      : Promise.resolve({
          from: (table: string) => ({
            select: () => ({ limit: () => Promise.resolve({ data: rows[table] ?? null }) }),
          }),
        }),
}));

// The runner compiles .jsx to React.createElement, which these files never import.
vi.stubGlobal('React', React);

const { viewerName } = await import('../app/lib/viewer-name');
const { shellUser } = await import('../app/lib/shell-user');
const { switchOptions } = await import('../app/lib/portal-nav');
const AdminShell = (await import('../app/admin/AdminShell')).default as ComponentType<object>;
const TeacherShell = (await import('../app/teacher/TeacherShell')).default as ComponentType<object>;
const ProfileMenu = (await import('../app/components/molecules/ProfileMenu'))
  .default as ComponentType<object>;
const DashboardLayout = (await import('../app/components/templates/DashboardLayout'))
  .default as ComponentType<object>;
const TopBar = (await import('../app/components/organisms/TopBar')).default as ComponentType<object>;

const html = (component: ComponentType<object>, props: object) =>
  renderToStaticMarkup(React.createElement(component, props));

/** The profile button's own tag: the phone menu's toggle is expandable too. */
const profileButton = (page: string) => page.match(/<button[^>]*open profile[^>]*>/)?.[0];

beforeEach(() => {
  client.fails = false;
  rows.identity = [{ admin_name: null, teacher_id: 't1', student_id: null }];
  rows.teacher = [{ first_name: 'Ada', last_name: 'Example' }];
  rows.student = [{ first_name: 'Sam', last_name: 'Student' }];
});

describe('viewerName', () => {
  it('reads a teacher from their own row, administrator or not', async () => {
    expect(await viewerName()).toBe('Ada Example');
  });

  it('uses admin_name for an administrator with no role row', async () => {
    rows.identity = [{ admin_name: 'Olive Office', teacher_id: null, student_id: null }];
    expect(await viewerName()).toBe('Olive Office');
  });

  it('reads a student from theirs', async () => {
    rows.identity = [{ admin_name: null, teacher_id: null, student_id: 's1' }];
    expect(await viewerName()).toBe('Sam Student');
  });

  // The layouts await this: a throw would take the page down with the greeting.
  it('is empty, never an error, when it cannot be read', async () => {
    rows.identity = null;
    expect(await viewerName()).toBe('');
    client.fails = true;
    expect(await viewerName()).toBe('');
  });
});

describe('the shells', () => {
  it('show the name in the first render, on both sides', () => {
    for (const shell of [AdminShell, TeacherShell]) {
      const page = html(shell, { name: 'Ada Example' });
      expect(page).toContain('>Ada<');
      expect(page).not.toContain('Loading your profile');
    }
  });

  // It called a function that did nothing, on both sides, until 30 Dec 2026.
  it('have a profile block that opens a card, on both sides', () => {
    for (const shell of [AdminShell, TeacherShell]) {
      expect(profileButton(html(shell, { name: 'Ada Example' }))).toContain('aria-expanded="false"');
    }
  });

  // The student side passes no card, so the block still opens the profile page.
  it('leave the student side opening its page', () => {
    const page = html(DashboardLayout, { user: shellUser('Sam Student', 'Student') });
    expect(profileButton(page)).toBeDefined();
    expect(profileButton(page)).not.toContain('aria-expanded');
  });

  it('show the full name, the role and the switch on the card', () => {
    const user = shellUser('Ada Example', 'Teacher');
    const items = switchOptions('teacher', true);
    const card = html(ProfileMenu, { id: 'x', user, items });
    for (const text of ['Ada Example', 'Switch portal']) expect(card).toContain(text);
    // One thing to press, and it is the side that is not open.
    expect(card.match(/<button/g)).toHaveLength(1);
    expect(card).toContain('aria-label="Switch to Admin"');
    const alone = html(ProfileMenu, { id: 'x', user });
    expect(alone).toContain('Teacher');
    expect(alone).not.toContain('<button');
    expect(alone).not.toContain('Switch portal');
  });

  // The other portal takes seconds to open, and silence there reads as a dead switch.
  it('say which portal is opening, and mark it as pressed already', () => {
    const user = shellUser('Ada Example', 'Teacher');
    const items = switchOptions('teacher', true);
    const card = html(ProfileMenu, { id: 'x', user, items, pendingId: 'admin-portal' });
    expect(card).toContain('Opening Admin…');
    expect(card).not.toContain('Switch portal');
    expect(card.match(/<button[^>]*>/)?.[0]).toContain('aria-disabled="true"');
  });

  it('greet somebody by first name, and nobody without a stray comma', () => {
    const text = (name: string) =>
      html(TopBar, { user: shellUser(name, 'Teacher'), dateLabel: '' }).replace(/<[^>]*>/g, '');
    expect(text('Ada Example')).toContain('Welcome back, Ada!');
    expect(text('')).toContain('Welcome back!');
  });
});
