// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isReviewMockRequest, isRosterMockRequest, localMockHandlers, rosterMockHandlers } from './browser';
import { server } from './server';

const origin = 'http://localhost:4010';
const studentQueue = '/rest/v1/approval_queue_items';
const approvals = '/functions/v1/approvals';
const studentId = '27b5cc8d-1679-4e44-9e42-7b4cac5ae119';

const post = (path: string, body: unknown) => new Request(origin + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

it('limits browser mocks to the local API origin and relevant operations', async () => {
  for (const request of [
    new Request('https://example.test/rest/v1/rpc/search_students'),
    new Request(origin + '/rest/v1/programs'),
    new Request(origin + '/rest/v1/audit_log_entries'),
    new Request(origin + studentQueue + '?type=eq.faculty_account&status=eq.pending'),
    post(studentQueue, { type: 'program_proposal' }),
    post(approvals, { application_ids: ['00000000-0000-4000-8000-000000000001'] }),
  ]) {
    expect(await isRosterMockRequest(request, origin), request.url).toBe(false);
  }

  expect(await isRosterMockRequest(new Request(origin + '/rest/v1/departments'), origin)).toBe(true);
  expect(isReviewMockRequest(post('/functions/v1/chat', { message: 'leadership' }), origin)).toBe(true);

  const combined = await localMockHandlers(origin);
  const departmentGetHandlers = combined.filter(
    ({ info }) => info.method === 'GET' && info.path === '*/rest/v1/departments',
  );
  expect(departmentGetHandlers).toHaveLength(1);
});

it('uses the counted roster handlers and shares state for Student detail and deletion', async () => {
  server.resetHandlers(...await rosterMockHandlers(origin));
  const roster = origin + '/rest/v1/rpc/search_students?limit=1';
  const detail = origin + '/rest/v1/rpc/get_student_by_id?p_student_id=' + studentId;
  const headers = { Prefer: 'count=exact' };

  const students = await fetch(roster, { headers });
  const faculty = await fetch(origin + '/rest/v1/faculty_profiles?limit=1', { headers });
  expect(students.headers.get('Content-Range')).toBe('0-0/2');
  expect(await students.json()).toMatchObject([{ program_name: 'Bachelor of Science in Computer Science' }]);
  expect(faculty.headers.get('Content-Range')).toBe('0-0/4');
  expect(await (await fetch(detail)).json()).toMatchObject({ id: studentId });

  const removed = await fetch(origin + '/rest/v1/student_profiles?id=eq.' + studentId, { method: 'DELETE' });
  expect(removed.status).toBe(204);
  expect(await (await fetch(detail)).json()).toBeNull();
  expect((await fetch(roster, { headers })).headers.get('Content-Range')).toBe('0-0/1');
});

it('serves pending student registrations and decisions from the same fixture state', async () => {
  server.resetHandlers(...await rosterMockHandlers(origin));
  const pending = origin + studentQueue + '?type=eq.student_registration&status=eq.pending';
  const items = await (await fetch(pending)).json();
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ type: 'student_registration', status: 'pending' });

  const decisions = post(approvals, { application_ids: [items[0].id], decision: 'approve' });
  expect(await isRosterMockRequest(decisions, origin)).toBe(true);
  const result = await fetch(decisions);
  expect(await result.json()).toMatchObject([{ id: items[0].id, status: 'approved' }]);
  expect(await (await fetch(pending)).json()).toEqual([]);
});

it('routes review lifecycle and program requests through stateful local mocks (#186)', async () => {
  expect(isReviewMockRequest(new Request(origin + '/rest/v1/review_details'), origin)).toBe(true);
  expect(isReviewMockRequest(new Request(origin + '/functions/v1/reviews/rev-1/status', { method: 'POST' }), origin)).toBe(true);
  expect(isReviewMockRequest(new Request(origin + '/rest/v1/programs'), origin)).toBe(true);
  expect(isReviewMockRequest(new Request('https://example.test/rest/v1/review_details'), origin)).toBe(false);

  server.resetHandlers(...await localMockHandlers(origin));
  const detailStudentId = '45b54332-e470-4c21-a839-7428c4f6bf42';
  const listUrl = `${origin}/rest/v1/review_details?student_id=eq.${detailStudentId}`;

  const initial = await (await fetch(listUrl)).json();
  expect(initial).toHaveLength(1);
  expect(initial[0].status).toBe('active');

  const hideResp = await fetch(`${origin}/functions/v1/reviews/${initial[0].id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'hide' }),
  });
  expect(await hideResp.json()).toEqual({ id: initial[0].id, status: 'hidden' });
  expect((await (await fetch(listUrl)).json())[0].status).toBe('hidden');

  const unhideResp = await fetch(`${origin}/functions/v1/reviews/${initial[0].id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'unhide' }),
  });
  expect(await unhideResp.json()).toEqual({ id: initial[0].id, status: 'active' });
});

const { start } = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('msw/browser', () => ({ setupWorker: () => ({ start }) }));
vi.mock('../lib/supabase', () => ({ isLocalMockAuth: true }));

describe('shared browser mock startup', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {} });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.restoreAllMocks();
    vi.useRealTimers();
    start.mockReset();
  });

  it('shares one startup attempt and releases audit requests when the worker stalls', async () => {
    start.mockImplementation(() => new Promise(() => {}));
    const { waitForAuditLogMock, waitForLocalMocks } = await import('./browser');
    const readiness = waitForLocalMocks();
    expect(readiness).toBeDefined();
    expect(waitForAuditLogMock()).toBe(readiness);
    await vi.dynamicImportSettled();
    expect(start).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(readiness).resolves.toBeUndefined();
  });

  it('releases audit requests when startup rejects', async () => {
    start.mockRejectedValue(new Error('registration failed'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { waitForAuditLogMock } = await import('./browser');
    await expect(waitForAuditLogMock()).resolves.toBeUndefined();
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it('releases audit requests as soon as a healthy worker starts', async () => {
    start.mockResolvedValue(undefined);
    const { waitForAuditLogMock } = await import('./browser');
    await expect(waitForAuditLogMock()).resolves.toBeUndefined();
    expect(start).toHaveBeenCalledWith({ onUnhandledRequest: 'bypass' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
