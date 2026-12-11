// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useEffect, type ReactNode } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../../mocks/server';
import { FacultyStudentsPage } from './FacultyStudentsPage';
import {
  SessionProvider,
  useSession,
  type FacultyProfile,
} from '../../context/SessionContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { __resetMocks } from '../../mocks/handlers';

afterEach(() => {
  cleanup();
});

function ProfileBootstrapper({
  profile,
  children,
}: {
  profile: FacultyProfile;
  children: ReactNode;
}) {
  const { profile: currentProfile, loading, syncProfile } = useSession();
  useEffect(() => {
    if (
      !loading &&
      (!currentProfile ||
        currentProfile.id !== profile.id ||
        currentProfile.role !== profile.role ||
        currentProfile.status !== profile.status)
    ) {
      syncProfile(profile);
    }
  }, [currentProfile, loading, profile, syncProfile]);

  if (loading || !currentProfile || currentProfile.id !== profile.id) {
    return null;
  }

  return <>{children}</>;
}

function renderStudentsPage(
  role: 'faculty' | 'admin' = 'faculty',
  status: 'active' | 'pending' = 'active'
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  const profile: FacultyProfile = {
    id: 'e48adc9e-1b79-4b92-9848-aa12b25d63d7',
    role,
    status,
    email: 'faculty.test@example.edu',
    full_name: 'Alex Morgan',
    department_id: '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  return render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ProfileBootstrapper profile={profile}>
          <ThemeProvider>
            <MemoryRouter initialEntries={['/faculty/students']}>
              <FacultyStudentsPage />
            </MemoryRouter>
          </ThemeProvider>
        </ProfileBootstrapper>
      </SessionProvider>
    </QueryClientProvider>
  );
}

