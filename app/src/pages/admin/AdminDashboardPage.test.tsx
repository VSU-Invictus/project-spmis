// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { SessionContext, type SessionContextValue } from '../../context/SessionContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { waitForAuditLogMock } from '../../mocks/browser';
import { auditLogHandler } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AdminAuditLogPage } from './AdminAuditLogPage';
import { AdminDashboardPage } from './AdminDashboardPage';

const adminSession: SessionContextValue = {
  session: null,
  profile: {
    id: 'b6f6d2fb-1536-4d80-8599-337eaa8ec3ab',
    role: 'admin',
    status: 'active',
    email: 'admin@example.edu',
    full_name: 'SPMIS Administrator',
    department_id: '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb',
    created_at: '2026-10-26T00:00:00Z',
    updated_at: '2026-10-26T00:00:00Z',
  },
  role: 'admin',
  status: 'active',
  mockRole: null,
  loading: false,
  error: null,
  setMockRole: vi.fn(),
  syncProfile: vi.fn(),
  refreshProfile: async () => null, signOut: vi.fn().mockResolvedValue(undefined),
};

vi.mock('../../mocks/browser', () => ({ waitForAuditLogMock: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.mocked(waitForAuditLogMock).mockReset();
});

function renderAdminRoutes(initialEntry: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={adminSession}>
        <ThemeProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/audit-logs" element={<AdminAuditLogPage />} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

function renderDashboard() {
  renderAdminRoutes('/admin/dashboard');
  return within(screen.getByRole('complementary', { name: 'System Activity Log' }));
}

it('uses the total from the existing audit fixture and preserves the full-log link', async () => {
  const activity = renderDashboard();
  expect(await activity.findByText('Showing 1 of 1 log')).toBeInTheDocument();
  const link = activity.getByRole('link', { name: /View All Logs/ });
  expect(link).toHaveAttribute('href', '/admin/audit-logs');
  fireEvent.click(link);
  expect(await screen.findByRole('heading', { name: 'Audit Log' })).toBeInTheDocument();
  expect(await screen.findByRole('cell', { name: 'review.created' })).toBeInTheDocument();
  const review = within(screen.getByRole('row', { name: /review\.created/ }));
  expect(await review.findByText('Alex Reyes')).toBeInTheDocument();
  expect(review.getByText('faculty')).toBeInTheDocument();
});

it('shows audit skeletons on a cold load and keeps audit rows visible during Refresh', async () => {
  const activity = renderDashboard();
  await activity.findByText('Showing 1 of 1 log');

  let release!: () => void;
  let response = new Promise<void>(resolve => { release = resolve; });
  server.use(http.get('*/rest/v1/audit_log_entries', async () => {
    await response;
    return HttpResponse.json([
      { id: 'audit-test', action: 'review.created', entity_type: 'review', actor_role: 'faculty', created_at: '2026-10-26T00:00:00Z' },
    ], { headers: { 'Content-Range': '0-0/1' } });
  }));
  fireEvent.click(activity.getByRole('link', { name: /View All Logs/ }));
  try {
    expect(await screen.findByText(/Loading audit entries/)).toBeInTheDocument();
    expect(screen.getByRole('table').querySelector('.skeleton-row')).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'review.created' })).not.toBeInTheDocument();
  } finally {
    release();
  }
  expect(await screen.findByRole('cell', { name: 'review.created' })).toBeInTheDocument();

  response = new Promise<void>(resolve => { release = resolve; });
  const refresh = screen.getByRole('button', { name: 'Refresh Audit Logs' });
  fireEvent.click(refresh);
  try {
    await waitFor(() => expect(refresh).toBeDisabled());
    expect(screen.getByRole('cell', { name: 'review.created' })).toBeInTheDocument();
    expect(screen.getByRole('table').querySelector('.skeleton-row')).not.toBeInTheDocument();
  } finally {
    release();
  }
  await waitFor(() => expect(refresh).toBeEnabled());
});

