import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchAwaiting,
  requestSend,
  serviceTarget,
  serviceUrl,
} from "../app/lib/signoff-service";

const URL_BASE = "https://service.example.test/api/signoff-approval";
const TOKEN = "portal-service-token-0000";
const TARGET = { url: URL_BASE, token: TOKEN };
const ID = "11111111-2222-3333-4444-555555555555";

/** A fetch that answers once, and records what it was asked. */
function fakeFetch(answer: {
  status: number;
  body?: unknown;
  broken?: boolean;
}) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const impl = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve({
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      json: () =>
        answer.broken === true
          ? Promise.reject(new Error("not json"))
          : Promise.resolve(answer.body ?? {}),
    } as Response);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const unreachable = (() =>
  Promise.reject(new Error("ECONNREFUSED"))) as unknown as typeof fetch;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("serviceUrl - joining a configured base", () => {
  it("leaves a clean base alone", () => {
    expect(serviceUrl(URL_BASE)).toBe(URL_BASE);
  });

  // A base pasted out of a browser carries a trailing slash. Appending `?id=`
  // to it is still valid, but `//` on the path is not the configured endpoint.
  it("drops trailing slashes rather than producing a different path", () => {
    expect(serviceUrl(`${URL_BASE}/`)).toBe(URL_BASE);
    expect(serviceUrl(`${URL_BASE}///`)).toBe(URL_BASE);
    expect(serviceUrl("  https://x.example.test/a/  ")).toBe(
      "https://x.example.test/a",
    );
  });

  it("keeps the configured path instead of replacing it", () => {
    expect(serviceUrl(URL_BASE, ID)).toBe(`${URL_BASE}?id=${ID}`);
  });

  // An id arrives from a route that has already checked it is a uuid, but this
  // function must not be the reason that check is load-bearing.
  it("encodes the id", () => {
    expect(serviceUrl(URL_BASE, "a&b=c")).toBe(`${URL_BASE}?id=a%26b%3Dc`);
  });
});

describe("serviceTarget - unset means unconfigured, never a guess", () => {
  it("reads both settings", () => {
    expect(
      serviceTarget({
        SIGNOFF_SERVICE_URL: URL_BASE,
        SIGNOFF_SERVICE_TOKEN: TOKEN,
      }),
    ).toEqual(TARGET);
  });

  // HALF-CONFIGURED IS NOT CONFIGURED. A URL with no token would produce a call
  // the service answers 401, which reads on the page as "refused" rather than
  // as "somebody has not finished the setup".
  it("is null when either half is missing or blank", () => {
    expect(serviceTarget({ SIGNOFF_SERVICE_URL: URL_BASE })).toBeNull();
    expect(serviceTarget({ SIGNOFF_SERVICE_TOKEN: TOKEN })).toBeNull();
    expect(
      serviceTarget({
        SIGNOFF_SERVICE_URL: "  ",
        SIGNOFF_SERVICE_TOKEN: TOKEN,
      }),
    ).toBeNull();
    expect(
      serviceTarget({
        SIGNOFF_SERVICE_URL: URL_BASE,
        SIGNOFF_SERVICE_TOKEN: " ",
      }),
    ).toBeNull();
    expect(serviceTarget({})).toBeNull();
  });
});

