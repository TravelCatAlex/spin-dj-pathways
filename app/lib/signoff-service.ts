/**
 * THE APPROVAL QUEUE, READ FROM THE ROYALTY SERVICE (royalty-reporting task 044,
 * ticket HRRAFEBAV-183).
 *
 * ================ WHY THE PORTAL DOES NOT BUILD THE QUEUE ITSELF ================
 * It could. `lesson_signoff` is a table, and a SECURITY DEFINER function would
 * hand these rows over the same way `signoff_admin_roster` hands over the roster.
 *
 * It must not, because of ONE COLUMN THAT IS NOT A COLUMN: the prefilled Jotform
 * link. SMTP, the email body and the link builder all live in the royalty
 * service. A second builder here would be the same rule written twice in two
 * repositories, free to drift - and the failure that drift produces is the exact
 * failure a review gate exists to prevent: THE ADMIN APPROVES A LINK THAT LOOKS
 * RIGHT WHILE A DIFFERENT ONE IS EMAILED. Nothing in this portal would notice.
 *
 * So the service builds the link with the code that sends it, and this file
 * carries the finished row across. The channel is needed anyway for the
 * immediate send, so the read costs one method rather than a new mechanism. It
 * also keeps the Jotform host in one service's configuration.
 * ===============================================================================
 *
 * THE TOKEN NEVER REACHES THE BROWSER. It is read from the environment inside
 * these functions, which only ever run on the server - the route handlers
 * beside them are the browser's whole view of this. The service knows a token,
 * not a human; the portal's own session check is what says "an admin asked".
 *
 * WHICH MEANS THE PORTAL'S CHECK IS THE ONLY GATE ON THIS DATA. The service
 * reads these lessons as service_role, so RLS is not behind it the way it is
 * behind every other admin read here. A route that forgot `currentIsAdmin()`
 * would serve one family's lesson details to any signed-in student.
 *
 * NEVER THROWS. Every failure becomes a typed result, because a queue the admin
 * cannot read must say so on the page rather than replace it with a stack trace.
 */

/**
 * Long enough for a cold start on the service, short enough that a click
 * answers. THE SEND's budget: it is a button, and a button that has not come
 * back in eight seconds has failed as far as the person clicking it is
 * concerned.
 */
const TIMEOUT_MS = 8000;

/**
 * The QUEUE's budget, which is not a click's.
 *
 * This read resolves the parent mapping for every student holding a lesson -
 * one database round trip each, batched - because the stored reason goes stale
 * (royalty-reporting task 047). On 10 Dec 2026 that was 64 students and the
 * read took longer than 8 seconds, so this portal reported "the royalty service
 * did not answer" about a service that was answering, and the admin saw an
 * error page instead of their queue.
 *
 * A READ THAT IS DOING REAL WORK MUST NOT BE JUDGED BY A CLICK'S PATIENCE. The
 * page is server-rendered, so this is a page load that is slow, not an
 * interface that is frozen - and a slow queue is worth far more than a fast
 * lie about one.
 */
const QUEUE_TIMEOUT_MS = 20000;

/** One lesson awaiting release, exactly as the service sends it. */
export interface AwaitingLesson {
  readonly id: string;
  readonly k_visit: string;
  readonly lesson_date: string | null;
  /** The same date as `YYYY-MM-DD`, for the age in days. Absent from an older service. */
  readonly lesson_date_iso?: string | null;
  readonly lesson_time: string | null;
  readonly student_name: string | null;
  readonly teacher_name: string | null;
  readonly course_code: string;
  readonly fi_title: string | null;
  readonly parent_name: string | null;
  readonly parent_email: string | null;
  readonly relationship_type: string | null;
  readonly url: string | null;
}

/**
 * One lesson the sync held back because nobody is mapped to sign for it,
 * exactly as the service sends it.
 *
 * NO `url` AND NO PARENT FIELDS, and the absence is the point: there is no
 * address, which is why the lesson is in this list rather than the queue. A row
 * here is cleared by mapping a parent on /admin, never by sending from here.
 */
export interface UnmappedLesson {
  readonly id: string;
  readonly k_visit: string;
  readonly uid: string | null;
  readonly lesson_date: string | null;
  /** The same date as `YYYY-MM-DD`, for sorting and for a short range. */
  readonly lesson_date_iso: string | null;
  readonly lesson_time: string | null;
  readonly student_name: string | null;
  readonly teacher_name: string | null;
  readonly course_code: string;
  readonly fi_title: string | null;
}