const specialAction = 'audit.*_%,():[]+"\\';
const auditFixtures = [
  ['review.created', 'review'],
  ['department.created', 'department'],
  ['faculty_profile.created', 'faculty_profile'],
  ['program.created', 'program'],
  ['custom.created', 'constructor'],
  ['record.updated', 'application'],
  ['record.approved', 'application'],
  ['record.rejected', 'application'],
  ['record.deleted', 'application'],
  ['record.opened', 'application'],
  ['record.closed', 'application'],
  [specialAction, 'review'],
].map(([action, entity_type], index) => ({
  id: String(index),
  actor_id: adminSession.profile!.id,
  actor_role: 'admin',
  action,
  entity_type,
  entity_id: String(index),
  metadata: { status: 'recorded' },
  created_at: new Date(Date.UTC(2026, 11, 7, 12, 0, -index)).toISOString(),
}));

it('shows profile names with recorded roles and batches visible actor lookups into one query', async () => {
  const adminId = adminSession.profile!.id;
  const facultyId = 'e48adc9e-1b79-4b92-9848-aa12b25d63d7';
  const expectedBatchFilter = `in.(${[adminId, facultyId].sort().join(',')})`;
  const entries = [
    { ...auditFixtures[0], actor_id: facultyId, actor_role: 'faculty' },
    auditFixtures[1],
    auditFixtures[2],
    { ...auditFixtures[3], actor_role: 'system' },
  ];
  let adminName = 'SPMIS Administrator';
  const lookup = vi.fn();
  server.use(
    auditLogHandler('*', entries),
    http.get('*/rest/v1/faculty_profiles', ({ request }) => {
      const idFilter = new URL(request.url).searchParams.get('id');
      lookup(idFilter);
      // The current profile roles differ from the recorded audit roles.
      if (idFilter === expectedBatchFilter) {
        return HttpResponse.json([
          { id: facultyId, full_name: 'Alex Reyes', role: 'admin' },
          { id: adminId, full_name: adminName, role: 'faculty', email: 'admin@example.edu' },
        ]);
      }
      return HttpResponse.json([]);
    }),
  );
  renderAdminRoutes('/admin/audit-logs');

  expect(screen.getByRole('columnheader', { name: 'Performed By' })).toBeInTheDocument();
  const review = within(await screen.findByRole('row', { name: /review\.created/ }));
  expect(await review.findByText('Alex Reyes')).toBeInTheDocument();
  expect(review.getByText('faculty')).toBeInTheDocument();
  for (const action of ['department.created', 'faculty_profile.created']) {
    const row = within(screen.getByRole('row', { name: new RegExp(action) }));
    expect(await row.findByText('SPMIS Administrator')).toBeInTheDocument();
    expect(row.getByText('admin')).toBeInTheDocument();
  }
  expect(screen.getByRole('cell', { name: 'System' })).toBeInTheDocument();
  expect(screen.queryByText('admin@example.edu')).not.toBeInTheDocument();
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(lookup).toHaveBeenCalledWith(expectedBatchFilter);

  adminName = 'Renamed Administrator';
  fireEvent.click(screen.getByRole('button', { name: 'Refresh Audit Logs' }));
  const department = within(screen.getByRole('row', { name: /department\.created/ }));
  expect(await department.findByText('Renamed Administrator')).toBeInTheDocument();
  expect(department.getByText('admin')).toBeInTheDocument();
  expect(lookup).toHaveBeenCalledTimes(2);
});

