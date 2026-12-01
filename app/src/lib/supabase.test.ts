// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  authStorage,
  clearPasswordRecoveryPending,
  isPasswordRecoverySession,
  markPasswordRecoveryPending,
  setAuthPersistence,
} from './supabase';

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
});

describe('authStorage PKCE code verifier persistence', () => {
  it('always stores and reads *-code-verifier keys in localStorage even when session-only persistence is enabled', () => {
    setAuthPersistence(false);

    const pkceKeys = [
      'sb-project-auth-token-code-verifier',
      'sb-project-auth-token-flow-abc123-code-verifier',
      'sb-project-auth-token-flows-code-verifier',
    ];

    for (const key of pkceKeys) {
      authStorage.setItem(key, `verifier-for-${key}`);
      expect(window.localStorage.getItem(key)).toBe(`verifier-for-${key}`);
      expect(window.sessionStorage.getItem(key)).toBeNull();
      expect(authStorage.getItem(key)).toBe(`verifier-for-${key}`);
    }

    // Non-PKCE session tokens still respect session-only persistence.
    authStorage.setItem('sb-project-auth-token', 'session-only-token');
    expect(window.sessionStorage.getItem('sb-project-auth-token')).toBe('session-only-token');
    expect(window.localStorage.getItem('sb-project-auth-token')).toBeNull();
    expect(authStorage.getItem('sb-project-auth-token')).toBe('session-only-token');
  });

  it('removes PKCE keys from both storages on removeItem', () => {
    window.localStorage.setItem('sb-project-auth-token-code-verifier', 'local-v');
    window.sessionStorage.setItem('sb-project-auth-token-code-verifier', 'session-v');

    authStorage.removeItem('sb-project-auth-token-code-verifier');

    expect(window.localStorage.getItem('sb-project-auth-token-code-verifier')).toBeNull();
    expect(window.sessionStorage.getItem('sb-project-auth-token-code-verifier')).toBeNull();
  });
});

describe('isPasswordRecoverySession', () => {
  it('does not treat a recovery amr JWT claim as active recovery mode unless allowAmrCheck is enabled or recovery is pending', () => {
    const recoveryJwt = makeJwt({ sub: 'user-1', amr: [{ method: 'recovery', timestamp: 1700000000 }] });

    expect(isPasswordRecoverySession(recoveryJwt)).toBe(false);
    expect(isPasswordRecoverySession(recoveryJwt, { allowAmrCheck: false })).toBe(false);
    expect(isPasswordRecoverySession(recoveryJwt, { allowAmrCheck: true })).toBe(true);
  });

  it('supports string amr entries and unpadded base64url payloads when allowAmrCheck is true', () => {
    const stringAmrJwt = makeJwt({ sub: 'u', amr: ['recovery'] });
    const passwordAmrJwt = makeJwt({ sub: 'u', amr: [{ method: 'password' }] });

    expect(isPasswordRecoverySession(stringAmrJwt, { allowAmrCheck: true })).toBe(true);
    expect(isPasswordRecoverySession(passwordAmrJwt, { allowAmrCheck: true })).toBe(false);
  });

  it('returns true while passwordRecoveryPending is marked and false once cleared', () => {
    const recoveryJwt = makeJwt({ sub: 'user-1', amr: [{ method: 'recovery' }] });

    markPasswordRecoveryPending();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBe('1');
    expect(isPasswordRecoverySession()).toBe(true);
    expect(isPasswordRecoverySession(recoveryJwt)).toBe(true);

    clearPasswordRecoveryPending();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBeNull();
    expect(isPasswordRecoverySession()).toBe(false);
    expect(isPasswordRecoverySession(recoveryJwt)).toBe(false);
  });

  it('restores pending password recovery mode from sessionStorage across a simulated page refresh', () => {
    clearPasswordRecoveryPending();
    expect(isPasswordRecoverySession()).toBe(false);

    // Simulate a fresh page load where only sessionStorage retains the pending flag.
    window.sessionStorage.setItem('spmis-password-recovery-pending', '1');
    expect(isPasswordRecoverySession()).toBe(true);

    clearPasswordRecoveryPending();
    expect(window.sessionStorage.getItem('spmis-password-recovery-pending')).toBeNull();
    expect(isPasswordRecoverySession()).toBe(false);
  });
});