export type QueueResult =
  | {
      readonly ok: true;
      readonly requireApproval: boolean;
      /**
       * May an admin send one lesson to an address they type, instead of to the
       * mapped parent (royalty-reporting task 045)? The SERVICE decides; this
       * only governs whether the field is drawn. Hiding a field is not a
       * guarantee, and it is not meant to be one - a stored address on a
       * deployment that does not allow it is refused over there.
       */
      readonly allowTestRecipient: boolean;
      readonly lessons: AwaitingLesson[];
      /**
       * Lessons stopped by `no-parent`. Empty from a service that predates the
       * field, which is indistinguishable from a studio with nothing unmapped -
       * and has to be, because the two repositories deploy separately.
       */
      readonly unmapped: UnmappedLesson[];
      /**
       * Today, `YYYY-MM-DD`, in the STUDIO's timezone — the date every "waiting
       * 4 days" on this page is counted from.
       *
       * IT COMES FROM THE SERVICE RATHER THAN FROM `new Date()` HERE. These
       * pages render on a server whose clock is UTC, and the studio is hours
       * behind it; after 7pm local every row would read a day older than it is.
       * The service holds the studio's timezone as configuration, so it is the
       * one that can answer. Null from a service that predates the field, and
       * then no age is drawn at all — a page that silently fell back to its own
       * clock would be wrong for a third of every day with nothing to show it.
       */
      readonly asOf: string | null;
      /**
       * Present only when a page was asked for and the service answered with
       * paging (royalty-reporting, 16 Dec 2026). Absent from an older service,
       * which sends the first 200 rows and no total - the page then counts what
       * it was given, as it always did.
       */
      readonly paging?: QueuePaging;
    }
  /** Named so the page can say which: not-configured here, or over there. */
  | {
      readonly ok: false;
      readonly reason: "not-configured" | "unreachable" | "refused";
    };

/** Which page of the queue to ask for. */
export interface PageRequest {
  readonly page: number;
  readonly pageSize: number;
}

/**
 * What one page of the queue cannot say about the whole of it, as the service
 * computed it. `total` is EVERY lesson waiting: counting the rows in hand told
 * the admin "200" while 221 waited, because 200 was the read's cap.
 */
export interface QueuePaging {
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  /** The oldest waiting lesson's date across all pages, `YYYY-MM-DD`, or null. */
  readonly oldestDateIso: string | null;
}

/** The queue URL, with a page asked for when there is one. */
export function queueUrl(base: string, page?: PageRequest): string {
  const url = serviceUrl(base);
  if (page === undefined) return url;
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}page=${String(page.page)}&limit=${String(page.pageSize)}`;
}

const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A whole number at or above `min`, or null - a field we did not get. */
function wholeAtLeast(value: unknown, min: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min
    ? value
    : null;
}

/**
 * The paging fields, all or nothing. A service that sent a total but no page
 * (or the reverse) is not one this page can draw a pager from, and a half-read
 * pager is worse than none: it would page through a list it cannot count.
 */
function readPaging(body: {
  total?: unknown;
  page?: unknown;
  page_size?: unknown;
  oldest_lesson_date_iso?: unknown;
}): QueuePaging | null {
  const total = wholeAtLeast(body.total, 0);
  const page = wholeAtLeast(body.page, 1);
  const pageSize = wholeAtLeast(body.page_size, 1);
  if (total === null || page === null || pageSize === null) return null;
  return {
    total,
    page,
    pageSize,
    oldestDateIso:
      typeof body.oldest_lesson_date_iso === "string" &&
      PLAIN_DATE.test(body.oldest_lesson_date_iso)
        ? body.oldest_lesson_date_iso
        : null,
  };
}

export type SendResult =
  | { readonly ok: true }
  /**
   * The service answered, and the answer was no. `kind` is its own word for it
   * (`not-attended`, `no-parent`, `missing-detail`, `not-due`), shown to the
   * admin as itself - "this lesson is no longer attended" is a different thing
   * to know from "something went wrong".
   */
  | { readonly ok: false; readonly reason: "refused"; readonly kind: string }
  /** The approval is recorded; the send did not happen HERE. The pass will do it. */
  | {
      readonly ok: false;
      readonly reason: "not-configured" | "unreachable" | "failed";
    };

/**
 * The service URL for the queue, or for one lesson's send.
 *
 * Pure and exported so the joining is tested without a network: a base with a
 * trailing slash, or one already carrying a path, must not produce `//` or lose
 * the path. A host is configuration and never appears in source.
 */
export function serviceUrl(base: string, id?: string): string {
  const trimmed = base.trim().replace(/\/+$/, "");
  return id === undefined ? trimmed : `${trimmed}?id=${encodeURIComponent(id)}`;
}

