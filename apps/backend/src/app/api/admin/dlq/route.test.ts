import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockList = vi.fn();
const mockListDLQ = vi.fn();
vi.mock('@/lib/webhook-dlq/dead-letter-queue', () => ({ webhookDLQ: { list: mockList } }));
vi.mock('@/services/job-queue.service', () => ({ jobQueueService: { listDLQ: mockListDLQ } }));
vi.mock('@/lib/api/with-role', () => ({ withRole: (_role: string, handler: Function) => handler }));

describe('GET /api/admin/dlq', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockReturnValue([]);
    mockListDLQ.mockResolvedValue([]);
  });

  it('returns an empty combined queue summary', async () => {
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/admin/dlq'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ total: 0, bySource: { webhook_dlq: 0, job_dlq: 0 }, entries: [] });
  });

  it('combines entries and sorts newest first without returning internal raw payloads', async () => {
    mockList.mockReturnValue([{ id: 'hook-1', source: 'github', eventType: 'push', createdAt: new Date('2026-01-01'), attempts: 2, failureReason: 'failed' }]);
    mockListDLQ.mockResolvedValue([{ id: 'job-1', job_type: 'deploy', created_at: '2026-02-01T00:00:00Z', attempts: 3, failure_reason: 'timeout', reprocess_status: 'pending' }]);
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/admin/dlq'));
    const body = await response.json();
    expect(body.total).toBe(2);
    expect(body.entries.map((entry: { id: string }) => entry.id)).toEqual(['job-1', 'hook-1']);
    expect(body.entries[0]).not.toHaveProperty('raw');
  });

  it('returns webhook entries when the job queue is unavailable', async () => {
    mockList.mockReturnValue([{ id: 'hook-1', source: 'github', eventType: 'push', createdAt: new Date('2026-01-01'), attempts: 1, failureReason: 'failed' }]);
    mockListDLQ.mockRejectedValue(new Error('database unavailable'));
    const { GET } = await import('./route');
    const response = await GET(new NextRequest('http://localhost/api/admin/dlq'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ total: 1, bySource: { webhook_dlq: 1, job_dlq: 0 } });
  });
});
