// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { AdminStudentsPage } from './AdminStudentsPage';
import { AdminFacultyPage } from './AdminFacultyPage';
import { AdminTaxonomyManagementPage } from './AdminTaxonomyManagementPage';
import { AdminApprovalQueuePage } from './AdminApprovalQueuePage';
import { QueueModalHost } from '../../components/queue-modal/QueueModalHost';
import { SessionProvider, useSession, type FacultyProfile } from '../../context/SessionContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { queryKeys } from '../../hooks/queryKeys';
import { __resetMocks } from '../../mocks/handlers';
import { server } from '../../mocks/server';

const ADMIN_ID = 'b6f6d2fb-1536-4d80-8599-337eaa8ec3ab';
const CS_DEPARTMENT_ID = '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb';

function foreignKeyDeleteConflict() {
  return HttpResponse.json({
    code: '23503',
    message: 'update or delete on table "faculty_profiles" violates foreign key constraint "approval_queue_items_submitted_by_fkey" on table "approval_queue_items"',
    details: 'Key (id) is still referenced from table "approval_queue_items".',
    hint: null,
  }, { status: 409 });
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  __resetMocks();
});

function AdminBootstrapper({ children }: { children: ReactNode }) {
  const { profile, loading, syncProfile } = useSession();
  useEffect(() => {
    if (!loading && profile?.id !== ADMIN_ID) {
      const adminProfile: FacultyProfile = {
        id: ADMIN_ID,
        role: 'admin',
        status: 'active',
        email: 'admin@example.edu',
        full_name: 'SPMIS Administrator',
        department_id: CS_DEPARTMENT_ID,
        created_at: '2026-10-26T00:00:00.000Z',
        updated_at: '2026-10-26T00:00:00.000Z',
      };
      syncProfile(adminProfile);
    }
  }, [loading, profile, syncProfile]);

  if (loading || profile?.id !== ADMIN_ID) return null;
  return <>{children}</>;
}

function renderAdminPage(page: ReactNode, initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnMount: false },
      mutations: { retry: false },
    },
  });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <AdminBootstrapper>
          <ThemeProvider>
            <MemoryRouter initialEntries={[initialEntry]}>{page}</MemoryRouter>
          </ThemeProvider>
        </AdminBootstrapper>
      </SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