interface Target {
  readonly url: string;
  readonly token: string;
}

/** The configured target, or null. Unset means unconfigured, never a guess. */
export function serviceTarget(
  env: Record<string, string | undefined> = process.env,
): Target | null {
  const url = (env["SIGNOFF_SERVICE_URL"] ?? "").trim();
  const token = (env["SIGNOFF_SERVICE_TOKEN"] ?? "").trim();
  if (url === "" || token === "") return null;
  return { url, token };
}

/** Everything awaiting an admin, or why it could not be read. */
export async function fetchAwaiting(
  target: Target | null,
  fetchImpl: typeof fetch = fetch,
  page?: PageRequest,
): Promise<QueueResult> {
  if (target === null) return { ok: false, reason: "not-configured" };

  let res: Response;
  try {
    res = await fetchImpl(queueUrl(target.url, page), {
      method: "GET",
      headers: { authorization: `Bearer ${target.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(QUEUE_TIMEOUT_MS),
    });
  } catch {
    // No URL and no token in the log: only that it could not be reached.
    console.error("signoff_queue", { outcome: "unreachable" });
    return { ok: false, reason: "unreachable" };
  }

  if (res.status === 503) return { ok: false, reason: "not-configured" };
  if (!res.ok) {
    console.error("signoff_queue", { outcome: "refused", status: res.status });
    return { ok: false, reason: "refused" };
  }

  try {
    const body = (await res.json()) as {
      require_approval?: unknown;
      allow_test_recipient?: unknown;
      lessons?: unknown;
      unmapped?: unknown;
      as_of?: unknown;
      total?: unknown;
      page?: unknown;
      page_size?: unknown;
      oldest_lesson_date_iso?: unknown;
    };
    const paging = readPaging(body);
    return {
      ok: true,
      // Absent is treated as ON, matching the service's own default: a page that
      // guessed "off" would tell the admin nothing is being held when it is.
      requireApproval: body.require_approval !== false,
      // Absent is treated as OFF, and for the same reason pointing the other
      // way: each default is the safer side of its own flag. An older service
      // that has never heard of this must not have a field drawn for it.
      allowTestRecipient: body.allow_test_recipient === true,
      lessons: Array.isArray(body.lessons)
        ? (body.lessons as AwaitingLesson[])
        : [],
      // Absent is an empty list, not a failure: an older service simply does
      // not send this, and the page must still show the queue it did send.
      unmapped: Array.isArray(body.unmapped)
        ? (body.unmapped as UnmappedLesson[])
        : [],
      // Shape-checked, not just typed: anything that is not a plain date would
      // make every age on the page nonsense, and no age is better than a wrong
      // one. Same reason the field is nullable at all.
      asOf:
        typeof body.as_of === "string" && PLAIN_DATE.test(body.as_of)
          ? body.as_of
          : null,
      // Left out rather than null, so a reader can only see paging that is there.
      ...(paging === null ? {} : { paging }),
    };
  } catch {
    console.error("signoff_queue", { outcome: "unreadable" });
    return { ok: false, reason: "refused" };
  }
}

/**
 * Asks the service to email one lesson now.
 *
 * CALLED AFTER THE APPROVAL IS ALREADY RECORDED, and every failure here is
 * therefore survivable: the lesson is approved, and the service's release pass
 * sends it on its next run with nobody re-clicking. That is why nothing in this
 * function retries and nothing throws.
 */
export async function requestSend(
  target: Target | null,
  id: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (target === null) return { ok: false, reason: "not-configured" };

  let res: Response;
  try {
    res = await fetchImpl(serviceUrl(target.url, id), {
      method: "POST",
      headers: { authorization: `Bearer ${target.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    console.error("signoff_send", { outcome: "unreachable" });
    return { ok: false, reason: "unreachable" };
  }

  let body: { ok?: unknown; kind?: unknown } = {};
  try {
    body = (await res.json()) as { ok?: unknown; kind?: unknown };
  } catch {
    body = {};
  }

  if (res.ok && body.ok === true) return { ok: true };

  // A 200 with ok:false is the service refusing this particular lesson, and the
  // admin is told which refusal. Anything else is a failure of the call.
  if (res.status === 200 && typeof body.kind === "string") {
    return { ok: false, reason: "refused", kind: body.kind };
  }
  if (res.status === 503) return { ok: false, reason: "not-configured" };
  console.error("signoff_send", { outcome: "failed", status: res.status });
  return { ok: false, reason: "failed" };
}
