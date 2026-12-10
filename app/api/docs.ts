import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

let cachedRedocHtml: string | null = null;

function readRedocHtml(): string {
  if (cachedRedocHtml === null) {
    cachedRedocHtml = readFileSync(join(process.cwd(), 'server', 'redoc-spec.html'), 'utf8');
  }
  return cachedRedocHtml;
}

function sendJson(res: ServerResponse, status: number, body: Record<string, string>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function extractBearerToken(headerValue: string | string[] | undefined): string | null {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(raw.trim());
  return match ? match[1] : null;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' });
    return;
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Authentication is required.' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseKey = (
    process.env.SUPABASE_ANON_KEY
    || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
    || process.env.VITE_SUPABASE_ANON_KEY
    || ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    sendJson(res, 503, { code: 'AUTH_NOT_CONFIGURED', message: 'Supabase authentication is not configured.' });
    return;
  }

  try {
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseKey,
      },
    });
    if (!authResponse.ok) {
      sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Invalid or expired session.' });
      return;
    }
  } catch {
    sendJson(res, 502, { code: 'AUTH_UNAVAILABLE', message: 'Unable to verify authentication.' });
    return;
  }

  try {
    const html = readRedocHtml();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(html);
  } catch {
    sendJson(res, 500, { code: 'DOCS_UNAVAILABLE', message: 'API documentation bundle is unavailable.' });
  }
}
