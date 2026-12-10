// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { server } from '../../mocks/server';

type SessionResult = { data: { session: Session | null }; error: Error | null };
type AuthCallback = (event: AuthChangeEvent, session: Session | null) => void;
const auth = vi.hoisted(() => ({
  getSession: vi.fn<() => Promise<SessionResult>>(),
  callback: null as AuthCallback | null,
  unsubscribe: vi.fn(),
}));
vi.mock('../../lib/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/supabase')>();
  return {
    ...actual,
    supabase: {
      auth: {
        getSession: auth.getSession,
        onAuthStateChange(callback: AuthCallback) {
          auth.callback = callback;
          return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
        },
      },
    },
  };
});
import DocsPage from './DocsPage';

// Synthetic session with bearer token for the authenticated /api/docs endpoint.
const session = {
  access_token: 'synthetic-jwt-token',
  user: { id: 'synthetic-docs-user' },
} as Session;

function SignInDestination() {
  const location = useLocation();
  return <p>Sign in destination: {location.pathname}{location.search}</p>;
}

function renderDocs() {
  return render(
    <MemoryRouter initialEntries={['/docs']}>
      <Routes>
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/signin" element={<SignInDestination />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubEnv('DEV', false);
  auth.callback = null;
  auth.unsubscribe.mockReset();
  auth.getSession.mockReset();
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  server.use(
    http.get('*/api/docs', ({ request }) => {
      if (request.headers.get('authorization') !== 'Bearer synthetic-jwt-token') {
        return HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 });
      }
      return new HttpResponse('<!doctype html><html><body><h1>SPMIS API</h1></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('deployed documentation session guard', () => {
  it('does not expose an iframe while the session check is pending', () => {
    auth.getSession.mockImplementation(() => new Promise(() => {}));
    renderDocs();
    expect(screen.getByText('Checking session...')).toBeInTheDocument();
    expect(screen.queryByTitle('SPMIS API documentation')).not.toBeInTheDocument();
  });

  it('redirects logged-out visitors to sign-in with the docs return path', async () => {
    renderDocs();
    expect(await screen.findByText('Sign in destination: /signin?redirect=%2Fdocs')).toBeInTheDocument();
    expect(screen.queryByTitle('SPMIS API documentation')).not.toBeInTheDocument();
  });

  it('fetches /api/docs with the session bearer token and renders it into srcDoc', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    renderDocs();
    const iframe = await screen.findByTitle('SPMIS API documentation');
    expect(iframe).not.toHaveAttribute('src');
    expect(iframe.getAttribute('srcdoc')).toContain('SPMIS API');
  });

  it('redirects to sign-in when /api/docs rejects the session token with 401', async () => {
    auth.getSession.mockResolvedValue({
      data: { session: { ...session, access_token: 'expired-token' } as Session },
      error: null,
    });
    renderDocs();
    expect(await screen.findByText('Sign in destination: /signin?redirect=%2Fdocs')).toBeInTheDocument();
    expect(screen.queryByTitle('SPMIS API documentation')).not.toBeInTheDocument();
  });

  it('fails closed when the session lookup returns an error', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: new Error('Synthetic session error') });
    renderDocs();
    expect(await screen.findByText('Sign in destination: /signin?redirect=%2Fdocs')).toBeInTheDocument();
    expect(screen.queryByTitle('SPMIS API documentation')).not.toBeInTheDocument();
  });

  it('fails closed when the session lookup rejects', async () => {
    auth.getSession.mockRejectedValue(new Error('Synthetic session failure'));
    renderDocs();
    expect(await screen.findByText('Sign in destination: /signin?redirect=%2Fdocs')).toBeInTheDocument();
    expect(screen.queryByTitle('SPMIS API documentation')).not.toBeInTheDocument();
  });

  it('removes the iframe and redirects when the session is signed out', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    renderDocs();
    await screen.findByTitle('SPMIS API documentation');
    expect(auth.callback).not.toBeNull();
    act(() => auth.callback!('SIGNED_OUT', null));
    expect(await screen.findByText('Sign in destination: /signin?redirect=%2Fdocs')).toBeInTheDocument();
    expect(screen.queryByTitle('SPMIS API documentation')).not.toBeInTheDocument();
  });

  it('unsubscribes from Auth changes when the docs page unmounts', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    const view = renderDocs();
    await screen.findByTitle('SPMIS API documentation');
    view.unmount();
    expect(auth.unsubscribe).toHaveBeenCalledOnce();
  });
});