describe('Admin table loading', () => {
  it.each([
    { empty: false, visibleText: 'Juan' },
    { empty: true, visibleText: 'No students yet' },
  ])('keeps cached roster content on revisit and during refresh (empty: $empty)', async ({ empty, visibleText }) => {
    const user = userEvent.setup();
    const endpoint = '*/rest/v1/rpc/search_students';
    if (empty) {
      server.use(http.get(endpoint, () => HttpResponse.json([], { headers: { 'Content-Range': '*/0' } })));
    }
    const { queryClient, container } = renderAdminPage(
      <>
        <Link to="/admin/students">Open roster</Link>
        <Link to="/admin/other">Leave roster</Link>
        <Routes>
          <Route path="/admin/students" element={<AdminStudentsPage />} />
          <Route path="/admin/other" element={<h1>Other page</h1>} />
        </Routes>
      </>,
      '/admin/students',
    );

    expect(await screen.findByText(visibleText)).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Leave roster' }));
    expect(screen.queryByText(visibleText)).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Open roster' }));
    expect(screen.getByText(visibleText)).toBeVisible();
    expect(container.querySelector('.skeleton-row')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Leave roster' }));

    let finishRefresh!: () => void;
    const response = new Promise<void>(resolve => { finishRefresh = resolve; });
    server.use(http.get(endpoint, async () => {
      await response;
      return HttpResponse.json([], { headers: { 'Content-Range': '*/0' } });
    }));
    let refresh!: Promise<void>;
    act(() => {
      refresh = queryClient.invalidateQueries({ queryKey: [queryKeys.searchStudents()[0]], refetchType: 'all' });
    });
    try {
      await user.click(screen.getByRole('link', { name: 'Open roster' }));
      expect(screen.getByText(visibleText)).toBeVisible();
      expect(container.querySelector('.skeleton-row')).not.toBeInTheDocument();
    } finally {
      finishRefresh();
      await act(async () => { await refresh; });
    }
    expect(await screen.findByText('No students yet')).toBeVisible();
  });

  it.each([false, true])('keeps queue rows visible and decisions disabled during refresh (modal: %s)', async isModal => {
    const { container, queryClient } = isModal
      ? renderAdminPage(<QueueModalHost />, '/admin/faculty?queue=faculty')
      : renderAdminPage(<AdminApprovalQueuePage />, '/admin/applications');
    const applicant = 'Example Faculty Applicant Two';
    expect(await screen.findByText(applicant)).toBeVisible();
    const selection = screen.getByRole('checkbox', { name: `Select application: ${applicant}` });
    expect(selection).toBeEnabled();
    await userEvent.click(selection);
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toBeEnabled();

    let finishRefresh!: () => void;
    const response = new Promise<void>(resolve => { finishRefresh = resolve; });
    server.use(http.get('*/rest/v1/approval_queue_items', async () => {
      await response;
      return HttpResponse.json([]);
    }));
    let refresh!: Promise<void>;
    act(() => {
      refresh = queryClient.invalidateQueries({ queryKey: [queryKeys.approvalQueueItems()[0]] });
    });
    try {
      await waitFor(() => expect(approve).toBeDisabled());
      expect(selection).toBeDisabled();
      expect(screen.getByText(applicant)).toBeVisible();
      expect(container.querySelector('.skeleton-row')).not.toBeInTheDocument();
    } finally {
      finishRefresh();
      await act(async () => { await refresh; });
    }
    expect(await screen.findByText('No pending faculty applications')).toBeVisible();
  });
});

describe('Admin roster footers', () => {
  it('shows the M1 version label without legal links on the Student Roster', async () => {
    const { container } = renderAdminPage(<AdminStudentsPage />, '/admin/students');
    await screen.findByText('System Version 0.1.0');
    const footer = within(container.querySelector('footer')!);
    expect(footer.getByText('© 2026 Admin Portal. All rights reserved.')).toBeVisible();
    expect(footer.getByText('System Version 0.1.0')).toBeVisible();
    expect(footer.queryByRole('navigation', { name: 'Footer navigation' })).not.toBeInTheDocument();
  });

  it('shows the M1 version label without legal links on the Faculty Roster', async () => {
    const { container } = renderAdminPage(<AdminFacultyPage />, '/admin/faculty');
    await screen.findByText('System Version 0.1.0');
    const footer = within(container.querySelector('footer')!);
    expect(footer.getByText('© 2026 Admin Portal. All rights reserved.')).toBeVisible();
    expect(footer.getByText('System Version 0.1.0')).toBeVisible();
    expect(footer.queryByRole('navigation', { name: 'Footer navigation' })).not.toBeInTheDocument();
  });
});

describe('AdminStudentsPage delete flow (v1.1.0)', () => {
  it('deletes an unreferenced student and refreshes the roster', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminStudentsPage />, '/admin/students');

    const juanCell = await screen.findByText('Juan');
    const juanRow = juanCell.closest('[role="row"]');
    expect(juanRow).not.toBeNull();

    await user.click(within(juanRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Student Removed Successfully')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Juan')).not.toBeInTheDocument();
    });
  });

  it('keeps the confirmation modal open and shows inline error on 409 conflict', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete('*/rest/v1/student_profiles', () => foreignKeyDeleteConflict()),
    );
    renderAdminPage(<AdminStudentsPage />, '/admin/students');

    const mariaCell = await screen.findByText('Maria');
    const mariaRow = mariaCell.closest('[role="row"]');
    expect(mariaRow).not.toBeNull();

    await user.click(within(mariaRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/Cannot remove this student because it is still referenced by other records/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Remove or reassign related records/i)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).queryByText(/approval_queue_items_submitted_by_fkey/i)).not.toBeInTheDocument();
  });

  it('keeps the modal open and shows an error if DELETE returns 204 without removing the student', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete('*/rest/v1/student_profiles', () => new HttpResponse(null, { status: 204 })),
    );
    renderAdminPage(<AdminStudentsPage />, '/admin/students');

    const juanCell = await screen.findByText('Juan');
    const juanRow = juanCell.closest('[role="row"]');
    expect(juanRow).not.toBeNull();

    await user.click(within(juanRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/The student record could not be removed/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Student Removed Successfully')).not.toBeInTheDocument();
  });
});

