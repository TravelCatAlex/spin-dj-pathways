import { describe, expect, it } from 'vitest';

import { sendIntent } from '../app/lib/send-confirmation';

/**
 * The sentence an admin reads before a real family is emailed.
 *
 * These assert on the ADDRESS being in the message, not on wording, with one
 * exception: the two sends must not read alike. A confirmation that says "Send
 * this form?" either way is a confirmation that has stopped carrying
 * information, and it would pass a test that only checked a dialog appeared.
 */

const LESSON = { student_name: 'Alex Clasp', parent_email: 'parent@example.test' };

describe('sending to the mapped parent', () => {
  const intent = sendIntent(LESSON, '');

  it('asks, and names the parent address', () => {
    expect(intent.kind).toBe('confirm');
    if (intent.kind !== 'confirm') return;
    expect(intent.to).toBeNull();
    expect(intent.message).toContain('parent@example.test');
    expect(intent.message).toContain("Alex Clasp's");
  });

  // The thing that makes this click different from every other button on the
  // page: it reaches a family, and nothing takes it back.
  it('says it is a real parent and cannot be unsent', () => {
    if (intent.kind !== 'confirm') throw new Error('expected a confirmation');
    expect(intent.message).toContain('real parent');
    expect(intent.message).toContain('cannot be unsent');
  });

  it('reads whitespace in the box as blank, like the route does', () => {
    const spaces = sendIntent(LESSON, '   ');
    expect(spaces.kind).toBe('confirm');
    if (spaces.kind !== 'confirm') return;
    expect(spaces.to).toBeNull();
  });

  it('names the lesson when the student has no name', () => {
    const anonymous = sendIntent({ ...LESSON, student_name: null }, '');
    if (anonymous.kind !== 'confirm') throw new Error('expected a confirmation');
    expect(anonymous.message).toContain("this lesson's");
  });
});

describe('sending to a typed address', () => {
  const intent = sendIntent(LESSON, ' tester@example.test ');

  it('asks, names that address, and trims it', () => {
    expect(intent.kind).toBe('confirm');
    if (intent.kind !== 'confirm') return;
    expect(intent.to).toBe('tester@example.test');
    expect(intent.message).toContain('tester@example.test');
  });

  // THE POINT OF THE OVERRIDE, said out loud. An admin who has forgotten that
  // the family will never receive this one is the person about to spend a real
  // lesson's only send on a test.
  it('says the parent will not receive it, and names them', () => {
    if (intent.kind !== 'confirm') throw new Error('expected a confirmation');
    expect(intent.message).toContain('parent@example.test');
    expect(intent.message).toContain('NOT receive it');
  });

  it('does not read like the send to the parent', () => {
    const toParent = sendIntent(LESSON, '');
    if (intent.kind !== 'confirm' || toParent.kind !== 'confirm') {
      throw new Error('expected confirmations');
    }
    expect(intent.message).not.toBe(toParent.message);
  });

  it('still asks when nobody is mapped, saying so', () => {
    const unmapped = sendIntent({ ...LESSON, parent_email: null }, 'tester@example.test');
    expect(unmapped.kind).toBe('confirm');
    if (unmapped.kind !== 'confirm') return;
    expect(unmapped.message).toContain('No parent is mapped');
  });
});

describe('a click that must not become a send', () => {
  // Blocked BEFORE the dialog. The service refuses a malformed address anyway,
  // so this is not a correctness guard - it is the difference between being
  // told now and confirming a send that is then refused for reasons the admin
  // did not cause.
  it('blocks an address that is not an address', () => {
    for (const bad of ['nope', 'a b@c', 'two@at@signs', '@no-local-part', 'no-domain@']) {
      const intent = sendIntent(LESSON, bad);
      expect(intent.kind, bad).toBe('blocked');
      if (intent.kind !== 'blocked') continue;
      expect(intent.reason, bad).toContain('not an email address');
    }
  });

  it('blocks a send to the parent when no parent is mapped', () => {
    const intent = sendIntent({ ...LESSON, parent_email: null }, '');
    expect(intent.kind).toBe('blocked');
    if (intent.kind !== 'blocked') return;
    expect(intent.reason).toContain('no mapped parent');
  });

  it('treats a blank parent address as no parent at all', () => {
    const intent = sendIntent({ ...LESSON, parent_email: '   ' }, '');
    expect(intent.kind).toBe('blocked');
  });
});
