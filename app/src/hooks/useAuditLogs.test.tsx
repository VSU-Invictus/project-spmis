// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '../mocks/server';
import { waitForAuditLogMock } from '../mocks/browser';
import { useAuditLogPage } from './useAuditLogs';

vi.mock('../mocks/browser', () => ({ waitForAuditLogMock: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.mocked(waitForAuditLogMock).mockReset();
});

function setup(limit = 5, offset = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ pageOffset }) => useAuditLogPage(limit, pageOffset), {
    initialProps: { pageOffset: offset }, wrapper,
  });
}

const rows = (count: number, first = 0) => Array.from({ length: count }, (_, index) => ({
  id: String(first + index), created_at: '2026-10-26T00:00:00Z', action: 'review.created',
  actor_role: 'faculty', entity_type: 'review',
}));

it.each([
  [null, 2, 7],
  ['0-19/73', 2, 7],
  ['5-5/73', 2, 7],
])('uses a bounded fallback for Content-Range %s', async (range, count, expectedTotal) => {
  const requestedOffsets: string[] = [];
  server.use(http.get('*/rest/v1/audit_log_entries', ({ request }) => {
    const url = new URL(request.url);
    requestedOffsets.push(url.searchParams.get('offset') ?? '0');
    return HttpResponse.json(rows(count), { headers: range ? { 'Content-Range': range } : {} });
  }));

  const hook = setup(5, 5);
  await waitFor(() => expect(hook.result.current.data).toEqual({ entries: rows(count), total: expectedTotal }));
  expect(requestedOffsets).toEqual(['5']);
});

it('uses the reported total for an empty slice past the end', async () => {
  server.use(http.get('*/rest/v1/audit_log_entries', () =>
    HttpResponse.json([], { headers: { 'Content-Range': '*/12' } }),
  ));

  const hook = setup(5, 15);
  await waitFor(() => expect(hook.result.current.data).toEqual({ entries: [], total: 12 }));
});

it('keeps the previous page data while fetching a new page', async () => {
  let release!: () => void;
  server.use(http.get('*/rest/v1/audit_log_entries', async ({ request }) => {
    const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
    if (offset === 5) await new Promise<void>(resolve => { release = resolve; });
    return HttpResponse.json(rows(2, offset), { headers: { 'Content-Range': `${offset}-${offset + 1}/12` } });
  }));

  const hook = setup();
  await waitFor(() => expect(hook.result.current.data?.total).toBe(12));
  hook.rerender({ pageOffset: 5 });
  await waitFor(() => expect(hook.result.current.isFetching).toBe(true));
  expect(hook.result.current.data).toEqual({ entries: rows(2), total: 12 });
  release();
  await waitFor(() => expect(hook.result.current.data?.entries).toEqual(rows(2, 5)));
});
