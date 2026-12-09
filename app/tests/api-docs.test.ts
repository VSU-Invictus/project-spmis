import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { server } from '../src/mocks/server';
import handler from '../api/docs';

function createMockResponse() {
  const headers = new Map<string, string>();
  let body = '';
  const res = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
    },
    end(chunk?: string) {
      if (chunk) body += chunk;
    },
  } as unknown as ServerResponse;

  return {
    res,
    getStatus: () => res.statusCode,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
    getBody: () => body,
  };
}

function createMockRequest(method: string, authorization?: string) {
  return {
    method,
    headers: authorization ? { authorization } : {},
  } as unknown as IncomingMessage;
}

describe('/api/docs serverless handler', () => {
  const savedEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };

  beforeEach(() => {
    process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
    process.env.VITE_SUPABASE_ANON_KEY = 'synthetic-anon-key';
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('rejects non-GET methods with 405', async () => {
    const mock = createMockResponse();
    await handler(createMockRequest('POST'), mock.res);
    expect(mock.getStatus()).toBe(405);
    expect(mock.getHeader('allow')).toBe('GET');
  });

  it('rejects requests without a Bearer token with 401', async () => {
    const mock = createMockResponse();
    await handler(createMockRequest('GET'), mock.res);
    expect(mock.getStatus()).toBe(401);
    expect(mock.getHeader('cache-control')).toBe('no-store');
  });

  it('rejects invalid or expired Supabase tokens with 401', async () => {
    server.use(
      http.get('https://example.supabase.co/auth/v1/user', () =>
        HttpResponse.json({ message: 'Invalid JWT' }, { status: 401 }),
      ),
    );
    const mock = createMockResponse();
    await handler(createMockRequest('GET', 'Bearer invalid-token'), mock.res);
    expect(mock.getStatus()).toBe(401);
    expect(mock.getBody()).not.toContain('<!doctype html>');
  });

  it('serves the Redoc HTML with private no-store caching when Supabase validates the token', async () => {
    server.use(
      http.get('https://example.supabase.co/auth/v1/user', ({ request }) => {
        if (
          request.headers.get('authorization') === 'Bearer valid-token'
          && request.headers.get('apikey') === 'synthetic-anon-key'
        ) {
          return HttpResponse.json({ id: 'synthetic-user-id' }, { status: 200 });
        }
        return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
      }),
    );
    const mock = createMockResponse();
    await handler(createMockRequest('GET', 'Bearer valid-token'), mock.res);
    expect(mock.getStatus()).toBe(200);
    expect(mock.getHeader('content-type')).toBe('text/html; charset=utf-8');
    expect(mock.getHeader('cache-control')).toBe('private, no-store');
    expect(mock.getBody()).toContain('SPMIS');
  });
});