describe('AdminFacultyPage create and delete flows (v1.1.0)', () => {
  it('invites a new faculty member via faculty-invitations as pending and refreshes the roster', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');

    expect(await screen.findByText('Alex Reyes')).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Pending Faculty/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add Faculty' }));
    const fullNameInput = await screen.findByLabelText('Full Name');
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).queryByLabelText('Role')).not.toBeInTheDocument();
    await user.type(fullNameInput, 'Dr. Jane Doe');
    await user.type(within(dialog).getByLabelText('Email Address'), 'Jane.Doe@Example.Edu');
    await user.selectOptions(within(dialog).getByLabelText('Department'), CS_DEPARTMENT_ID);

    await user.click(within(dialog).getByRole('button', { name: 'Send Invitation' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Faculty Invited — Pending Approval/)).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Dr\. Jane Doe/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Open faculty applications queue/i }));
    const queueDialog = await screen.findByRole('dialog');
    expect(await within(queueDialog).findByText('Dr. Jane Doe')).toBeInTheDocument();
    expect(within(queueDialog).getByText('jane.doe@example.edu')).toBeInTheDocument();
  });

  it.each([
    ['ratelimit@example.edu', /temporarily rate limited/i],
    ['authfail@example.edu', /could not be completed by the Auth service/i],
  ])('shows a friendly inline error for %s and keeps the dialog open', async (email, message) => {
    const user = userEvent.setup();
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');
    expect(await screen.findByText('Alex Reyes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Faculty' }));
    const fullNameInput = await screen.findByLabelText('Full Name');
    const dialog = screen.getByRole('dialog');
    await user.type(fullNameInput, 'Invite Error');
    await user.type(within(dialog).getByLabelText('Email Address'), email);
    await user.selectOptions(within(dialog).getByLabelText('Department'), CS_DEPARTMENT_ID);
    await user.click(within(dialog).getByRole('button', { name: 'Send Invitation' }));
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Full Name')).toHaveValue('Invite Error');
  });

  it('shows inline 409 error and preserves inputs on duplicate faculty email', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');

    expect(await screen.findByText('Alex Reyes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add Faculty' }));
    const fullNameInput = await screen.findByLabelText('Full Name');
    const dialog = screen.getByRole('dialog');

    await user.type(fullNameInput, 'Duplicate Alex');
    await user.type(within(dialog).getByLabelText('Email Address'), 'alex.reyes@example.edu');
    await user.selectOptions(within(dialog).getByLabelText('Department'), CS_DEPARTMENT_ID);
    await user.click(within(dialog).getByRole('button', { name: 'Send Invitation' }));

    expect(
      await within(dialog).findByText(/An account or invitation already exists for this email address/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Full Name')).toHaveValue('Duplicate Alex');
  });

  it('prevents self-deletion for the signed-in admin account', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');

    const adminRow = await waitFor(() => {
      const row = screen
        .getAllByText('SPMIS Administrator')
        .map((cell) => cell.closest('[role="row"]'))
        .find((r): r is HTMLElement => r !== null);
      expect(row).toBeDefined();
      return row!;
    });

    await user.click(within(adminRow).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/You cannot remove your own active administrator account/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('deletes an unreferenced faculty member and shows inline 409 for one with reviews', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');

    const unreferencedCell = await screen.findByText('Unreferenced Faculty');
    const unreferencedRow = unreferencedCell.closest('[role="row"]');
    expect(unreferencedRow).not.toBeNull();

    await user.click(within(unreferencedRow as HTMLElement).getByRole('button', { name: 'Remove' }));
    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Faculty Removed Successfully')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Unreferenced Faculty')).not.toBeInTheDocument();
    });

    const alexCell = await screen.findByText('Alex Reyes');
    const alexRow = alexCell.closest('[role="row"]');
    expect(alexRow).not.toBeNull();

    await user.click(within(alexRow as HTMLElement).getByRole('button', { name: 'Remove' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/Cannot remove this faculty because it is still referenced by other records/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Remove or reassign related records/i)).toBeInTheDocument();
    expect(within(dialog).queryByText(/approval_queue_items_submitted_by_fkey/i)).not.toBeInTheDocument();
  });

  it('shows a friendly inline error for a raw faculty submitter foreign-key conflict', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');

    const unreferencedCell = await screen.findByText('Unreferenced Faculty');
    const unreferencedRow = unreferencedCell.closest('[role="row"]');
    expect(unreferencedRow).not.toBeNull();
    await user.click(within(unreferencedRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    server.use(
      http.delete('*/rest/v1/faculty_profiles', () => foreignKeyDeleteConflict()),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/Cannot remove this faculty because it is still referenced by other records/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Remove or reassign related records/i)).toBeInTheDocument();
    expect(within(dialog).queryByText(/approval_queue_items_submitted_by_fkey/i)).not.toBeInTheDocument();
  });

  it('keeps the modal open and shows an error if DELETE returns 204 without removing the faculty', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete('*/rest/v1/faculty_profiles', () => new HttpResponse(null, { status: 204 })),
    );
    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');

    const unreferencedCell = await screen.findByText('Unreferenced Faculty');
    const unreferencedRow = unreferencedCell.closest('[role="row"]');
    expect(unreferencedRow).not.toBeNull();

    await user.click(within(unreferencedRow as HTMLElement).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/The faculty record could not be removed/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Faculty Removed Successfully')).not.toBeInTheDocument();
  });

  it('restricts Faculty creation department choices to approved departments and handles empty approved lists', async () => {
    const user = userEvent.setup();
    const mixedDepartments = [
      { id: CS_DEPARTMENT_ID, name: 'Computer Science', status: 'approved', proposed_by: null, created_at: '2026-10-26T00:00:00.000Z', updated_at: '2026-10-26T00:00:00.000Z' },
      { id: '11111111-1111-4111-8111-111111111112', name: 'Pending Robotics', status: 'pending', proposed_by: null, created_at: '2026-10-26T00:00:00.000Z', updated_at: '2026-10-26T00:00:00.000Z' },
      { id: '11111111-1111-4111-8111-111111111113', name: 'Rejected Alchemy', status: 'rejected', proposed_by: null, created_at: '2026-10-26T00:00:00.000Z', updated_at: '2026-10-26T00:00:00.000Z' },
    ];
    server.use(
      http.get('*/rest/v1/departments', ({ request }) => {
        const statusFilter = new URL(request.url).searchParams.get('status');
        return HttpResponse.json(
          statusFilter === 'eq.approved'
            ? mixedDepartments.filter((department) => department.status === 'approved')
            : mixedDepartments,
        );
      }),
    );

    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');
    expect(await screen.findByText('Alex Reyes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add Faculty' }));
    const deptSelect = await screen.findByLabelText('Department');
    const dialog = screen.getByRole('dialog');
    expect(within(deptSelect).getByRole('option', { name: 'Computer Science' })).toBeInTheDocument();
    expect(within(deptSelect).queryByRole('option', { name: 'Pending Robotics' })).not.toBeInTheDocument();
    expect(within(deptSelect).queryByRole('option', { name: 'Rejected Alchemy' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    cleanup();

    server.use(
      http.get('*/rest/v1/departments', ({ request }) => {
        const statusFilter = new URL(request.url).searchParams.get('status');
        return HttpResponse.json(
          statusFilter === 'eq.approved'
            ? []
            : mixedDepartments.filter((department) => department.status !== 'approved'),
        );
      }),
    );

    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');
    expect(await screen.findByText('Alex Reyes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add Faculty' }));
    const emptyDialog = await screen.findByRole('dialog');
    expect(
      await within(emptyDialog).findByText(/No approved departments available/i),
    ).toBeInTheDocument();
    expect(within(emptyDialog).getByRole('button', { name: 'Send Invitation' })).toBeDisabled();
  });
});

