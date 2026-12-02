import { describe, expect, it } from 'vitest';

import {
  dependsOnStudent,
  fiSummary,
  pageWindow,
  parsePage,
  relationshipLabel,
  saveWarning,
  wlProfileUrl,
  type RelationshipOption,
} from '../app/lib/signoff-mapping';
import {
  ADMIN_PREFIX,
  homeFor,
  isAdminPath,
  landingFor,
  prefixOwner,
  requiresSession,
} from '../app/lib/role';

/**
 * The decisions behind the parent-mapping page.
 *
 * These are the parts that can be wrong QUIETLY. A broken layout is obvious the
 * first time anybody opens the page; a mapping saved without its warning looks
 * exactly like one that works, and is discovered a month later when a parent
 * says they never received anything.
 */

/** As `signoff_relationship_types()` returns them: Parent and Guardian sign. */
const OPTIONS: RelationshipOption[] = [
  { value: 'parent', can_sign: true },
  { value: 'guardian', can_sign: true },
  { value: 'spouse', can_sign: false },
  { value: 'sibling', can_sign: false },
  { value: 'child', can_sign: false },
  { value: 'dependent', can_sign: false },
  { value: 'friend', can_sign: false },
  { value: 'caregiver', can_sign: false },
  { value: 'care_receiver', can_sign: false },
  { value: 'other', can_sign: false },
];

describe('the admin prefix is a capability, not a role', () => {
  // The bug this prevents is a redirect loop: the studio admin is staff, so they
  // already hold the teacher role. If `/admin` were a role prefix, `requireRole`
  // would send them to `/teacher` every time they opened the page meant for them.
  it('is not owned by any role', () => {
    expect(prefixOwner(ADMIN_PREFIX)).toBeNull();
    expect(prefixOwner('/admin/anything')).toBeNull();
  });

  it('still requires a session, like the role prefixes do', () => {
    expect(requiresSession('/admin')).toBe(true);
    expect(requiresSession('/admin/anything')).toBe(true);
    expect(requiresSession('/teacher')).toBe(true);
    expect(requiresSession('/student')).toBe(true);
  });

  it('leaves the public pages alone', () => {
    expect(requiresSession('/login')).toBe(false);
    expect(requiresSession('/unlinked')).toBe(false);
    expect(requiresSession('/')).toBe(false);
  });

  // "/administrators" is not "/admin". A prefix test that uses bare
  // `startsWith` lets an unrelated path inherit a guard, which is the kind of
  // thing that is right until somebody adds a route.
  it('does not match a path that merely starts with the same letters', () => {
    expect(isAdminPath('/administrators')).toBe(false);
    expect(isAdminPath('/admin')).toBe(true);
    expect(isAdminPath('/admin/')).toBe(true);
  });
});

describe('the three types that point the wrong way', () => {
  it.each(['child', 'dependent', 'care_receiver'])('%s describes a dependant of the student', (t) => {
    expect(dependsOnStudent(t)).toBe(true);
  });

  it.each(['parent', 'guardian', 'spouse', 'sibling', 'friend', 'caregiver', 'other'])(
    '%s does not',
    (t) => {
      expect(dependsOnStudent(t)).toBe(false);
    },
  );

  // The pair this exists for. One letter of difference in the dropdown, and the
  // opposite meaning.
  it('tells caregiver from care_receiver', () => {
    expect(dependsOnStudent('caregiver')).toBe(false);
    expect(dependsOnStudent('care_receiver')).toBe(true);
  });
});

describe('what the admin is told when they save', () => {
  it('says nothing for a parent or a guardian', () => {
    expect(saveWarning('parent', OPTIONS).level).toBe('none');
    expect(saveWarning('guardian', OPTIONS).level).toBe('none');
  });

  // A sibling is a real relationship the studio may want on file. It is saved,
  // and it is said out loud that nothing will be sent for it.
  it('warns that a type which cannot sign will hold the lessons', () => {
    const w = saveWarning('sibling', OPTIONS);
    expect(w.level).toBe('held');
    expect(w.text).toContain('held');
    expect(w.text).toContain('parent or guardian');
  });

  // Stronger words, and its own level, because this is not an ineligible
  // relationship - it is almost certainly the wrong person.
  it.each(['child', 'dependent', 'care_receiver'])(
    'warns differently for %s, which is a likely mistake',
    (t) => {
      const w = saveWarning(t, OPTIONS);
      expect(w.level).toBe('wrong-direction');
      expect(w.text).toContain('depends on this student');
    },
  );

  it('refuses a type WellnessLiving does not record, before the database has to', () => {
    expect(saveWarning('best-friend-forever', OPTIONS).level).toBe('held');
  });

  // The page must never decide eligibility for itself. If the database said
  // Caregiver may sign, the page would have to agree - that is the whole reason
  // the rule lives in SQL.
  it('follows the database rather than a list of its own', () => {
    const withCaregiver = OPTIONS.map((o) =>
      o.value === 'caregiver' ? { ...o, can_sign: true } : o,
    );
    expect(saveWarning('caregiver', withCaregiver).level).toBe('none');
  });

  // ...with one exception, and it is deliberate. A dependant is refused even if
  // the database contradicts itself, because that mistake has a victim.
  it('still refuses a dependant even if the database says they may sign', () => {
    const wrong = OPTIONS.map((o) => (o.value === 'child' ? { ...o, can_sign: true } : o));
    expect(saveWarning('child', wrong).level).toBe('wrong-direction');
  });
});

