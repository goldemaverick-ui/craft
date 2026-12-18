import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockIssue = vi.fn();
const mockSelect = vi.fn();
vi.mock('@/lib/vercel/preview-protection', () => ({ issueBypassToken: mockIssue }));
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ from: () => ({ select: mockSelect }) }) }));

function request(body: unknown, userId = 'owner-1') {
  const req = new NextRequest('http://localhost/api/preview/access', { method: 'POST', body: JSON.stringify(body) });
  (req as any).user = { id: userId };
  return req;
}

describe('template preview sharing controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIssue.mockReturnValue({ token: 'secret-token', expiresAt: 12345, queryParam: 'x-vercel-protection-bypass=secret-token' });
  });

  it('issues temporary preview access for the deployment owner', async () => {
    mockSelect.mockReturnValue({ eq: () => ({ single: async () => ({ data: { id: 'dep-1', user_id: 'owner-1' }, error: null }) }) });
    const { POST } = await import('./route');
    const response = await POST(request({ deploymentId: 'dep-1' }));
    expect(response.status).toBe(200);
    expect(mockIssue).toHaveBeenCalledWith('dep-1');
    expect(await response.json()).toMatchObject({ expiresAt: 12345 });
  });

  it('does not issue a token to a different user', async () => {
    mockSelect.mockReturnValue({ eq: () => ({ single: async () => ({ data: { id: 'dep-1', user_id: 'owner-1' }, error: null }) }) });
    const { POST } = await import('./route');
    const response = await POST(request({ deploymentId: 'dep-1' }, 'intruder'));
    expect(response.status).toBe(404);
    expect(mockIssue).not.toHaveBeenCalled();
  });

  it('rejects malformed sharing requests before querying or issuing access', async () => {
    const { POST } = await import('./route');
    const response = await POST(request({ deploymentId: ['dep-1'] }));
    expect(response.status).toBe(400);
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockIssue).not.toHaveBeenCalled();
  });
});