describe('AdminTaxonomyManagementPage delete flow (#249)', () => {
  it('deletes a department and refreshes the list when removal is verified', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminTaxonomyManagementPage mode="departments" />, '/admin/departments');

    const mathCell = await screen.findByText('Mathematics');
    const mathRow = mathCell.closest('[role="row"]');
    expect(mathRow).not.toBeNull();

    await user.click(within(mathRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Department Removed Successfully')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Mathematics')).not.toBeInTheDocument();
    });
  });

  it('keeps the modal open and shows an inline error if department DELETE returns 204 without removing the row', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete('*/rest/v1/departments', () => new HttpResponse(null, { status: 204 })),
    );
    renderAdminPage(<AdminTaxonomyManagementPage mode="departments" />, '/admin/departments');

    const mathCell = await screen.findByText('Mathematics');
    const mathRow = mathCell.closest('[role="row"]');
    expect(mathRow).not.toBeNull();

    await user.click(within(mathRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/The department record could not be removed/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Department Removed Successfully')).not.toBeInTheDocument();
  });

  it('shows a friendly inline error for a referenced department', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminTaxonomyManagementPage mode="departments" />, '/admin/departments');

    const mathCell = await screen.findByText('Mathematics');
    const mathRow = mathCell.closest('[role="row"]');
    expect(mathRow).not.toBeNull();
    await user.click(within(mathRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    server.use(http.delete('*/rest/v1/departments', () => foreignKeyDeleteConflict()));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/Cannot remove this department because it is still referenced by other records/i),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/approval_queue_items_submitted_by_fkey/i)).not.toBeInTheDocument();
  });

  it('deletes a program and refreshes the list when removal is verified', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminTaxonomyManagementPage mode="programs" />, '/admin/programs');

    const mathProgramCell = await screen.findByText('Bachelor of Science in Mathematics');
    const mathProgramRow = mathProgramCell.closest('[role="row"]');
    expect(mathProgramRow).not.toBeNull();

    await user.click(within(mathProgramRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Program Removed Successfully')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Bachelor of Science in Mathematics')).not.toBeInTheDocument();
    });
  });

  it('keeps the modal open and shows an inline error if program DELETE returns 204 without removing the row', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete('*/rest/v1/programs', () => new HttpResponse(null, { status: 204 })),
    );
    renderAdminPage(<AdminTaxonomyManagementPage mode="programs" />, '/admin/programs');

    const mathProgramCell = await screen.findByText('Bachelor of Science in Mathematics');
    const mathProgramRow = mathProgramCell.closest('[role="row"]');
    expect(mathProgramRow).not.toBeNull();

    await user.click(within(mathProgramRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/The program record could not be removed/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Program Removed Successfully')).not.toBeInTheDocument();
  });

  it('shows a friendly inline error for a referenced program', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminTaxonomyManagementPage mode="programs" />, '/admin/programs');

    const programCell = await screen.findByText('Bachelor of Science in Mathematics');
    const programRow = programCell.closest('[role="row"]');
    expect(programRow).not.toBeNull();
    await user.click(within(programRow as HTMLElement).getByRole('button', { name: 'Remove' }));

    const dialog = await screen.findByRole('dialog');
    server.use(http.delete('*/rest/v1/programs', () => foreignKeyDeleteConflict()));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(
      await within(dialog).findByText(/Cannot remove this program because it is still referenced by other records/i),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/approval_queue_items_submitted_by_fkey/i)).not.toBeInTheDocument();
  });
});