describe('how a row reads', () => {
  it('spells the types the way WellnessLiving spells them', () => {
    expect(relationshipLabel('care_receiver')).toBe('Care receiver');
    expect(relationshipLabel('parent')).toBe('Parent');
  });

  it('says when a student has no FI group, rather than showing nothing', () => {
    expect(fiSummary([])).toBe('No FI group');
  });

  // Two FI groups holds the lesson in the royalty service. Showing the first one
  // would make a held student look fine.
  it('says when there are two FI groups', () => {
    expect(fiSummary(['ISS', 'Self Pay'])).toContain('two FI groups');
    expect(fiSummary(['ISS'])).toBe('ISS');
  });

  it('builds a WellnessLiving profile link with the uid escaped', () => {
    expect(wlProfileUrl('36453855')).toBe(
      'https://app.wellnessliving.com/rs/profile.html?uid=36453855',
    );
    expect(wlProfileUrl('a b&c')).toContain('uid=a%20b%26c');
  });
});

// ---------------------------------------------------------------------------
// Migration 0077 — an administrator who has no WellnessLiving profile
// ---------------------------------------------------------------------------

describe('where somebody lands after signing in', () => {
  // The bug this exists to prevent: such an admin has NO role, so `homeFor`
  // answers '/login' and `requireRole` answers '/unlinked'. Either way the
  // person who administers the studio signs in and is told they are not linked
  // to anybody.
  it('sends a role-less administrator to /admin, not to /login', () => {
    expect(landingFor('none', true)).toBe('/admin');
    expect(homeFor('none')).toBe('/login');
  });

  // They work in their own section all day; mapping parents is an errand they
  // reach from the link, not a place to be dropped every morning.
  it('sends an admin who also teaches to their own section', () => {
    expect(landingFor('teacher', true)).toBe('/teacher');
    expect(landingFor('student', true)).toBe('/student');
  });

  it('leaves everybody else exactly where they were', () => {
    expect(landingFor('teacher', false)).toBe(homeFor('teacher'));
    expect(landingFor('student', false)).toBe(homeFor('student'));
    expect(landingFor('none', false)).toBe(homeFor('none'));
  });

  // `'none'` must keep meaning what it meant: an identity with no role AND no
  // capability is a real state, not an error, and still belongs on /unlinked.
  it('does not turn every role-less identity into an admin', () => {
    expect(landingFor('none', false)).not.toBe('/admin');
  });
});

// ---------------------------------------------------------------------------
// Paging (migration 0078 pages the roster; these are the sums around it)
// ---------------------------------------------------------------------------

describe('the page number out of the URL', () => {
  it('reads a normal page', () => {
    expect(parsePage('3')).toBe(3);
    expect(parsePage(undefined)).toBe(1);
  });

  // A query string is a string from a stranger. Every one of these would
  // otherwise reach the database as part of an OFFSET.
  it.each([['0'], ['-5'], ['abc'], [''], ['1e9999'], ['NaN']])(
    'falls back to page one for %o',
    (raw) => {
      expect(parsePage(raw)).toBe(1);
    },
  );

  it('takes the first value when a parameter is repeated', () => {
    expect(parsePage(['2', '9'])).toBe(2);
  });
});

describe('what the pager says', () => {
  it('counts the first page from one', () => {
    const w = pageWindow(1, 25, 216, 25);
    expect(w.firstOnPage).toBe(1);
    expect(w.lastOnPage).toBe(25);
    expect(w.lastPage).toBe(9);
    expect(w.hasPrevious).toBe(false);
    expect(w.hasNext).toBe(true);
  });

  it('counts a middle page from where it starts', () => {
    const w = pageWindow(2, 25, 216, 25);
    expect(w.firstOnPage).toBe(26);
    expect(w.lastOnPage).toBe(50);
    expect(w.hasPrevious).toBe(true);
    expect(w.hasNext).toBe(true);
  });

  // The last page is short. Arithmetic alone would claim "201-225 of 216",
  // which is why rowsOnPage is counted rather than assumed.
  it('does not overcount a short last page', () => {
    const w = pageWindow(9, 25, 216, 16);
    expect(w.firstOnPage).toBe(201);
    expect(w.lastOnPage).toBe(216);
    expect(w.hasNext).toBe(false);
  });

  // "Showing 1-0 of 0" is what a bare (page - 1) * size + 1 produces, and it
  // reads like a bug to anybody looking at it.
  it('reports nothing as 0 of 0, not 1 of 0', () => {
    const w = pageWindow(1, 25, 0, 0);
    expect(w.firstOnPage).toBe(0);
    expect(w.lastOnPage).toBe(0);
    expect(w.lastPage).toBe(1);
    expect(w.hasNext).toBe(false);
  });

  it('offers no next step past the end', () => {
    expect(pageWindow(99, 25, 216, 0).hasNext).toBe(false);
  });

  it('treats an exact multiple as a whole last page', () => {
    expect(pageWindow(2, 25, 50, 25).hasNext).toBe(false);
    expect(pageWindow(1, 25, 50, 25).hasNext).toBe(true);
  });
});
