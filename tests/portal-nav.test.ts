import { describe, expect, it } from 'vitest';

import { ICONS } from '../app/components/atoms/iconRegistry';
import { adminNav, hrefOf, switchOptions, teacherNav } from '../app/lib/portal-nav';

const labels = (nav: { label: string }[]) => nav.map((entry) => entry.label);

describe('the way across between the teacher and admin sections', () => {
  it('a teacher who is an administrator gets a tab to the admin portal, last', () => {
    const nav = teacherNav(true);
    expect(labels(nav)).toEqual(['Private Notes', 'Public Notes', 'Admin portal']);
    expect(hrefOf(nav, 'admin-portal')).toBe('/admin');
  });

  it('a teacher who is not an administrator is not told it exists', () => {
    expect(labels(teacherNav(false))).toEqual(['Private Notes', 'Public Notes']);
  });

  it('an administrator who teaches gets a tab back to the teacher portal, last', () => {
    const nav = adminNav(true);
    expect(labels(nav)).toEqual(['Parent mapping', 'Approvals', 'Teacher portal']);
    expect(hrefOf(nav, 'teacher-portal')).toBe('/teacher');
  });

  // It would send them to /teacher, whose guard sends them straight back.
  it('an administrator with no teacher row gets no such tab', () => {
    expect(labels(adminNav(false))).toEqual(['Parent mapping', 'Approvals']);
  });

  // The line says "this one goes somewhere else", so it belongs to that entry only.
  it('only the entry that leaves the section has a line above it', () => {
    const divided = (nav: ReturnType<typeof teacherNav>) =>
      nav.filter((entry) => entry.divided).map((entry) => entry.id);
    expect(divided(teacherNav(true))).toEqual(['admin-portal']);
    expect(divided(adminNav(true))).toEqual(['teacher-portal']);
    expect(divided([...teacherNav(false), ...adminNav(false)])).toEqual([]);
  });

  it('the profile card offers the other side, and only that', () => {
    expect(labels(switchOptions(teacherNav(true)))).toEqual(['Switch to Admin']);
    expect(labels(switchOptions(adminNav(true)))).toEqual(['Switch to Teacher']);
    expect(switchOptions(teacherNav(false))).toEqual([]);
    expect(switchOptions(adminNav(false))).toEqual([]);
  });

  // The shells navigate by id, so the card's entry has to be one the nav knows.
  it('the card goes where the tab goes', () => {
    for (const nav of [teacherNav(true), adminNav(true)]) {
      const [option] = switchOptions(nav);
      expect(hrefOf(nav, option?.id ?? '')).toBe(option?.href);
      expect(option?.href).toBeDefined();
    }
  });

  // The two note views share one page: an href here would leave it.
  it('the note views are not pages, and neither is the logo', () => {
    const nav = teacherNav(true);
    for (const id of ['private', 'public', 'home']) expect(hrefOf(nav, id)).toBeUndefined();
  });

  it('the admin sections keep their addresses', () => {
    const nav = adminNav(true);
    expect(hrefOf(nav, 'mapping')).toBe('/admin');
    expect(hrefOf(nav, 'approvals')).toBe('/admin/approvals');
  });

  // An unknown icon name renders nothing, silently.
  it('every entry names an icon that exists', () => {
    for (const { icon } of [...teacherNav(true), ...adminNav(true)]) {
      expect(Object.keys(ICONS)).toContain(icon);
    }
  });
});
