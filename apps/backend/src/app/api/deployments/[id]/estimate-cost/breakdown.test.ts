import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ auth: { getUser: mockGetUser }, from: mockFrom }) }));

describe('deployment cost breakdown contract', () => {
  it('returns a deterministic breakdown for a valid owner request', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    const deployment = { id: 'dep-1', user_id: 'user-1', customization_config: { features: { enableCharts: true, enableTransactionHistory: true }, stellar: { network: 'testnet' } }, templates: { category: 'dex' } };
    mockFrom
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ is: () => ({ single: async () => ({ data: deployment, error: null }) }) }) }) })
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ single: async () => ({ data: { subscription_tier: 'pro' }, error: null }) }) }) });
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/deployments/dep-1/estimate-cost'), { params: { id: 'dep-1' } });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ deploymentId: 'dep-1', pricingTier: 'standard', estimatedCost: expect.any(Number) });
    expect(Object.keys(body).sort()).toEqual(['deploymentId', 'estimatedCost', 'pricingTier'].sort());
  });

  it('rejects malformed numeric usage and never queries deployment data', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/deployments/dep-1/estimate-cost?sorobanInvocations=NaN'), { params: { id: 'dep-1' } });
    expect(response.status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('hides deployments owned by another user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockFrom.mockReturnValueOnce({ select: () => ({ eq: () => ({ is: () => ({ single: async () => ({ data: { id: 'dep-1', user_id: 'user-2' }, error: null }) }) }) }) });
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/deployments/dep-1/estimate-cost'), { params: { id: 'dep-1' } });
    expect(response.status).toBe(404);
  });
});
