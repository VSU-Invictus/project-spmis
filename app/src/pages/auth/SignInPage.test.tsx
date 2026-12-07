// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { ThemeProvider } from '../../context/ThemeContext';

type AuthCallback = (event: AuthChangeEvent, session: Session | null) => void;

const mockAuth = vi.hoisted(() => ({
  callback: null as AuthCallback | null,
  getSession: vi.fn(async () => ({ data: { session: null as Session | null } })),
  signInWithPassword: vi.fn(async () => ({ data: { session: { access_token: 'tok' } }, error: null })),
  resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
  updateUser: vi.fn(async () => ({ data: { user: { id: 'u1' } }, error: null })),
  signOut: vi.fn(async () => ({ error: null })),
  unsubscribe: vi.fn(),
}));

vi.mock('../../lib/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/supabase')>();
  return {
    ...actual,
    supabase: {
      auth: {
        getSession: mockAuth.getSession,
        onAuthStateChange: (cb: AuthCallback) => {
          mockAuth.callback = cb;
          return { data: { subscription: { unsubscribe: mockAuth.unsubscribe } } };
        },
        signInWithPassword: mockAuth.signInWithPassword,
        resetPasswordForEmail: mockAuth.resetPasswordForEmail,
        updateUser: mockAuth.updateUser,
        signOut: mockAuth.signOut,
      },
    },
  };
});

import SignInPage from './SignInPage';
import SignUpPage from './SignUpPage';
import {
  authStorage,
  clearPasswordRecoveryPending,
  markPasswordRecoveryPending,
  setAuthPersistence,
} from '../../lib/supabase';

function makeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.sig`;
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  setAuthPersistence(true);
  clearPasswordRecoveryPending();
  mockAuth.callback = null;
  mockAuth.getSession.mockReset();
  mockAuth.getSession.mockResolvedValue({ data: { session: null } });
  mockAuth.signInWithPassword.mockReset();
  mockAuth.signInWithPassword.mockResolvedValue({
    data: { session: { access_token: 'tok' } },
    error: null,
  });
  mockAuth.resetPasswordForEmail.mockClear();
  mockAuth.updateUser.mockClear();
  mockAuth.signOut.mockClear();
});

afterEach(() => {
  cleanup();
});

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-location">{`${location.pathname}${location.search}`}</div>;
}

function renderSignIn(initialEntry = '/signin') {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationDisplay />
        <Routes>
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/pending-verification" element={<div data-testid="redirected-pending">Pending</div>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

it('switches theme with the keyboard and keeps it across auth navigation and a fresh mount', async () => {
  const user = userEvent.setup();
  const view = renderSignIn();
  const darkToggle = screen.getByRole('button', { name: 'Dark Mode, switch to Light Mode' });

  await user.tab();
  expect(darkToggle).toHaveFocus();
  await user.keyboard('[Space]');
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(localStorage.getItem('spmis-theme')).toBe('light');

  await user.click(screen.getByRole('link', { name: /New here\? Sign Up/ }));
  expect(await screen.findByRole('heading', { name: 'Create Account' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Light Mode, switch to Dark Mode' })).toBeVisible();
  view.unmount();

  renderSignIn('/signup');
  const lightToggle = screen.getByRole('button', { name: 'Light Mode, switch to Dark Mode' });
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  await user.tab();
  expect(lightToggle).toHaveFocus();
  await user.keyboard('[Enter]');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(localStorage.getItem('spmis-theme')).toBe('dark');
});

describe('SignInPage password recovery and session-only persistence (#248)', () => {
  it('routes authStorage to sessionStorage when "Keep me signed in on this device" is unchecked', async () => {
    const user = userEvent.setup();
    renderSignIn();

    const checkbox = screen.getByRole('checkbox', { name: /Keep me signed in on this device/i });
    expect(checkbox).toBeChecked();

    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();

    await user.type(screen.getByLabelText('Email'), 'faculty@vsu.edu.ph');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign In to Account' }));

    await waitFor(() => {
      expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
        email: 'faculty@vsu.edu.ph',
        password: 'password123',
      });
    });

    // When remember is false, authStorage must write to sessionStorage and not localStorage.
    authStorage.setItem('sb-test-auth-token', 'session-token-value');
    expect(window.sessionStorage.getItem('sb-test-auth-token')).toBe('session-token-value');
    expect(window.localStorage.getItem('sb-test-auth-token')).toBeNull();
    expect(authStorage.getItem('sb-test-auth-token')).toBe('session-token-value');

    // When remember is true, authStorage must write to localStorage.
    setAuthPersistence(true);
    authStorage.setItem('sb-test-auth-token', 'persistent-token-value');
    expect(window.localStorage.getItem('sb-test-auth-token')).toBe('persistent-token-value');
    expect(window.sessionStorage.getItem('sb-test-auth-token')).toBeNull();
  });

  it('sends password reset link to /signin?mode=reset and renders Set New Password form on PASSWORD_RECOVERY', async () => {
    const user = userEvent.setup();
    renderSignIn('/signin');

    await user.type(screen.getByLabelText('Email'), 'faculty@vsu.edu.ph');
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));

    await waitFor(() => {
      expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith(
        'faculty@vsu.edu.ph',
        expect.objectContaining({ redirectTo: expect.stringMatching(/\/signin\?mode=reset$/) }),
      );
    });

    // Simulate Supabase firing PASSWORD_RECOVERY with a temporary recovery session.
    await act(async () => {
      mockAuth.callback?.('PASSWORD_RECOVERY', { access_token: 'recovery-tok' } as unknown as Session);
    });

    // Should stay on SignInPage and display Set New Password form instead of redirecting.
    expect(screen.queryByTestId('redirected-pending')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('New Password'), 'newSecurePass123');
    await user.type(screen.getByLabelText('Confirm New Password'), 'newSecurePass123');
    await user.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() => {
      expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'newSecurePass123' });
    });
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(screen.getByText(/Your password has been updated/i)).toBeInTheDocument();
  });

  it('does not trap users on Set New Password when manually visiting /signin?mode=reset without a recovery session', async () => {
    renderSignIn('/signin?mode=reset');

    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(
      await screen.findByText(/Password reset requires a valid recovery link from your email/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Set New Password' })).not.toBeInTheDocument();
  });

  it('clears session-only persistence after a failed sign-in and before resetPasswordForEmail so PKCE links work across tabs', async () => {
    const user = userEvent.setup();
    mockAuth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Invalid login credentials' },
    } as never);

    renderSignIn('/signin');

    await user.click(screen.getByRole('checkbox', { name: /Keep me signed in on this device/i }));
    await user.type(screen.getByLabelText('Email'), 'faculty@vsu.edu.ph');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign In to Account' }));

    expect(await screen.findByText('Invalid login credentials')).toBeInTheDocument();

    // Failed sign-in must clear the session-only flag so subsequent writes default to localStorage.
    authStorage.setItem('sb-test-auth-token', 'normal-key');
    expect(window.localStorage.getItem('sb-test-auth-token')).toBe('normal-key');
    expect(window.sessionStorage.getItem('sb-test-auth-token')).toBeNull();

    // Even if session-only persistence is re-enabled before clicking Forgot password?,
    // resetPasswordForEmail clears it and PKCE code-verifier keys always stay in localStorage.
    setAuthPersistence(false);
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));

    await waitFor(() => {
      expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
    });

    authStorage.setItem('sb-test-auth-token-code-verifier', 'pkce-verifier-value');
    expect(window.localStorage.getItem('sb-test-auth-token-code-verifier')).toBe('pkce-verifier-value');
    expect(window.sessionStorage.getItem('sb-test-auth-token-code-verifier')).toBeNull();
  });

  it('redirects normally when revisiting /signin with a recovery-amr JWT after recovery mode was cleared', async () => {
    const recoveryJwt = makeJwt({ sub: 'u1', amr: [{ method: 'recovery' }] });
    mockAuth.getSession.mockResolvedValue({
      data: { session: { access_token: recoveryJwt } as unknown as Session },
    });

    // Simulate user already navigated into the app (passwordRecoveryPending is false).
    clearPasswordRecoveryPending();

    renderSignIn('/signin');

    expect(await screen.findByTestId('redirected-pending')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Set New Password' })).not.toBeInTheDocument();
  });

  it('shows Set New Password on /signin?mode=reset when the active session has a recovery amr claim, but redirects for a normal session', async () => {
    const recoveryJwt = makeJwt({ sub: 'u1', amr: [{ method: 'recovery' }] });
    mockAuth.getSession.mockResolvedValueOnce({
      data: { session: { access_token: recoveryJwt } as unknown as Session },
    });

    renderSignIn('/signin?mode=reset');
    expect(await screen.findByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();

    cleanup();

    const normalJwt = makeJwt({ sub: 'u1', amr: [{ method: 'password' }] });
    mockAuth.getSession.mockResolvedValueOnce({
      data: { session: { access_token: normalJwt } as unknown as Session },
    });

    renderSignIn('/signin?mode=reset');
    expect(await screen.findByTestId('redirected-pending')).toBeInTheDocument();
  });

  it('preserves Set New Password mode across a simulated page refresh until the user enters the app', async () => {
    const recoveryJwt = makeJwt({ sub: 'u1', amr: [{ method: 'recovery' }] });
    const recoverySession = { access_token: recoveryJwt } as unknown as Session;

    renderSignIn('/signin?mode=reset');

    await act(async () => {
      mockAuth.callback?.('PASSWORD_RECOVERY', recoverySession);
    });
    expect(screen.getByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBe('1');

    // Simulate a page refresh on /signin?mode=reset while the recovery session is still active.
    cleanup();
    mockAuth.getSession.mockResolvedValue({ data: { session: recoverySession } });
    renderSignIn('/signin?mode=reset');

    expect(await screen.findByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();
    expect(screen.queryByTestId('redirected-pending')).not.toBeInTheDocument();

    // Also survives a refresh on /signin without ?mode=reset via sessionStorage persistence.
    cleanup();
    renderSignIn('/signin');

    expect(await screen.findByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();
    expect(screen.queryByTestId('redirected-pending')).not.toBeInTheDocument();

    // Once the user navigates into the app (clearing recovery mode), revisiting /signin redirects normally.
    clearPasswordRecoveryPending();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBeNull();
    cleanup();
    renderSignIn('/signin');

    expect(await screen.findByTestId('redirected-pending')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Set New Password' })).not.toBeInTheDocument();
  });

  it('clears persisted recovery mode when canceling Set New Password or when no session remains on refresh', async () => {
    const user = userEvent.setup();
    const recoverySession = { access_token: 'recovery-tok' } as unknown as Session;

    renderSignIn('/signin?mode=reset');
    await act(async () => {
      mockAuth.callback?.('PASSWORD_RECOVERY', recoverySession);
    });
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Back to Sign In' }));
    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBeNull();
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);

    // Simulate a stale sessionStorage recovery flag when the recovery session has already expired.
    cleanup();
    window.sessionStorage.setItem('spmis-password-recovery-pending', '1');
    mockAuth.getSession.mockResolvedValue({ data: { session: null } });

    renderSignIn('/signin');

    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Set New Password' })).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBeNull();
  });

  it('hides the "New here? Sign Up" footer link while in password recovery mode (#319)', async () => {
    const user = userEvent.setup();
    const recoverySession = { access_token: 'recovery-tok' } as unknown as Session;

    renderSignIn('/signin');
    expect(screen.getByRole('link', { name: /New here\? Sign Up/i })).toBeInTheDocument();

    await act(async () => {
      mockAuth.callback?.('PASSWORD_RECOVERY', recoverySession);
    });

    expect(screen.getByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /New here\? Sign Up/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back to Sign In' }));
    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /New here\? Sign Up/i })).toBeInTheDocument();
  });

  it('redirects SignUpPage back to /signin?mode=reset when a password recovery session is active (#319)', async () => {
    const recoveryJwt = makeJwt({ sub: 'u1', amr: [{ method: 'recovery' }] });
    mockAuth.getSession.mockResolvedValue({
      data: { session: { access_token: recoveryJwt } as unknown as Session },
    });
    markPasswordRecoveryPending();

    renderSignIn('/signup');

    expect(await screen.findByRole('heading', { name: 'Set New Password' })).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent('/signin?mode=reset');
    expect(screen.queryByTestId('redirected-pending')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /New here\? Sign Up/i })).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBe('1');
  });

  it('redirects SignUpPage to /pending-verification for a normal authenticated session (#319)', async () => {
    const normalJwt = makeJwt({ sub: 'u1', amr: [{ method: 'password' }] });
    mockAuth.getSession.mockResolvedValue({
      data: { session: { access_token: normalJwt } as unknown as Session },
    });
    clearPasswordRecoveryPending();

    renderSignIn('/signup');

    expect(await screen.findByTestId('redirected-pending')).toBeInTheDocument();
    expect(screen.getByTestId('current-location')).toHaveTextContent('/pending-verification');
    expect(screen.queryByRole('heading', { name: 'Set New Password' })).not.toBeInTheDocument();
  });
});
