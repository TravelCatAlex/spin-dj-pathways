import Card from '../../components/molecules/Card';
import { currentIsAdmin } from '../../lib/require-admin';
import { fetchAwaiting, serviceTarget } from '../../lib/signoff-service';
import ApprovalQueue from '../ApprovalQueue';

/**
 * PAGE — /admin/approvals
 *
 * The lessons waiting for somebody to look at them before a form is emailed to
 * a family (royalty-reporting task 044, ticket HRRAFEBAV-183).
 *
 * WHY THE QUEUE IS READ HERE AND NOT FETCHED BY THE BROWSER, the same answer
 * /admin gives: it is the page. Rendering a shell and then asking for its
 * contents would show an admin an empty queue first and the work second, and
 * this screen exists to answer one question on sight — what is waiting.
 *
 * AND IT CHECKS `currentIsAdmin()` ITSELF, which /admin does not have to. Every
 * read on that page goes through a SECURITY DEFINER function that asks the same
 * question in SQL, so a non-admin who reached it would be handed an empty list
 * BY THE DATABASE. This queue comes over HTTP from the royalty service, which
 * reads it as service_role — there is no RLS behind it. The layout's
 * `requireAdmin()` is navigation by its own admission, so this is the check that
 * actually stands between a signed-in student and a list of other children's
 * lessons and their parents' addresses.
 *
 * A FAILED READ IS SHOWN AS A FAILED READ. An empty queue means "nothing is
 * waiting", which is the most misleading thing this page could claim while a
 * backlog builds up behind an unreachable service.
 */
export const dynamic = 'force-dynamic';

const MISSING: Readonly<Record<string, string>> = {
  'not-configured':
    'The royalty service is not configured for this portal yet (SIGNOFF_SERVICE_URL and SIGNOFF_SERVICE_TOKEN), or sign-off is not configured there.',
  unreachable: 'The royalty service did not answer.',
  refused: 'The royalty service refused this portal’s request.',
};

export default async function AdminApprovalsPage() {
  if (!(await currentIsAdmin())) {
    return (
      <Card title="Approvals" icon="check" action={null}>
        <p className="text-[13px] text-ink-soft">This page is for studio administrators.</p>
      </Card>
    );
  }

  const result = await fetchAwaiting(serviceTarget());

  if (!result.ok) {
    return (
      <Card title="Approvals" icon="check" action={null}>
        <p
          className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
          role="alert"
        >
          The queue could not be read, so nothing is shown — this is not the same
          as there being nothing waiting. {MISSING[result.reason]}
        </p>
      </Card>
    );
  }

  return (
    <Card title="Approvals" icon="check" action={null}>
      {/* THE FLAG, STATED. With approval switched off the sync emails parents
          the moment a lesson is marked attended, and an empty queue then means
          something entirely different from an empty queue with it on. An admin
          looking at this page must not have to guess which world they are in. */}
      <p className="mb-3 text-[13px] text-ink-soft">
        {result.requireApproval ? (
          <>
            Nothing is emailed to a parent until it is sent from here.{' '}
            <strong className="font-semibold text-ink">
              {result.lessons.length === 0
                ? 'Nothing is waiting.'
                : `${result.lessons.length} waiting.`}
            </strong>
          </>
        ) : (
          <>
            <strong className="font-semibold text-ink">Approval is switched off.</strong> Sign-off
            forms are emailed automatically as lessons are marked attended. Anything listed below
            was held while approval was on and still needs sending.
          </>
        )}
      </p>

      {/* SAID OUT LOUD WHEN IT IS ON, because a row that emails somewhere other
          than the mapped parent looks identical to one that does not until you
          read the field. An admin who has forgotten this is switched on would
          otherwise have no reason to look. */}
      {result.allowTestRecipient ? (
        <p
          className="mb-3 rounded-[12px] border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
          role="status"
        >
          <strong className="font-semibold">Testing: you can send to another address.</strong> Fill
          in &ldquo;Send to instead&rdquo; on a row and that lesson is emailed there rather than to
          the parent. It is the real send &mdash; the lesson is marked sent and the parent will not
          receive it afterwards, and reminders follow the address you typed.
        </p>
      ) : null}

      {result.lessons.length === 0 ? (
        <p className="rounded-[12px] border border-line bg-canvas px-4 py-3 text-[13px] text-ink-soft">
          No lesson is waiting for approval.
        </p>
      ) : (
        <ApprovalQueue lessons={result.lessons} allowTestRecipient={result.allowTestRecipient} />
      )}
    </Card>
  );
}