it('keeps the audit table usable while names load and falls back when the actor is missing or lookup fails', async () => {
  const failedId = adminSession.profile!.id;
  const absentId = 'b6f6d2fb-1536-4d80-8599-337eaa8ec3ac';
  let release!: () => void;
  const pendingLookup = new Promise<void>(resolve => { release = resolve; });
  server.use(
    http.get('*/rest/v1/audit_log_entries', () => HttpResponse.json([
      auditFixtures[0],
      { ...auditFixtures[1], actor_id: absentId },
      { ...auditFixtures[2], actor_id: null, actor_role: 'faculty' },
    ], { headers: { 'Content-Range': '0-2/3' } })),
    http.get('*/rest/v1/faculty_profiles', async ({ request }) => {
      const idFilter = new URL(request.url).searchParams.get('id');
      if (idFilter?.includes(failedId)) {
        await pendingLookup;
        return HttpResponse.json({ message: 'Profile lookup failed' }, { status: 503 });
      }
      return HttpResponse.json([]);
    }),
  );
  renderAdminRoutes('/admin/audit-logs');

  const failed = within(await screen.findByRole('row', { name: /review\.created/ }));
  try {
    expect(failed.getByText('Loading actor…')).toBeInTheDocument();
    const missingId = within(screen.getByRole('row', { name: /faculty_profile\.created/ }));
    expect(missingId.getByText('Actor unavailable')).toBeInTheDocument();
    expect(missingId.getByText('faculty')).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 1.*3 audit entries/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh Audit Logs' })).toBeEnabled();
  } finally {
    release();
  }
  expect(await failed.findByText('Actor unavailable')).toBeInTheDocument();
  expect(failed.getByText('admin')).toBeInTheDocument();
  const absent = within(screen.getByRole('row', { name: /department\.created/ }));
  expect(absent.getByText('Actor unavailable')).toBeInTheDocument();
  expect(absent.getByText('admin')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('debounces rapid audit log search input into a single filtered query', async () => {
  const seenFilters: (string | null)[] = [];
  server.use(
    http.get('*/rest/v1/audit_log_entries', ({ request }) => {
      const filter = new URL(request.url).searchParams.get('or');
      seenFilters.push(filter);
      return HttpResponse.json(
        filter ? [auditFixtures[2]] : auditFixtures.slice(0, 5),
        { headers: { 'Content-Range': filter ? '0-0/1' : '0-4/12' } },
      );
    }),
  );
  renderAdminRoutes('/admin/audit-logs');

  const input = screen.getByRole('searchbox', { name: 'Search by action or entity type' });
  expect(await screen.findByText(/Page 1 of 3.*12 audit entries/)).toBeInTheDocument();

  for (const partial of ['f', 'fa', 'fac', 'faculty_profile']) {
    fireEvent.change(input, { target: { value: partial } });
  }

  expect(await screen.findByText(/Page 1 of 1.*1 audit entry/)).toBeInTheDocument();
  expect(seenFilters).toEqual([null, '(action.imatch."faculty_profile",entity_type.imatch."faculty_profile")']);
});

it('searches the full audit log by action or entity type and paginates the filtered results', async () => {
  server.use(auditLogHandler('*', auditFixtures));
  renderAdminRoutes('/admin/audit-logs');

  const input = screen.getByRole('searchbox', { name: 'Search by action or entity type' });
  const next = screen.getByRole('button', { name: 'Next' });
  const rowsPerPage = screen.getByRole('combobox', { name: 'Rows per page' });
  expect(await screen.findByText(/Page 1 of 3.*12 audit entries/)).toBeInTheDocument();
  expect(screen.queryByRole('cell', { name: 'record.updated' })).not.toBeInTheDocument();
  fireEvent.change(rowsPerPage, { target: { value: '10' } });
  expect(await screen.findByText(/Page 1 of 2.*12 audit entries/)).toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'RECORD.UPDATED' } });
  expect(await screen.findByRole('cell', { name: 'record.updated' })).toBeInTheDocument();
  expect(await screen.findByText(/Page 1 of 1.*1 audit entry/)).toBeInTheDocument();
  expect(rowsPerPage).toHaveValue('5');

  fireEvent.change(input, { target: { value: 'application' } });
  expect(await screen.findByText(/Page 1 of 2.*6 audit entries/)).toBeInTheDocument();
  fireEvent.click(next);
  expect(await screen.findByText(/Page 2 of 2.*6 audit entries/)).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'record.closed' })).toBeInTheDocument();
  expect(next).toBeDisabled();

  fireEvent.change(input, { target: { value: specialAction } });
  expect(await screen.findByRole('cell', { name: specialAction })).toBeInTheDocument();
  expect(screen.getByText(/Page 1 of 1.*1 audit entry/)).toBeInTheDocument();

  fireEvent.change(input, { target: { value: 'record*' } });
  expect(await screen.findByText('No matching audit entries')).toBeInTheDocument();
  expect(screen.getByText('0 audit entries')).toBeInTheDocument();

  fireEvent.change(input, { target: { value: '' } });
  expect(await screen.findByText(/Page 1 of 3.*12 audit entries/)).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'review.created' })).toBeInTheDocument();
});