describe("fetchAwaiting", () => {
  it("returns the lessons and the flag they are held behind", async () => {
    const { impl, calls } = fakeFetch({
      status: 200,
      body: { ok: true, require_approval: true, lessons: [{ id: ID }] },
    });

    const result = await fetchAwaiting(TARGET, impl);

    expect(result).toEqual({
      ok: true,
      requireApproval: true,
      allowTestRecipient: false,
      lessons: [{ id: ID }],
      unmapped: [],
      asOf: null,
    });
    expect(calls[0]?.url).toBe(URL_BASE);
    expect(
      (calls[0]?.init?.headers as Record<string, string>).authorization,
    ).toBe(`Bearer ${TOKEN}`);
  });

  // Absent is ON, matching the service's own default. Guessing "off" would tell
  // the admin nothing is being held while lessons pile up behind the gate.
  it("treats a missing flag as approval being required", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: { ok: true, lessons: [] },
    });
    const result = await fetchAwaiting(TARGET, impl);
    expect(result).toEqual({
      ok: true,
      requireApproval: true,
      allowTestRecipient: false,
      lessons: [],
      unmapped: [],
      asOf: null,
    });
  });

  it("reads an explicit false as the gate being off", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: { require_approval: false, lessons: [] },
    });
    const result = await fetchAwaiting(TARGET, impl);
    expect(result).toMatchObject({ ok: true, requireApproval: false });
  });

  it("asks for nothing when there is no target", async () => {
    const { impl, calls } = fakeFetch({ status: 200 });
    expect(await fetchAwaiting(null, impl)).toEqual({
      ok: false,
      reason: "not-configured",
    });
    expect(calls).toHaveLength(0);
  });

  // The service's own 503: sign-off is not set up THERE. Told apart from this
  // portal's own missing settings only in the log; the admin's fix is the same
  // sentence either way, which is why they share a reason.
  it("reports the service's 503 as not-configured", async () => {
    const { impl } = fakeFetch({ status: 503, body: { ok: false } });
    expect(await fetchAwaiting(TARGET, impl)).toEqual({
      ok: false,
      reason: "not-configured",
    });
  });

  it("reports a 401 as refused, not as an empty queue", async () => {
    const { impl } = fakeFetch({
      status: 401,
      body: { error: "unauthorized" },
    });
    expect(await fetchAwaiting(TARGET, impl)).toEqual({
      ok: false,
      reason: "refused",
    });
  });

  it("never throws when the service cannot be reached", async () => {
    expect(await fetchAwaiting(TARGET, unreachable)).toEqual({
      ok: false,
      reason: "unreachable",
    });
  });

  it("never throws on a body that is not JSON", async () => {
    const { impl } = fakeFetch({ status: 200, broken: true });
    expect(await fetchAwaiting(TARGET, impl)).toEqual({
      ok: false,
      reason: "refused",
    });
  });

  // THE URL AND THE TOKEN ARE NEVER LOGGED. A host is configuration in this
  // project, and a token in a log is a token in a log aggregator.
  it("logs what happened and not where it was sent", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await fetchAwaiting(TARGET, unreachable);
    const logged = JSON.stringify(error.mock.calls);
    expect(logged).not.toContain("service.example.test");
    expect(logged).not.toContain(TOKEN);
  });
});

describe("requestSend", () => {
  it("posts the lesson id and reports it sent", async () => {
    const { impl, calls } = fakeFetch({
      status: 200,
      body: { ok: true, kind: "sent" },
    });

    expect(await requestSend(TARGET, ID, impl)).toEqual({ ok: true });
    expect(calls[0]?.url).toBe(`${URL_BASE}?id=${ID}`);
    expect(calls[0]?.init?.method).toBe("POST");
  });

  // A 200 with ok:false is the service refusing THIS lesson, and the admin is
  // told which refusal - "no longer attended" is a different thing to know from
  // "the send failed", and only one of them means the row should disappear.
  it("passes a refusal through with its kind", async () => {
    for (const kind of [
      "not-due",
      "not-attended",
      "no-parent",
      "missing-detail",
    ]) {
      const { impl } = fakeFetch({ status: 200, body: { ok: false, kind } });
      expect(await requestSend(TARGET, ID, impl)).toEqual({
        ok: false,
        reason: "refused",
        kind,
      });
    }
  });

  // NOT a refusal: the lesson is approved and the release pass will send it.
  // Calling this 'refused' would tell the admin the opposite of what is true.
  it("reports a 502 as a failure of the call, not of the lesson", async () => {
    const { impl } = fakeFetch({
      status: 502,
      body: { ok: false, kind: "send-failed" },
    });
    expect(await requestSend(TARGET, ID, impl)).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("never throws when the service cannot be reached", async () => {
    expect(await requestSend(TARGET, ID, unreachable)).toEqual({
      ok: false,
      reason: "unreachable",
    });
  });

  it("asks for nothing when there is no target", async () => {
    const { impl, calls } = fakeFetch({ status: 200 });
    expect(await requestSend(null, ID, impl)).toEqual({
      ok: false,
      reason: "not-configured",
    });
    expect(calls).toHaveLength(0);
  });

  it("does not mistake an unreadable body for a successful send", async () => {
    const { impl } = fakeFetch({ status: 200, broken: true });
    expect(await requestSend(TARGET, ID, impl)).toEqual({
      ok: false,
      reason: "failed",
    });
  });
});

// ---------------------------------------------------------------------------
// Task 045: the flag that decides whether the address field is drawn
// ---------------------------------------------------------------------------

describe("fetchAwaiting - the chosen recipient flag (task 045)", () => {
  it("carries the service’s answer across", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: {
        ok: true,
        require_approval: true,
        allow_test_recipient: true,
        lessons: [],
      },
    });

    const result = await fetchAwaiting(TARGET, impl);

    expect(result).toMatchObject({ ok: true, allowTestRecipient: true });
  });

  // THE SAFER SIDE OF THIS FLAG IS OFF, which is the opposite of
  // `require_approval` above - and each default is deliberate. A service that
  // has never heard of this setting must not have a field drawn for it.
  it("treats an absent flag as off, not as on", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: { ok: true, require_approval: true, lessons: [] },
    });

    const result = await fetchAwaiting(TARGET, impl);

    expect(result).toMatchObject({ ok: true, allowTestRecipient: false });
  });

  it("treats anything but true as off", async () => {
    for (const value of ["true", 1, null, {}]) {
      const { impl } = fakeFetch({
        status: 200,
        body: {
          ok: true,
          require_approval: true,
          allow_test_recipient: value,
          lessons: [],
        },
      });

      const result = await fetchAwaiting(TARGET, impl);

      expect(result, JSON.stringify(value)).toMatchObject({
        allowTestRecipient: false,
      });
    }
  });
});

