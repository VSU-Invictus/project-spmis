// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  SessionContext,
  type SessionContextValue,
} from '../src/context/SessionContext';

import {
  clearPasswordRecoveryPending,
  isPasswordRecoverySession,
  markPasswordRecoveryPending,
} from '../src/lib/supabase';

vi.mock('react-dom/client', () => ({
  createRoot: () => ({
    render: vi.fn(),
  }),
}));

let RequireAuth: typeof import('../src/main').RequireAuth;
let RequireRole: typeof import('../src/main').RequireRole;
let RootLayout: typeof import('../src/main').RootLayout;

beforeAll(async () => {
  Object.defineProperty(window, 'scrollTo', {
    value: vi.fn(),
    writable: true,
  });

  const main = await import('../src/main');
  RequireAuth = main.RequireAuth;
  RequireRole = main.RequireRole;
  RootLayout = main.RootLayout;
});

afterEach(() => {
  cleanup();
  clearPasswordRecoveryPending();
});

const facultyProfile = {
  id: 'e48adc9e-1b79-4b92-9848-aa12b25d63d7',
  email: 'alex.reyes@example.edu',
  full_name: 'Alex Reyes',
  department_id: '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb',
  role: 'faculty' as const,
  status: 'active' as const,
  created_at: '2026-10-26T00:00:00Z',
  updated_at: '2026-10-26T00:00:00Z',
};

const unauthenticatedSession: SessionContextValue = {
  session: null,
  profile: null,
  role: null,
  status: null,
  loading: false,
  error: null,
  mockRole: null,
  setMockRole: () => undefined,
  syncProfile: () => undefined,
  refreshProfile: async () => null, signOut: async () => undefined,
};

describe('route protection guards', () => {
  it('redirects unauthenticated users to /signin', async () => {
    render(
      <SessionContext.Provider value={unauthenticatedSession}>
        <MemoryRouter initialEntries={['/faculty/dashboard']}>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route
                path="/faculty/dashboard"
                element={<p>Protected faculty page</p>}
              />
            </Route>

            <Route path="/signin" element={<p>Sign in page</p>} />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(await screen.findByText('Sign in page')).toBeInTheDocument();
    expect(
      screen.queryByText('Protected faculty page'),
    ).not.toBeInTheDocument();
  });

  it('redirects pending faculty to /pending-verification', async () => {
    const pendingSession: SessionContextValue = {
      ...unauthenticatedSession,
      profile: {
        ...facultyProfile,
        status: 'pending',
      },
      role: 'faculty',
      status: 'pending',
      mockRole: 'pending',
    };

    render(
      <SessionContext.Provider value={pendingSession}>
        <MemoryRouter initialEntries={['/faculty/dashboard']}>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route
                path="/faculty/dashboard"
                element={<p>Protected faculty page</p>}
              />
            </Route>

            <Route
              path="/pending-verification"
              element={<p>Pending verification page</p>}
            />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(
      await screen.findByText('Pending verification page'),
    ).toBeInTheDocument();

    expect(
      screen.queryByText('Protected faculty page'),
    ).not.toBeInTheDocument();
  });

  it('blocks active faculty from admin routes', async () => {
    const activeFacultySession: SessionContextValue = {
      ...unauthenticatedSession,
      profile: facultyProfile,
      role: 'faculty',
      status: 'active',
      mockRole: 'active',
    };

    render(
      <SessionContext.Provider value={activeFacultySession}>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <Routes>
            <Route element={<RequireRole role="admin" />}>
              <Route
                path="/admin/dashboard"
                element={<p>Admin dashboard</p>}
              />
            </Route>

            <Route
              path="/faculty/dashboard"
              element={<p>Faculty dashboard</p>}
            />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(
      await screen.findByText('Faculty dashboard'),
    ).toBeInTheDocument();

    expect(
      screen.queryByText('Admin dashboard'),
    ).not.toBeInTheDocument();
  });

  it('clears pending password recovery mode once the user navigates into the app', async () => {
    markPasswordRecoveryPending();
    expect(isPasswordRecoverySession()).toBe(true);
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBe('1');

    const activeFacultySession: SessionContextValue = {
      ...unauthenticatedSession,
      profile: facultyProfile,
      role: 'faculty',
      status: 'active',
      mockRole: 'active',
    };

    render(
      <SessionContext.Provider value={activeFacultySession}>
        <MemoryRouter initialEntries={['/faculty/dashboard']}>
          <Routes>
            <Route element={<RootLayout />}>
              <Route
                path="/faculty/dashboard"
                element={<p>Faculty dashboard</p>}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(await screen.findByText('Faculty dashboard')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(false);
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBeNull();
  });

  it('preserves pending password recovery mode on /signup and trailing-slash /signup/', async () => {
    markPasswordRecoveryPending();
    expect(isPasswordRecoverySession()).toBe(true);

    render(
      <SessionContext.Provider value={unauthenticatedSession}>
        <MemoryRouter initialEntries={['/signup']}>
          <Routes>
            <Route element={<RootLayout />}>
              <Route path="/signup" element={<p>Sign up page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(await screen.findByText('Sign up page')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(true);

    cleanup();

    render(
      <SessionContext.Provider value={unauthenticatedSession}>
        <MemoryRouter initialEntries={['/signup/']}>
          <Routes>
            <Route element={<RootLayout />}>
              <Route path="/signup/*" element={<p>Sign up trailing slash</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(await screen.findByText('Sign up trailing slash')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(true);
  });

  it('preserves pending recovery mode when navigating /signin -> /signup -> /signin and clears it upon entering /faculty/dashboard', async () => {
    const user = userEvent.setup();
    markPasswordRecoveryPending();
    expect(isPasswordRecoverySession()).toBe(true);

    const activeFacultySession: SessionContextValue = {
      ...unauthenticatedSession,
      profile: facultyProfile,
      role: 'faculty',
      status: 'active',
      mockRole: 'active',
    };

    render(
      <SessionContext.Provider value={activeFacultySession}>
        <MemoryRouter initialEntries={['/signin']}>
          <Routes>
            <Route element={<RootLayout />}>
              <Route
                path="/signin"
                element={
                  <div>
                    <p>Sign in screen</p>
                    <Link to="/signup">New here? Sign Up</Link>
                    <Link to="/faculty/dashboard">Enter app</Link>
                  </div>
                }
              />
              <Route
                path="/signup"
                element={
                  <div>
                    <p>Sign up screen</p>
                    <Link to="/signin">Back to Sign In</Link>
                  </div>
                }
              />
              <Route
                path="/faculty/dashboard"
                element={<p>Faculty dashboard</p>}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(await screen.findByText('Sign in screen')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(true);

    await user.click(screen.getByRole('link', { name: 'New here? Sign Up' }));
    expect(await screen.findByText('Sign up screen')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(true);

    await user.click(screen.getByRole('link', { name: 'Back to Sign In' }));
    expect(await screen.findByText('Sign in screen')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(true);

    await user.click(screen.getByRole('link', { name: 'Enter app' }));
    expect(await screen.findByText('Faculty dashboard')).toBeInTheDocument();
    expect(isPasswordRecoverySession()).toBe(false);
  });
});
