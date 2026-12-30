import { readFileSync } from 'node:fs';
import * as React from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The link to the "Lesson sign-offs" sheet. The sheet holds children's and parents'
 * details, so what matters is who is handed its address: an administrator, and nobody
 * the guard turns away.
 */

const SHEET = 'https://sheets.example.test/d/abc/edit';

const { guard } = vi.hoisted(() => ({ guard: { refuses: false } }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin',
}));
vi.mock('../app/lib/require-admin', () => ({
  requireAdmin: () =>
    guard.refuses ? Promise.reject(new Error('NEXT_REDIRECT')) : Promise.resolve(),
}));
vi.mock('../app/lib/require-role', () => ({ currentRole: () => Promise.resolve('teacher') }));
vi.mock('../app/lib/viewer-name', () => ({ viewerName: () => Promise.resolve('Ada Example') }));

// The runner compiles .jsx to React.createElement, which these files never import.
vi.stubGlobal('React', React);

const { signoffSheetUrl } = await import('../app/lib/signoff-sheet');
const AdminLayout = (await import('../app/admin/layout')).default;
const TeacherShell = (await import('../app/teacher/TeacherShell')).default as ComponentType<object>;

const adminPage = async () => renderToStaticMarkup(await AdminLayout({ children: null }));
const sheetLink = (page: string) => page.match(/<a [^>]*>(?:(?!<\/a>).)*Sign-off sheet/)?.[0];

afterEach(() => {
  vi.unstubAllEnvs();
  guard.refuses = false;
});

describe('the address of the sign-off sheet', () => {
  it('is the configured one', () => {
    expect(signoffSheetUrl(` ${SHEET} `)).toBe(SHEET);
  });

  it('is nothing when unset, or not an https address', () => {
    for (const value of ['', '  ', 'abc', 'http://sheets.example.test/d/abc', 'javascript:alert(1)']) {
      expect(signoffSheetUrl(value)).toBeUndefined();
    }
    vi.stubEnv('SIGNOFF_SHEET_URL', undefined);
    expect(signoffSheetUrl()).toBeUndefined();
  });

  // This repository is public.
  it('is not written in the example configuration', () => {
    expect(readFileSync('.env.example', 'utf8')).toMatch(/^SIGNOFF_SHEET_URL=\r?$/m);
  });
});

describe('the entry in the admin sidebar', () => {
  it('is a real link, opened in a new tab', async () => {
    vi.stubEnv('SIGNOFF_SHEET_URL', SHEET);
    const link = sheetLink(await adminPage());
    expect(link).toContain(`href="${SHEET}"`);
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
  });

  it('is absent when no address is configured', async () => {
    vi.stubEnv('SIGNOFF_SHEET_URL', '');
    const page = await adminPage();
    expect(page).toContain('Approvals');
    expect(page).not.toContain('Sign-off sheet');
  });

  it('is not given to somebody the guard turns away', async () => {
    vi.stubEnv('SIGNOFF_SHEET_URL', SHEET);
    guard.refuses = true;
    await expect(adminPage()).rejects.toThrow('NEXT_REDIRECT');
  });

  it('is not on the teacher side, even for a teacher who is an administrator', () => {
    vi.stubEnv('SIGNOFF_SHEET_URL', SHEET);
    const page = renderToStaticMarkup(
      React.createElement(TeacherShell, { isAdmin: true, name: 'Ada Example' } as object),
    );
    expect(page).toContain('Private Notes');
    expect(page).not.toContain(SHEET);
  });
});
