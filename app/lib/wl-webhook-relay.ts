/**
 * WELLNESSLIVING WEBHOOK RELAY (royalty-reporting task 041).
 *
 * WellnessLiving's webhook subscription points at this site's root,
 * `https://www.spindjevents.com/`, and that URL is deliberately NOT being
 * changed. The work - signature check, logging, later the lesson sign-off - lives
 * in the royalty-reporting service, which holds the webhook key. This file only
 * carries the delivery across, and `proxy.ts` calls it before any session work.
 *
 * WHAT MUST SURVIVE THE TRIP, AND WHY.
 *
 * - The body, as RAW BYTES. WellnessLiving signs `HMAC-SHA256(key, raw body)`.
 *   Parsed and serialised again, key order or `\/` escaping can change and the
 *   signature fails - so the body is read as an ArrayBuffer and passed on as one.
 * - WellnessLiving's headers, by name: the signature, topic, business id and the
 *   two timestamps. Nothing else is forwarded (no cookies, no Vercel headers).
 * - The STATUS CODE, back to WellnessLiving. WL stops retrying on any 2xx and
 *   retries everything else with backoff for up to 3 days. A relay that always
 *   said 200 would turn every failure downstream into a silent loss; so it
 *   returns whatever the service said, and 503 / 504 / 502 when it cannot ask.
 *
 * WL gives up after 5 seconds, so the call downstream is cut at 4 and answered
 * 504 - a retry, not a loss.
 *
 * The target comes from `WL_WEBHOOK_RELAY_URL`, never from source: a host is
 * configuration. Unset = 503, so WL keeps the events until it is set.
 */

/** WellnessLiving's documented User-Agent. Matched as a prefix, case-insensitively,
 *  so a version suffix would not silently stop the relay. The real check is the
 *  signature downstream; this only decides which requests are worth relaying. */
const WL_USER_AGENT = 'wellnessliving.webhook';

/** The headers WellnessLiving sends (its "Validating Webhooks (V2)" guide). */
const FORWARDED_HEADERS = [
  'content-type',
  'user-agent',
  'x-signature-256',
  'x-topic',
  'x-business_id',
  'x-generated_at',
  'x-sent_at',
] as const;

/** Under WL's 5 s timeout, with room for this hop. */
const TIMEOUT_MS = 4000;

/** Is this request a WellnessLiving webhook delivery to the site root? */
export function isWlWebhookDelivery(method: string, pathname: string, userAgent: string | null) {
  return (
    method === 'POST' &&
    pathname === '/' &&
    userAgent !== null &&
    userAgent.trim().toLowerCase().startsWith(WL_USER_AGENT)
  );
}

const answer = (status: number, body: string, contentType = 'application/json') =>
  new Response(body, {
    status,
    headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' },
  });

/**
 * Forwards one delivery and returns the downstream status. Never throws: every
 * failure becomes a non-2xx, which WellnessLiving retries.
 */
export async function relayWlWebhook(
  request: Request,
  target: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (target === undefined || target.trim() === '') {
    console.error('wl_webhook_relay', { outcome: 'not-configured', status: 503 });
    return answer(503, JSON.stringify({ error: 'relay not configured' }));
  }

  const body = await request.arrayBuffer();
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  const started = Date.now();
  let res: Response;
  try {
    res = await fetchImpl(target.trim(), {
      method: 'POST',
      headers,
      body,
      // A redirect would re-send without the body on some clients, and WL must
      // see it as a failure, not as a delivery somewhere else.
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    const status = timedOut ? 504 : 502;
    // No target, no headers, no body in the log: only what happened.
    console.error('wl_webhook_relay', {
      outcome: timedOut ? 'timeout' : 'unreachable',
      status,
      ms: Date.now() - started,
    });
    return answer(status, JSON.stringify({ error: timedOut ? 'upstream timeout' : 'upstream unreachable' }));
  }

  const text = await res.text();
  console.log('wl_webhook_relay', { outcome: 'relayed', status: res.status, ms: Date.now() - started });
  return answer(res.status, text, res.headers.get('content-type') ?? 'application/json');
}