describe('AdminFacultyPage edit email normalization', () => {
  const mathematicsDepartmentId = '98a12d0b-73c2-4e02-b7c9-aebc20e823de';

  async function openFacultyEditor() {
    const user = userEvent.setup();
    let faculty: FacultyProfile = {
      id: 'e48adc9e-1b79-4b92-9848-aa12b25d63d7',
      email: 'Test.User@example.com',
      full_name: 'Alex Reyes',
      department_id: CS_DEPARTMENT_ID,
      role: 'faculty',
      status: 'active',
      created_at: '2026-10-26T00:00:00.000Z',
      updated_at: '2026-10-26T00:00:00.000Z',
    };
    const patches: unknown[] = [];

    server.use(
      http.get('*/rest/v1/faculty_profiles', () =>
        HttpResponse.json([faculty], { headers: { 'Content-Range': '0-0/1' } }),
      ),
      http.patch('*/rest/v1/faculty_profiles', async ({ request }) => {
        const body = (await request.json()) as Partial<FacultyProfile>;
        patches.push(body);
        faculty = { ...faculty, ...body };
        return HttpResponse.json([faculty]);
      }),
    );

    renderAdminPage(<AdminFacultyPage />, '/admin/faculty');
    const row = await screen.findByRole('row', { name: /Alex Reyes/ });
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    const email = await screen.findByLabelText('Email Address');
    expect(email).toHaveValue('Test.User@example.com');
    const dialog = within(screen.getByRole('dialog'));
    const submit = () => user.click(dialog.getByRole('button', { name: 'Update' }));

    return { user, dialog, email, patches, submit };
  }

  it('sends only the name for a name-only edit with a mixed-case stored email', async () => {
    const { user, dialog, patches, submit } = await openFacultyEditor();
    const name = dialog.getByLabelText('Full Name');
    await user.clear(name);
    await user.type(name, 'Updated Faculty Name');
    await submit();

    await screen.findByText('Faculty Updated Successfully');
    expect(patches).toStrictEqual([{ full_name: 'Updated Faculty Name' }]);
  });

  it.each(['another.user@example.com', '  Another.User@Example.com  '])(
    'sends only the normalized email for a genuine edit to %j',
    async (value) => {
      const { user, email, patches, submit } = await openFacultyEditor();
      await user.clear(email);
      await user.type(email, value);
      await submit();

      await screen.findByText('Faculty Updated Successfully');
      expect(patches).toStrictEqual([{ email: 'another.user@example.com' }]);
      expect(await screen.findByText('another.user@example.com')).toBeInTheDocument();
    },
  );

  it.each(['test.user@example.com', '  test.user@example.com  '])(
    'shows no-changes feedback without a PATCH for equivalent email %j',
    async (value) => {
      const { user, dialog, email, patches, submit } = await openFacultyEditor();
      await user.clear(email);
      await user.type(email, value);
      await submit();

      expect(await dialog.findByText('Please enter a new, distinct value before updating.')).toBeInTheDocument();
      expect(patches).toStrictEqual([]);
    },
  );

  it('shows no-changes feedback without a PATCH when no field is edited', async () => {
    const { dialog, patches, submit } = await openFacultyEditor();
    await submit();

    expect(await dialog.findByText('Please enter a new, distinct value before updating.')).toBeInTheDocument();
    expect(patches).toStrictEqual([]);
  });

  it('sends only the department for a department-only edit', async () => {
    const { user, dialog, patches, submit } = await openFacultyEditor();
    await user.selectOptions(dialog.getByLabelText('Department'), mathematicsDepartmentId);
    await submit();

    await screen.findByText('Faculty Updated Successfully');
    expect(patches).toStrictEqual([{ department_id: mathematicsDepartmentId }]);
  });

  it('sends only the role for a role-only edit', async () => {
    const { user, dialog, patches, submit } = await openFacultyEditor();
    await user.selectOptions(dialog.getByLabelText('Role'), 'admin');
    await submit();

    await screen.findByText('Faculty Updated Successfully');
    expect(patches).toStrictEqual([{ role: 'admin' }]);
  });
});
