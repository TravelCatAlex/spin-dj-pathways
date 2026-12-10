/**
 * What the admin is asked before a sign-off form leaves the building.
 *
 * WHY THIS IS A FUNCTION AND NOT A STRING BUILT AT THE CLICK. The Send button
 * is the last gate between a click and a real email to a real family - once the
 * POST answers `approved: true` the lesson goes out whether or not that request
 * finished (0086). There is no undo, and nothing downstream asks again. So the
 * sentence the admin reads is the feature, and a sentence written inline in a
 * click handler is a sentence no test ever reads.
 *
 * Pure on purpose: no React, no DOM, no `window`. The portal has no DOM test
 * setup, and adding jsdom to assert on a confirm dialog would test the dialog
 * rather than the thing that matters - WHICH ADDRESS THE ADMIN WAS TOLD.
 *
 * IT SAYS NOTHING ABOUT REMINDERS, DELIBERATELY. The first draft told the admin
 * that the reminders which follow go to the same address. True of the system,
 * false of this deployment: the reminder pass is held off by
 * SIGNOFF_PAUSE_REMINDERS, so the dialog would have been promising follow-up
 * emails that cannot be sent. A sentence that is right in production and wrong
 * here is worse than no sentence, because it is the dialog's accuracy that the
 * admin is trusting when they read the line above it. Silence is correct in
 * both states; if reminders ever need saying, say it from the flag, not from
 * memory of how the system used to behave.
 *
 * TWO OUTCOMES, NOT ONE. `blocked` is for a click that must not become a send
 * at all; `confirm` carries the question. They are separate because a refusal
 * phrased as a question has a Yes on it, and the Yes would be wrong.
 */

/** Exactly the address shape `signoff_approve` enforces in SQL (`0087`). */
const EMAIL = /^[^\s@]+@[^\s@]+$/;

/** The part of a queue row this decision needs. */
export interface SendTarget {
  readonly student_name: string | null;
  readonly parent_email: string | null;
}

export type SendIntent =
  /** Do not send, and say why. No dialog: there is nothing to agree to. */
  | { readonly kind: 'blocked'; readonly reason: string }
  /** Ask, naming the address. `to` is null for the mapped parent. */
  | { readonly kind: 'confirm'; readonly message: string; readonly to: string | null };

/** "Alex Clasp's" / "this lesson's" - the row may have no name. */
function possessive(studentName: string | null): string {
  const name = studentName?.trim() ?? '';
  return name === '' ? "this lesson's" : `${name}'s`;
}

/**
 * Whether this click may become a send, and what to ask first.
 *
 * `typed` is the raw contents of the row's "Send to instead" box. Empty means
 * the mapped parent - the same reading the route and the service use, because
 * three different ideas of "blank" is how a form reaches the wrong person.
 */
export function sendIntent(lesson: SendTarget, typed: string): SendIntent {
  const to = typed.trim();
  const parent = lesson.parent_email?.trim() ?? '';
  const whose = possessive(lesson.student_name);

  // CHECKED BEFORE THE DIALOG, not after a Yes. The service and `signoff_approve`
  // both refuse a malformed address, so sending would be safe - but the admin
  // would have confirmed an email they believed was going somewhere, and then
  // seen a refusal they did not cause. Being told now is the useful answer.
  if (to !== '' && !EMAIL.test(to)) {
    return {
      kind: 'blocked',
      reason: `“${to}” is not an email address. Nothing was sent — fix it or clear the box to send to the parent.`,
    };
  }

  // No address typed and nobody mapped: the service would refuse this as
  // 'no-parent'. Saying so here costs nothing and names the fix.
  if (to === '' && parent === '') {
    return {
      kind: 'blocked',
      reason:
        'There is no mapped parent for this lesson, so there is nobody to send it to. Map a parent first, or type an address to send it elsewhere.',
    };
  }

  if (to === '') {
    return {
      kind: 'confirm',
      to: null,
      // THE ADDRESS ON ITS OWN LINE. A name in a sentence is read as a label;
      // the admin is agreeing to an ADDRESS, so it gets a line of its own.
      message: `Send ${whose} lesson form to their parent?\n\n${parent}\n\nThis is a real email to a real parent, and it cannot be unsent.`,
    };
  }

  // THE PARENT IS NAMED IN THE TEST SEND TOO. The point of the override is that
  // the family does not receive this one, and an admin who has forgotten that
  // is exactly the person about to mark a real lesson `sent` by accident.
  const notTo =
    parent === ''
      ? 'No parent is mapped to this lesson.'
      : `The parent, ${parent}, will NOT receive it.`;
  return {
    kind: 'confirm',
    to,
    message: `Send ${whose} lesson form to ${to}?\n\n${notTo} The lesson is marked sent either way, so it will not be emailed to them afterwards.`,
  };
}
