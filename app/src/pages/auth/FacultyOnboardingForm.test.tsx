// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import type { Session } from '@supabase/supabase-js';
import PendingVerificationPage from './PendingVerificationPage';
import { SessionContext, type FacultyProfile, type SessionContextValue } from '../../context/SessionContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { __resetMocks } from '../../mocks/handlers';
import { server } from '../../mocks/server';

const CS_DEPARTMENT_ID = '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb';
const session = { access_token: 'token', user: { id: 'u1', user_metadata: { full_name: 'Google Applicant' } } } as unknown as Session;

afterEach(() => cleanup());
beforeEach(() => __resetMocks());

function Harness({
  initialSession = session,
  initialProfile = null,
  children,
}: {
  initialSession?: Session | null;
  initialProfile?: FacultyProfile | null;
  children: ReactNode;
}) {
  const [profile, setProfile] = useState<FacultyProfile | null>(initialProfile);
  const value: SessionContextValue = {
    session: initialSession, profile, role: profile?.role ?? null, status: profile?.status ?? null, loading: false, error: null,
    mockRole: null, setMockRole: () => undefined, syncProfile: setProfile,
    refreshProfile: async () => profile, signOut: async () => undefined,
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function renderPage(
  initialProfile: FacultyProfile | null = null,
  initialEntry = '/pending-verification',
  initialSession: Session | null = session,
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness initialSession={initialSession} initialProfile={initialProfile}>
        <ThemeProvider>
          <MemoryRouter initialEntries={[initialEntry]}><PendingVerificationPage /></MemoryRouter>
        </ThemeProvider>
      </Harness>
    </QueryClientProvider>,
  );
}

it('uses the saved theme and can switch it on the pending verification screen', async () => {
  const user = userEvent.setup();
  localStorage.setItem('spmis-theme', 'light');
  try {
    renderPage(null, '/pending-verification?source=signup', null);
    const toggle = screen.getByRole('button', { name: 'Light Mode, switch to Dark Mode' });
    expect(toggle).toBeVisible();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.click(toggle);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('heading', { name: 'Account Pending Verification' })).toBeVisible();
  } finally {
    localStorage.removeItem('spmis-theme');
    localStorage.removeItem('theme');
  }
});

describe('Google OAuth faculty onboarding', () => {
  it('submits the registration and transitions to the pending verification screen', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'POST' && request.url.includes('/functions/v1/faculty-onboarding')) body = await request.clone().json();
    });
    renderPage();
    expect(screen.getByRole('heading', { name: 'Complete Faculty Registration' })).toBeInTheDocument();
    expect(screen.getByLabelText('Full Name')).toHaveValue('Google Applicant');
    await screen.findByRole('option', { name: 'Computer Science' });
    await user.selectOptions(screen.getByLabelText('Department'), CS_DEPARTMENT_ID);
    await user.click(screen.getByRole('button', { name: 'Submit Registration' }));
    expect(await screen.findByRole('heading', { name: 'Account Pending Verification' })).toBeInTheDocument();
    expect(body).toEqual({ full_name: 'Google Applicant', department_id: CS_DEPARTMENT_ID });
    server.events.removeAllListeners();
  });

  it('keeps showing pending verification for an existing pending profile', () => {
    renderPage({
      id: 'p1', email: 'a@example.test', full_name: 'A', department_id: CS_DEPARTMENT_ID, role: 'faculty',
      status: 'pending', created_at: '2026-11-27T00:00:00Z', updated_at: '2026-11-27T00:00:00Z',
    });
    expect(screen.getByRole('heading', { name: 'Account Pending Verification' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit Registration' })).not.toBeInTheDocument();
  });

  it('shows a client-side validation error for a blank name', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('option', { name: 'Computer Science' });
    await user.clear(screen.getByLabelText('Full Name'));
    await user.click(screen.getByRole('button', { name: 'Submit Registration' }));
    expect(await screen.findByText('Enter your full name.')).toBeInTheDocument();
  });

  it.each([
    [409, 'CONFLICT', /already exists for this account/i],
    [422, 'VALIDATION_ERROR', /The faculty name or department is invalid/i],
  ])('shows the %s server error inline and preserves input', async (status, code, message) => {
    server.use(http.post('*/functions/v1/faculty-onboarding', () => HttpResponse.json(
      { code, message: 'The faculty name or department is invalid.', details: null, hint: null }, { status })));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('option', { name: 'Computer Science' });
    await user.selectOptions(screen.getByLabelText('Department'), CS_DEPARTMENT_ID);
    await user.click(screen.getByRole('button', { name: 'Submit Registration' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Full Name')).toHaveValue('Google Applicant');
  });

  it('renders FacultyOnboardingForm when Google OAuth redirects to /pending-verification?source=signup with session && !profile (#248)', async () => {
    renderPage(null, '/pending-verification?source=signup', session);
    expect(screen.getByRole('heading', { name: 'Complete Faculty Registration' })).toBeInTheDocument();
    expect(screen.getByLabelText('Full Name')).toHaveValue('Google Applicant');
    expect(await screen.findByRole('option', { name: 'Computer Science' })).toBeInTheDocument();
  });

  it('shows the email verification prompt on /pending-verification?source=signup only when there is no active session (#248)', () => {
    renderPage(null, '/pending-verification?source=signup', null);
    expect(screen.getByRole('heading', { name: 'Account Pending Verification' })).toBeInTheDocument();
    expect(
      screen.getByText(/Verify your email address to continue with account review/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Complete Faculty Registration' })).not.toBeInTheDocument();
  });
});