it('uses semantic entity badges and centers the metadata column', async () => {
  server.use(auditLogHandler('*', auditFixtures));
  renderAdminRoutes('/admin/audit-logs');

  expect(await screen.findByRole('heading', { name: 'Audit Log' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Event Metadata' })).toHaveClass('ui-table-heading-center');
  await screen.findByRole('cell', { name: 'review.created' });
  expect(screen.getByText('review', { exact: true })).toHaveClass('ui-badge--success');
  expect(screen.getByText('department', { exact: true })).toHaveClass('ui-badge--purple');
  expect(screen.getByText('faculty_profile', { exact: true })).toHaveClass('ui-badge--info');
  expect(screen.getByText('program', { exact: true })).toHaveClass('ui-badge--cyan');
  expect(screen.getByText('constructor', { exact: true })).toHaveClass('ui-badge--neutral');
});

it('keeps the Dashboard interactive while the audit worker is starting', async () => {
  let release!: () => void;
  vi.mocked(waitForAuditLogMock).mockReturnValue(new Promise<void>(resolve => { release = resolve; }));

  const activity = renderDashboard();
  expect(activity.getByRole('status')).toHaveTextContent('Loading audit events');
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /Requires review/ })).toHaveLength(4);
  expect(await screen.findByRole('table', { name: 'Pending approval applications' })).toBeInTheDocument();
  expect(screen.getByText('System Version 0.1.0')).toBeInTheDocument();

  const initialTheme = document.documentElement.dataset.theme;
  const toggle = screen.getByRole('button', { name: 'Toggle theme' });
  fireEvent.click(toggle);
  expect(document.documentElement.dataset.theme).not.toBe(initialTheme);
  fireEvent.click(toggle);
  expect(document.documentElement.dataset.theme).toBe(initialTheme);

  release();
  expect(await activity.findByText('Showing 1 of 1 log')).toBeInTheDocument();
});

it.each([
  [0, '*/0', 'Showing 0 of 0 logs'],
  [1, '0-0/1', 'Showing 1 of 1 log'],
  [1, '0-0/9', 'Showing 1 of 9 logs'],
  [3, '0-2/9', 'Showing 3 of 9 logs'],
  [1, null, 'Showing 1 log'],
  [1, '0-0/*', 'Showing 1 log'],
  [1, '0-19/73', 'Showing 1 log'],
  [3, '0-2/2', 'Showing 3 logs'],
])('shows the count for %i audit entries with Content-Range %s', async (rows, range, label) => {
  const auditRequest = vi.fn();
  server.use(http.get('*/rest/v1/audit_log_entries', async ({ request }) => {
    auditRequest(new URL(request.url).searchParams.get('limit'), request.headers.get('Prefer'));
    await delay(20);
    return HttpResponse.json(Array.from({ length: rows }, (_, id) => ({
      id: String(id),
      created_at: '2026-10-26T00:00:00Z',
      action: 'review.created',
      actor_role: 'faculty',
      entity_type: 'review',
    })), { headers: range ? { 'Content-Range': range } : {} });
  }));

  const activity = renderDashboard();
  expect(activity.getByRole('status')).toBeInTheDocument();
  expect(activity.queryByText(/^Showing/)).toBeNull();
  expect(await activity.findByText(label)).toBeInTheDocument();
  expect(activity.queryAllByRole('article')).toHaveLength(rows);
  if (rows === 0) expect(activity.getByText(/No recent audit events/)).toBeInTheDocument();
  expect(auditRequest).toHaveBeenCalledExactlyOnceWith('3', 'count=exact');
});