describe('FacultyStudentsPage (#156 & #188)', () => {
  beforeEach(() => {
    __resetMocks();
  });

  it('renders Students layout, filters, short program name, colored tags, Write review action, and pagination footer for active faculty', async () => {
    renderStudentsPage('faculty', 'active');

    expect(
      await screen.findByRole('heading', { name: /^Students$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Browse students and search the text of active reviews\./i)
    ).toBeInTheDocument();

    expect(
      screen.getByPlaceholderText(/Search by student name or keyword/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Filter by department/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Filter by review tag/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Filter by faculty contributor/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clear filters/i })).toBeInTheDocument();

    // Verify initial student list loads with short program name, colored tag pills, and Write review link
    expect(await screen.findByText('Maria Santos')).toBeInTheDocument();
    expect(screen.getAllByText('BS Computer Science').length).toBeGreaterThan(0);
    expect(screen.getByText('No active reviews')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Write review/i }).length).toBeGreaterThan(0);

    // Verify pagination footer
    expect(screen.getByRole('combobox', { name: /Rows per page/i })).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 1 · 2 entries/i)).toBeInTheDocument();
    expect(screen.getByText(/System Version 0\.1\.0/i)).toBeInTheDocument();
  });

  it('pre-fills student edit proposals, blocks unchanged values, and submits the target student ID', async () => {
    const user = userEvent.setup();
    let submitted: unknown;
    server.use(http.post('*/rest/v1/approval_queue_items', async ({ request }) => {
      submitted = await request.json();
      return HttpResponse.json([{ type: 'student_registration', status: 'pending' }], { status: 201 });
    }));
    renderStudentsPage('faculty', 'active');

    const mariaRow = (await screen.findByText('Maria Santos')).closest('tr');
    expect(mariaRow).not.toBeNull();
    await user.click(within(mariaRow!).getByRole('button', { name: /Apply to edit/i }));
    const studentIdField = screen.getByLabelText(/Student ID number/i);
    const firstNameField = screen.getByLabelText(/First name/i);
    expect(studentIdField).toHaveValue('27-1-12345');
    expect(firstNameField).toHaveValue('Maria');

    await user.click(await screen.findByText('Submit application'));
    expect(await screen.findByText(/Change at least one field/i)).toBeInTheDocument();
    expect(submitted).toBeUndefined();

    await user.clear(firstNameField);
    await user.type(firstNameField, 'Maria Elena');
    await user.click(await screen.findByText('Submit application'));
    await waitFor(() => expect(submitted).toMatchObject({
      type: 'student_registration',
      payload: { student_id: '45b54332-e470-4c21-a839-7428c4f6bf42', student_id_number: '27-1-12345', first_name: 'Maria Elena' },
    }));
  });

  it('blocks pending faculty from review mining tools with access alert', async () => {
    renderStudentsPage('faculty', 'pending');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Search by student name or keyword/i)).not.toBeInTheDocument();
  });

  it('blocks admin users from faculty review mining tools', async () => {
    renderStudentsPage('admin', 'active');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Search by student name or keyword/i)).not.toBeInTheDocument();
  });

  it('filters students by keyword query and preserves results', async () => {
    const user = userEvent.setup();
    renderStudentsPage('faculty', 'active');

    expect(await screen.findByText('Maria Santos')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search by student name or keyword/i);
    await user.type(searchInput, 'Maria');

    await waitFor(() => {
      expect(screen.getByText('Maria Santos')).toBeInTheDocument();
      expect(screen.queryByText('Juan Dela Cruz')).not.toBeInTheDocument();
    });
  });

  it('renders accessible .ui-empty-state on non-matching query with one-click filter reset', async () => {
    const user = userEvent.setup();
    renderStudentsPage('faculty', 'active');

    expect(await screen.findByText('Maria Santos')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search by student name or keyword/i);
    await user.type(searchInput, 'NonExistentStudentXYZ999');

    // Accessible .ui-empty-state should render
    const emptyHeading = await screen.findByText(/No matching students/i);
    const emptyState = emptyHeading.closest('.ui-empty-state');
    expect(emptyState).toBeInTheDocument();
    expect(emptyState).toHaveAttribute('role', 'status');

    // One-click reset action
    const resetButtons = screen.getAllByRole('button', { name: /Clear filters/i });
    await user.click(resetButtons[resetButtons.length - 1]);

    // After reset, input is cleared and students re-appear
    expect(searchInput).toHaveValue('');
    expect(await screen.findByText('Maria Santos')).toBeInTheDocument();
  });

  it('filters students by review tag dropdown', async () => {
    const user = userEvent.setup();
    renderStudentsPage('faculty', 'active');

    expect(await screen.findByText('Maria Santos')).toBeInTheDocument();

    const tagSelect = screen.getByRole('combobox', { name: /Filter by review tag/i });

    // Wait for tag suggestions to populate
    await waitFor(() => {
      expect(within(tagSelect).getByRole('option', { name: /^research$/i })).toBeInTheDocument();
    });

    await user.selectOptions(tagSelect, 'research');

    await waitFor(() => {
      expect(screen.getByText('Maria Santos')).toBeInTheDocument();
      expect(screen.queryByText('Juan Dela Cruz')).not.toBeInTheDocument();
    });
  });

  it('shows "No review tags" for untagged active reviews and "No active reviews" when a student has 0 active reviews (#320)', async () => {
    server.use(
      http.get('*/rest/v1/rpc/search_students', () =>
        HttpResponse.json(
          [
            {
              id: '11111111-1111-4111-8111-111111111111',
              student_id_number: '27-1-11111',
              first_name: 'Sienna',
              middle_name: null,
              last_name: 'Spiro',
              program_id: '8ef76d5f-e6b2-49aa-a627-171dee1b8b65',
              program_name: 'Bachelor of Science in Computer Science',
              registration_source: 'admin_direct',
              visible_review_tags: [],
              has_active_reviews: true,
              created_at: '2026-01-01T00:00:00Z',
              updated_at: '2026-01-01T00:00:00Z',
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              student_id_number: '27-1-22222',
              first_name: 'Juan',
              middle_name: null,
              last_name: 'Dela Cruz',
              program_id: '8ef76d5f-e6b2-49aa-a627-171dee1b8b65',
              program_name: 'Bachelor of Science in Computer Science',
              registration_source: 'faculty_applied',
              visible_review_tags: [],
              has_active_reviews: false,
              created_at: '2026-01-01T00:00:00Z',
              updated_at: '2026-01-01T00:00:00Z',
            },
          ],
          { headers: { 'Content-Range': '0-1/2' } },
        ),
      ),
    );

    renderStudentsPage('faculty', 'active');

    const activeUntaggedRow = (await screen.findByText('Sienna Spiro')).closest('tr');
    expect(activeUntaggedRow).not.toBeNull();
    expect(within(activeUntaggedRow!).getByText('No review tags')).toBeInTheDocument();

    const noReviewsRow = screen.getByText('Juan Dela Cruz').closest('tr');
    expect(noReviewsRow).not.toBeNull();
    expect(within(noReviewsRow!).getByText('No active reviews')).toBeInTheDocument();
  });
});
