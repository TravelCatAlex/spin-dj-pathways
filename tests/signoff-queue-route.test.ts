import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * THE ROUTE'S ONE JOB THAT NOTHING ELSE CHECKS: an address an admin typed
 * reaches `signoff_approve` as `p_to` (royalty-reporting task 045).
 *
 * WHY THIS IS WORTH A TEST OF ITS OWN. Drop the parameter and nothing fails.
 * The approval is recorded, the service is called, the page says "Sent" - and
 * the form goes to the mapped parent, which is the one outcome the field exists
 * to avoid. A silent default is not visible in any other test here.
 *
 * The RPC and the service call are mocked: the database's own admin check and
 * the service's own re-checks are tested where they live.
 */

const { rpcMock, sendMock, isAdminMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  sendMock: vi.fn(),
  isAdminMock: vi.fn(),
}));

vi.mock('../app/lib/require-admin', () => ({ currentIsAdmin: isAdminMock }));
vi.mock('../app/lib/supabase-session', () => ({
  sessionSupabase: () => ({
    supabase: { schema: () => ({ rpc: rpcMock }) },
    commit: (response: unknown) => response,
  }),
}));
vi.mock('../app/lib/signoff-service', () => ({
  serviceTarget: () => ({ url: 'https://service.example.test', token: 't' }),
  requestSend: sendMock,
  fetchAwaiting: vi.fn(),
}));

const { POST } = await import('../app/api/v1/admin/signoff-queue/route');

const ID = '11111111-2222-3333-4444-555555555555';

const post = (body: unknown) =>
  POST({ json: () => Promise.resolve(body) } as unknown as Parameters<typeof POST>[0]);

afterEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/v1/admin/signoff-queue - the chosen address', () => {
  it('passes a typed address to signoff_approve as p_to', async () => {
    rpcMock.mockResolvedValue({ error: null });
    sendMock.mockResolvedValue({ ok: true });

    const response = await post({ id: ID, to: 'tester@example.test' });

    expect(response.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith('signoff_approve', {
      p_id: ID,
      p_to: 'tester@example.test',
    });
  });

  // Null, not an empty string: the column means "the mapped parent, resolved
  // fresh" when it is null, and '' would be an address nothing can email.
  it('sends null when the field was left blank', async () => {
    rpcMock.mockResolvedValue({ error: null });
    sendMock.mockResolvedValue({ ok: true });

    await post({ id: ID, to: '   ' });

    expect(rpcMock).toHaveBeenCalledWith('signoff_approve', { p_id: ID, p_to: null });
  });

  it('sends null when there is no field at all', async () => {
    rpcMock.mockResolvedValue({ error: null });
    sendMock.mockResolvedValue({ ok: true });

    await post({ id: ID });

    expect(rpcMock).toHaveBeenCalledWith('signoff_approve', { p_id: ID, p_to: null });
  });

  // Rejected BEFORE the approval is recorded. An approval carrying a malformed
  // address would be released by the hourly pass with nobody watching.
  it('approves nothing when the address is not an address', async () => {
    const response = await post({ id: ID, to: 'not-an-address' });

    expect(response.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('approves nothing when the id is not a uuid', async () => {
    const response = await post({ id: 'nope', to: 'tester@example.test' });

    expect(response.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