describe("fetchAwaiting - the lessons waiting on a mapping (task 047)", () => {
  it("carries the second list across as its own field", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: {
        ok: true,
        require_approval: true,
        lessons: [{ id: ID }],
        unmapped: [{ id: "u1" }, { id: "u2" }],
      },
    });

    const result = await fetchAwaiting(TARGET, impl);

    expect(result).toMatchObject({ unmapped: [{ id: "u1" }, { id: "u2" }] });
  });

  // THE TWO REPOSITORIES DEPLOY SEPARATELY, so this portal will meet a service
  // that has never heard of the field. An empty list is right there: the page
  // draws no section, exactly as it does for a studio with nothing unmapped.
  it("reads an absent field as an empty list, not as a failed read", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: { ok: true, require_approval: true, lessons: [{ id: ID }] },
    });

    const result = await fetchAwaiting(TARGET, impl);

    expect(result).toMatchObject({ ok: true, unmapped: [] });
  });

  it("reads anything that is not an array as an empty list", async () => {
    for (const value of ["u1", 7, null, {}]) {
      const { impl } = fakeFetch({
        status: 200,
        body: {
          ok: true,
          require_approval: true,
          lessons: [],
          unmapped: value,
        },
      });
      expect(await fetchAwaiting(TARGET, impl)).toMatchObject({ unmapped: [] });
    }
  });
});

describe("fetchAwaiting - the date ages are counted from", () => {
  // IT COMES FROM THE SERVICE, which holds the studio's timezone. This portal
  // renders on a UTC server, so its own clock is already tomorrow for the last
  // hours of every studio day and every age on the page would be a day out.
  it("carries the service's date across", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: { ok: true, lessons: [], as_of: "2026-12-10" },
    });
    const result = await fetchAwaiting(TARGET, impl);
    expect(result).toMatchObject({ ok: true, asOf: "2026-12-10" });
  });

  // An older service sends no such field. No age is drawn at all then - which
  // is why this must be null and not a fallback to this process's clock.
  it("has no date from a service that does not send one", async () => {
    const { impl } = fakeFetch({
      status: 200,
      body: { ok: true, lessons: [] },
    });
    expect(await fetchAwaiting(TARGET, impl)).toMatchObject({ asOf: null });
  });

  // Shape-checked, not merely typed: a timestamp or a formatted date would
  // make every age on the page nonsense, and no age beats a wrong one.
  it("refuses anything that is not a plain date", async () => {
    for (const as_of of ["10 Dec 2026", "2026-12-10T00:00:00Z", 20261210, ""]) {
      const { impl } = fakeFetch({
        status: 200,
        body: { ok: true, lessons: [], as_of },
      });
      expect(await fetchAwaiting(TARGET, impl)).toMatchObject({ asOf: null });
    }
  });
});
