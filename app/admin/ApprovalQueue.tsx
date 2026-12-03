'use client';

import { useState } from 'react';

import type { AwaitingLesson } from '../lib/signoff-service';

/**
 * The approval queue's one interactive part: a row, and a Send button.
 *
 * DELIBERATELY PLAIN. No bulk approve, no filters, no search, no sorting. This
 * is a temporary testing-phase screen, and everything added here is something
 * somebody has to remove when the phase ends. A bulk "approve all" in particular
 * would defeat the thing the gate is for - a person looking at each one.
 *
 * WHAT IT DOES WITH A FAILURE. Approving and sending are two steps, and the
 * first is the one that counts: once the POST answers `approved: true` the
 * lesson will go out whether or not the immediate send worked. So a row that was
 * approved but not sent says exactly that, in those words, and leaves the row in
 * place - telling the admin "failed" would invite them to click again, which is
 * harmless but tells them the wrong thing about their own studio.
 *
 * A REFUSAL IS NOT A FAILURE EITHER. If the service says the lesson is no longer
 * attended, or no longer has a parent who may sign, the row is gone from the
 * queue and saying so is the useful answer.
 */

type RowState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'sending' }
  | { readonly kind: 'sent' }
  /** Approved; the email did not leave in this click. The release pass will send it. */
  | { readonly kind: 'queued'; readonly reason: string }
  /** The service refused this lesson outright - it should not be sent at all. */
  | { readonly kind: 'refused'; readonly detail: string }
  | { readonly kind: 'error'; readonly detail: string };

/** The service's own words, in the admin's. */
const REFUSAL: Readonly<Record<string, string>> = {
  'not-due': 'Already sent, or already approved by somebody else.',
  'not-attended': 'WellnessLiving no longer marks this lesson attended, so nothing was sent.',
  'no-parent': 'There is no longer a mapped parent who may sign. Map one first.',
  'missing-detail': 'A detail the form needs is missing from this lesson.',
};

const QUEUED: Readonly<Record<string, string>> = {
  'not-configured': 'the service is not reachable from here yet',
  unreachable: 'the service did not answer',
  failed: 'the service could not send it',
};

function describe(state: RowState): { text: string; tone: string } | null {
  switch (state.kind) {
    case 'sent':
      return { text: 'Sent to the parent.', tone: 'text-green-700' };
    case 'queued':
      return {
        text: `Approved — ${QUEUED[state.reason] ?? 'it did not go out just now'}. It will be emailed on the next pass; nothing to click again.`,
        tone: 'text-ink-soft',
      };
    case 'refused':
      return { text: state.detail, tone: 'text-ink-soft' };
    case 'error':
      return { text: state.detail, tone: 'text-red-800' };
    default:
      return null;
  }
}

export default function ApprovalQueue({ lessons }: { lessons: readonly AwaitingLesson[] }) {
  const [states, setStates] = useState<Readonly<Record<string, RowState>>>({});

  const set = (id: string, state: RowState) =>
    setStates((prev) => ({ ...prev, [id]: state }));

  async function send(id: string) {
    set(id, { kind: 'sending' });
    try {
      const response = await fetch('/api/v1/admin/signoff-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const body = (await response.json()) as {
        approved?: boolean;
        sent?: boolean;
        send_reason?: string | null;
        send_kind?: string | null;
        error?: string;
      };

      if (!response.ok || body.approved !== true) {
        set(id, {
          kind: 'error',
          detail: body.error ?? 'The approval was not recorded, so nothing was sent.',
        });
        return;
      }
      if (body.sent === true) {
        set(id, { kind: 'sent' });
        return;
      }
      if (body.send_reason === 'refused') {
        const kind = body.send_kind ?? '';
        set(id, {
          kind: 'refused',
          detail: REFUSAL[kind] ?? 'The service would not send this lesson.',
        });
        return;
      }
      set(id, { kind: 'queued', reason: body.send_reason ?? 'failed' });
    } catch {
      // The approval may well have been recorded before the connection dropped,
      // so this does NOT claim nothing happened.
      set(id, {
        kind: 'error',
        detail: 'The browser could not reach the portal. Reload to see whether it was approved.',
      });
    }
  }

  return (
    <div className="overflow-hidden rounded-[16px] border border-line bg-surface shadow-sm">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-line bg-canvas text-left">
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Lesson</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Student</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Goes to</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Form</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft" />
          </tr>
        </thead>
        <tbody>
          {lessons.map((lesson) => {
            const state = states[lesson.id] ?? { kind: 'idle' };
            const note = describe(state);
            const done = state.kind === 'sent' || state.kind === 'refused';
            return (
              <tr key={lesson.id} className="border-b border-line align-top last:border-b-0">
                <td className="px-3 py-3">
                  <span className="block text-[13px] font-semibold text-ink">
                    {lesson.lesson_date ?? 'Date unknown'}
                  </span>
                  <span className="block text-[12px] text-ink-soft">
                    {lesson.lesson_time ?? ''} · {lesson.course_code}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {lesson.teacher_name ?? 'Teacher unknown'}
                    {lesson.fi_title === null ? '' : ` · ${lesson.fi_title}`}
                  </span>
                </td>
                <td className="px-3 py-3 text-[13px] text-ink">
                  {lesson.student_name ?? <span className="text-muted">&mdash;</span>}
                </td>
                <td className="px-3 py-3">
                  {lesson.parent_email === null ? (
                    <span className="text-[12px] text-muted">nobody mapped</span>
                  ) : (
                    <>
                      <span className="block text-[13px] text-ink">
                        {lesson.parent_name ?? lesson.parent_email}
                      </span>
                      {/* The ADDRESS, always, even when a name is shown above it:
                          the admin is approving where an email goes, and a name
                          alone does not tell them that. */}
                      <span className="block text-[11px] text-muted">{lesson.parent_email}</span>
                    </>
                  )}
                </td>
                <td className="px-3 py-3">
                  {lesson.url === null ? (
                    <span className="text-[12px] text-muted">no link</span>
                  ) : (
                    <a
                      href={lesson.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[12px] font-semibold text-purple hover:underline"
                    >
                      Open the form
                    </a>
                  )}
                </td>
                <td className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void send(lesson.id)}
                    // A sent or refused row cannot be clicked again. Not a
                    // correctness guard - `signoff_approve` is idempotent and
                    // the send re-checks - but a second click on a row that has
                    // already gone is nothing but a question about what it did.
                    disabled={state.kind === 'sending' || done}
                    className="rounded-[10px] border border-line bg-surface px-4 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple disabled:opacity-50"
                  >
                    {state.kind === 'sending' ? 'Sending…' : 'Send'}
                  </button>
                  {note === null ? null : (
                    <span
                      className={`mt-2 block text-[11px] ${note.tone}`}
                      role={state.kind === 'error' ? 'alert' : 'status'}
                    >
                      {note.text}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
