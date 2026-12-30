import { describe, expect, it } from 'vitest';

import { ICONS } from '../app/components/atoms/iconRegistry';
import { adminNav, hrefOf, switchOptions, TEACHER_NAV } from '../app/lib/portal-nav';

const ADMIN_NAV = adminNav();
const WITH_SHEET = adminNav('https://sheets.example.test/d/abc');

const labels = (nav: readonly { label: string }[]) => nav.map((entry) => entry.label);

describe('the sidebar entries', () => {
  // The way across is on the profile card. A tab for it was removed on 30 Dec 2026.
  it('are the pages of the section, with no tab to the other portal', () => {
    expect(labels(TEACHER_NAV)).toEqual(['Private Notes', 'Public Notes']);
    expect(labels(ADMIN_NAV)).toEqual(['Parent mapping', 'Approvals']);
  });

  it('the sheet comes last, and only the sheet is another site', () => {
    expect(labels(WITH_SHEET)).toEqual(['Parent mapping', 'Approvals', 'Sign-off sheet']);
    expect(WITH_SHEET.filter((entry) => entry.external).map((entry) => entry.id)).toEqual([
      'signoff-sheet',
    ]);
  });

  // The two note views share one page: an href here would leave it.
  it('the note views are not pages, and neither is the logo', () => {
    for (const id of ['private', 'public', 'home']) expect(hrefOf(TEACHER_NAV, id)).toBeUndefined();
  });

  it('the admin sections keep their addresses', () => {
    expect(hrefOf(ADMIN_NAV, 'mapping')).toBe('/admin');
    expect(hrefOf(ADMIN_NAV, 'approvals')).toBe('/admin/approvals');
  });
});

describe('the switch between the two portals', () => {
  it('shows both sides in one order, and marks the open one', () => {
    for (const here of ['teacher', 'admin'] as const) {
      const choices = switchOptions(here, true);
      expect(labels(choices)).toEqual(['Teacher', 'Admin']);
      expect(choices.filter((choice) => choice.current).map((choice) => choice.id)).toEqual([
        `${here}-portal`,
      ]);
    }
  });

  it('leads to the other side', () => {
    const target = (here: 'teacher' | 'admin') =>
      switchOptions(here, true).find((choice) => !choice.current)?.href;
    expect(target('teacher')).toBe('/admin');
    expect(target('admin')).toBe('/teacher');
  });

  // A page they cannot open would only send them straight back.
  it('is not offered to somebody with one role', () => {
    expect(switchOptions('teacher', false)).toEqual([]);
    expect(switchOptions('admin', false)).toEqual([]);
  });
});

// An unknown icon name renders nothing, silently.
it('every entry names an icon that exists', () => {
  for (const { icon } of [...TEACHER_NAV, ...WITH_SHEET, ...switchOptions('teacher', true)]) {
    expect(Object.keys(ICONS)).toContain(icon);
  }
});
