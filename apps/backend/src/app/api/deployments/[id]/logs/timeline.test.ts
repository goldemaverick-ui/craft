import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockGetLogs = vi.fn();
const mockSync = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ auth: { getUser: mockGetUser }, from: mockFrom }) }));
vi.mock('@/services/deployment-logs.service', async (load) => {
  const actual = await load<typeof import('@/services/deployment-logs.service')>();
  return { ...actual, deploymentLogsService: { getLogs: mockGetLogs, syncVercelLogs: mockSync } };
});

const ownerQuery = (ownerId: string | null) => ({ select: () => ({ eq: () => ({ single: async () => ({ data: ownerId ? { user_id: ownerId } : null, error: ownerId ? null : { message: 'missing' } }) }) }) });

describe('deployment activity timeline access and paging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null });
  });

  it('returns an empty page for deployments without activity', async () => {
    mockFrom.mockReturnValue(ownerQuery('owner-1'));
    mockGetLogs.mockResolvedValue({ data: [], pagination: { page: 1, limit: 50, total: 0, hasNextPage: false } });
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/deployments/dep-1/logs'), { params: { id: 'dep-1' } });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: [], pagination: { total: 0, hasNextPage: false } });
  });

  it('passes timeline filters through and caps requested page size', async () => {
    mockFrom.mockReturnValue(ownerQuery('owner-1'));
    mockGetLogs.mockResolvedValue({ data: [{ id: 'evt-1', timestamp: '2026-01-01T00:00:00Z', level: 'error' }], pagination: { page: 2, limit: 200, total: 201, hasNextPage: true } });
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/deployments/dep-1/logs?page=2&limit=999&order=desc&level=error'), { params: { id: 'dep-1' } });
    expect(response.status).toBe(200);
    expect(mockGetLogs).toHaveBeenCalledWith('dep-1', expect.objectContaining({ page: 2, limit: 200, order: 'desc', level: 'error' }), expect.anything());
  });

  it('denies non-owners without fetching activity', async () => {
    mockFrom.mockReturnValue(ownerQuery('someone-else'));
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/deployments/dep-1/logs'), { params: { id: 'dep-1' } });
    expect(response.status).toBe(404);
    expect(mockGetLogs).not.toHaveBeenCalled();
  });
});
