import { expect, test, type Page } from '@playwright/test';

const TIMESTAMP = '2026-10-26T00:00:00.000Z';
const DEPARTMENT_ID = '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb';
const PROGRAM_ID = '8ef76d5f-e6b2-49aa-a627-171dee1b8b65';
const STUDENT_ID = '45b54332-e470-4c21-a839-7428c4f6bf42';
const SECOND_STUDENT_ID = '27b5cc8d-1679-4e44-9e42-7b4cac5ae119';
const PENDING_FACULTY_ID = '98b5fca9-0d8c-4c0a-a10a-7aa10b9bb3a1';
const ADMIN_ID = 'b6f6d2fb-1536-4d80-8599-337eaa8ec3ab';
const FACULTY_APPLICATION_ID = '07e42297-6b44-4b35-ab2f-d216d547bdc8';

const PENDING_EMAIL = 'pending.faculty@example.test';
const ADMIN_EMAIL = 'admin@example.test';
const TEST_PASSWORD = 'test-password-123';

interface MockFacultyProfile {
  id: string;
  email: string;
  full_name: string;
  department_id: string;
  role: 'faculty' | 'admin';
  status: 'pending' | 'active' | 'suspended';
  created_at: string;
  updated_at: string;
}

interface MockApprovalItem {
  id: string;
  type: 'faculty_account' | 'student_registration' | 'program_proposal' | 'department_proposal';
  payload: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
  submitted_by: string;
  decided_by: string | null;
  decision_reason: string | null;
  created_at: string;
  decided_at: string | null;
}

interface MockBackendState {
  facultyProfiles: MockFacultyProfile[];
  approvalQueue: MockApprovalItem[];
  protectedApiAttempts: string[];
  adminApiAttempts: string[];
  facultyReviewAttempts: string[];
  reviewCreateAttempts: number;
  adminAuditAttempts: number;
  studentSearchAttempts: number;
}

function makeJwt(sub: string, email: string): string {
  const encode = (value: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(value))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const nowSec = Math.floor(Date.now() / 1000);
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    aud: 'authenticated',
    exp: nowSec + 3600,
    iat: nowSec,
    sub,
    email,
    role: 'authenticated',
    amr: [{ method: 'password', timestamp: nowSec }],
  })}.signature`;
}

function createInitialState(): MockBackendState {
  return {
    facultyProfiles: [
      {
        id: PENDING_FACULTY_ID,
        email: PENDING_EMAIL,
        full_name: 'Pending Faculty Applicant',
        department_id: DEPARTMENT_ID,
        role: 'faculty',
        status: 'pending',
        created_at: TIMESTAMP,
        updated_at: TIMESTAMP,
      },
      {
        id: ADMIN_ID,
        email: ADMIN_EMAIL,
        full_name: 'SPMIS Administrator',
        department_id: DEPARTMENT_ID,
        role: 'admin',
        status: 'active',
        created_at: TIMESTAMP,
        updated_at: TIMESTAMP,
      },
    ],
    approvalQueue: [
      {
        id: FACULTY_APPLICATION_ID,
        type: 'faculty_account',
        payload: {
          full_name: 'Pending Faculty Applicant',
          email: PENDING_EMAIL,
          department_id: DEPARTMENT_ID,
        },
        status: 'pending',
        submitted_by: PENDING_FACULTY_ID,
        decided_by: null,
        decision_reason: null,
        created_at: TIMESTAMP,
        decided_at: null,
      },
    ],
    protectedApiAttempts: [],
    adminApiAttempts: [],
    facultyReviewAttempts: [],
    reviewCreateAttempts: 0,
    adminAuditAttempts: 0,
    studentSearchAttempts: 0,
  };
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,prefer,x-client-info,x-supabase-api-version',
  'access-control-expose-headers': 'content-range',
};

const STUDENTS = [
  {
    id: STUDENT_ID,
    student_id_number: '27-1-12345',
    first_name: 'Maria',
    middle_name: null,
    last_name: 'Santos',
    program_id: PROGRAM_ID,
    program_name: 'Bachelor of Science in Computer Science',
    registration_source: 'admin_direct',
    visible_review_tags: ['leadership', 'research'],
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  },
  {
    id: SECOND_STUDENT_ID,
    student_id_number: '27-1-12346',
    first_name: 'Juan',
    middle_name: null,
    last_name: 'Dela Cruz',
    program_id: PROGRAM_ID,
    program_name: 'Bachelor of Science in Computer Science',
    registration_source: 'faculty_applied',
    visible_review_tags: [],
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  },
];

const DEPARTMENTS = [
  {
    id: DEPARTMENT_ID,
    name: 'Computer Science',
    status: 'approved',
    proposed_by: null,
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  },
];

const PROGRAMS = [
  {
    id: PROGRAM_ID,
    name: 'Bachelor of Science in Computer Science',
    status: 'approved',
    proposed_by: null,
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  },
];

function decodeUserIdFromAuthHeader(authHeader?: string): string | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { sub?: string };
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

async function installAuthRoleGuardRoutes(page: Page, state: MockBackendState): Promise<void> {
  await page.route(/\/(auth|rest|functions)\/v1\//, async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    const json = async (status: number, body: unknown, extraHeaders: Record<string, string> = {}) => {
      await route.fulfill({
        status,
        headers: {
          ...CORS_HEADERS,
          'content-type': 'application/json',
          ...extraHeaders,
        },
        body: JSON.stringify(body),
      });
    };

    const userId = decodeUserIdFromAuthHeader(req.headers()['authorization']);
    const caller = userId ? state.facultyProfiles.find((entry) => entry.id === userId) ?? null : null;

    if (pathname === '/auth/v1/token' && method === 'POST') {
      const body = (req.postDataJSON() ?? {}) as { email?: string };
      const matched = state.facultyProfiles.find(
        (entry) => entry.email.toLowerCase() === String(body.email ?? '').trim().toLowerCase(),
      );
      if (!matched) {
        await json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        return;
      }
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      await json(200, {
        access_token: makeJwt(matched.id, matched.email),
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: expiresAt,
        refresh_token: `refresh-${matched.id}`,
        user: {
          id: matched.id,
          aud: 'authenticated',
          role: 'authenticated',
          email: matched.email,
          email_confirmed_at: TIMESTAMP,
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: { full_name: matched.full_name },
          created_at: TIMESTAMP,
          updated_at: matched.updated_at,
        },
      });
      return;
    }

    if (pathname === '/auth/v1/logout' && method === 'POST') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    if (pathname === '/auth/v1/user' && method === 'GET') {
      if (!caller) {
        await json(401, { message: 'Unauthorized' });
        return;
      }
      await json(200, {
        id: caller.id,
        aud: 'authenticated',
        role: 'authenticated',
        email: caller.email,
        email_confirmed_at: TIMESTAMP,
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { full_name: caller.full_name },
        created_at: TIMESTAMP,
        updated_at: caller.updated_at,
      });
      return;
    }

    const isOwnProfileLookup = pathname === '/rest/v1/rpc/get_own_profile' && method === 'GET';

    // Record protected endpoint attempts BEFORE returning stubbed 401/403 responses
    // so unauthorized client requests are actually caught by assertions.
    if (!isOwnProfileLookup || !caller) {
      state.protectedApiAttempts.push(`${method} ${pathname}`);
    }
    if (pathname === '/rest/v1/rpc/search_students' && method === 'GET') {
      state.studentSearchAttempts += 1;
    }
    if (pathname === '/rest/v1/audit_log_entries' && method === 'GET') {
      state.adminAuditAttempts += 1;
    }
    if (
      pathname === '/rest/v1/audit_log_entries' ||
      pathname === '/rest/v1/approval_queue_items' ||
      pathname === '/functions/v1/approvals'
    ) {
      state.adminApiAttempts.push(`${method} ${pathname}`);
    }
    if (pathname === '/rest/v1/review_details' || pathname === '/functions/v1/reviews') {
      state.facultyReviewAttempts.push(`${method} ${pathname}`);
    }
    if (pathname === '/functions/v1/reviews' && method === 'POST') {
      state.reviewCreateAttempts += 1;
    }

    // All /rest/v1/* and /functions/v1/* routes below require authentication.
    if (!caller) {
      await json(401, { code: 'UNAUTHORIZED', message: 'Authentication is required.' });
      return;
    }

    if (isOwnProfileLookup) {
      await json(200, caller);
      return;
    }

    if (pathname === '/rest/v1/rpc/search_students' && method === 'GET') {
      if (caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Active account required.' });
        return;
      }
      await json(200, STUDENTS, { 'content-range': `0-${STUDENTS.length - 1}/${STUDENTS.length}` });
      return;
    }

    if (pathname === '/rest/v1/rpc/get_student_by_id' && method === 'GET') {
      if (caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Active account required.' });
        return;
      }
      const targetId = url.searchParams.get('p_student_id');
      const student = STUDENTS.find((entry) => entry.id === targetId) ?? null;
      await json(200, student);
      return;
    }

    if (pathname === '/rest/v1/departments' && method === 'GET') {
      await json(200, DEPARTMENTS);
      return;
    }

    if (pathname === '/rest/v1/programs' && method === 'GET') {
      await json(200, PROGRAMS);
      return;
    }

    if (pathname === '/rest/v1/tags' && method === 'GET') {
      if (caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Active account required.' });
        return;
      }
      await json(200, [{ tag: 'leadership' }, { tag: 'research' }]);
      return;
    }

    if (pathname === '/rest/v1/review_details' && method === 'GET') {
      if (caller.status !== 'active' || caller.role !== 'faculty') {
        await json(403, { code: 'FORBIDDEN', message: 'Active faculty required.' });
        return;
      }
      await json(200, []);
      return;
    }

    if (pathname === '/rest/v1/faculty_profiles' && method === 'GET') {
      if (caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Active account required.' });
        return;
      }
      const idFilter = url.searchParams.get('id');
      const filtered = idFilter?.startsWith('eq.')
        ? state.facultyProfiles.filter((entry) => entry.id === idFilter.slice(3))
        : state.facultyProfiles;
      const range = filtered.length ? `0-${filtered.length - 1}/${filtered.length}` : '*/0';
      await json(200, filtered, { 'content-range': range });
      return;
    }

    if (pathname === '/rest/v1/approval_queue_items' && method === 'GET') {
      if (caller.role !== 'admin' || caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Admin role required.' });
        return;
      }
      const typeFilter = url.searchParams.get('type');
      const statusFilter = url.searchParams.get('status');
      const filtered = state.approvalQueue.filter((item) => {
        if (typeFilter?.startsWith('eq.') && item.type !== typeFilter.slice(3)) return false;
        if (statusFilter?.startsWith('eq.') && item.status !== statusFilter.slice(3)) return false;
        return true;
      });
      await json(200, filtered);
      return;
    }

    if (pathname === '/functions/v1/approvals' && method === 'POST') {
      if (caller.role !== 'admin' || caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Admin role required.' });
        return;
      }
      const body = (req.postDataJSON() ?? {}) as {
        decision?: 'approve' | 'reject';
        application_ids?: string[];
      };
      const ids = Array.isArray(body.application_ids) ? body.application_ids : [];
      const decided: MockApprovalItem[] = [];
      for (const item of state.approvalQueue) {
        if (!ids.includes(item.id)) continue;
        item.status = body.decision === 'approve' ? 'approved' : 'rejected';
        item.decided_by = caller.id;
        item.decided_at = new Date().toISOString();
        if (body.decision === 'approve' && item.type === 'faculty_account') {
          const profile = state.facultyProfiles.find((entry) => entry.id === item.submitted_by);
          if (profile) {
            profile.status = 'active';
            profile.updated_at = item.decided_at;
          }
        }
        decided.push(item);
      }
      await json(200, decided);
      return;
    }

    if (pathname === '/rest/v1/audit_log_entries' && method === 'GET') {
      if (caller.role !== 'admin' || caller.status !== 'active') {
        await json(403, { code: 'FORBIDDEN', message: 'Admin role required.' });
        return;
      }
      await json(200, [], { 'content-range': '*/0' });
      return;
    }

    if (pathname === '/functions/v1/reviews' && method === 'POST') {
      await json(403, { code: 'FORBIDDEN', message: 'Only active faculty may create reviews.' });
      return;
    }

    await json(200, []);
  });
}

async function signInViaUi(page: Page, email: string): Promise<void> {
  await page.goto('/signin');
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign In to Account' }).click();
}

async function clearBrowserAuth(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
}

test.describe('Auth & Role Guards E2E (#229)', () => {
  test('Step 1: unauthenticated visitors are redirected to /signin from faculty and admin routes with zero protected API attempts', async ({ page }) => {
    const state = createInitialState();
    await installAuthRoleGuardRoutes(page, state);

    await page.goto('/faculty/students');
    await expect(page).toHaveURL(/\/signin\?redirect=%2Ffaculty%2Fstudents$/);
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
    expect(state.protectedApiAttempts).toEqual([]);

    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/signin\?redirect=%2Fadmin%2Fdashboard$/);
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
    expect(state.protectedApiAttempts).toEqual([]);
  });

  test('Step 2: pending faculty users are blocked from /faculty/students and /admin/dashboard and see the pending state with zero protected API attempts', async ({ page }) => {
    const state = createInitialState();
    await installAuthRoleGuardRoutes(page, state);

    await signInViaUi(page, PENDING_EMAIL);
    await expect(page).toHaveURL(/\/pending-verification$/);
    await expect(page.getByRole('heading', { name: 'Account Pending Verification' })).toBeVisible();
    await expect(page.getByText(new RegExp(PENDING_EMAIL))).toBeVisible();

    await page.goto('/faculty/students');
    await expect(page).toHaveURL(/\/pending-verification$/);
    await expect(page.getByRole('heading', { name: 'Account Pending Verification' })).toBeVisible();
    await expect(page.getByText('Maria Santos')).not.toBeVisible();
    expect(state.studentSearchAttempts).toBe(0);

    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/pending-verification$/);
    await expect(page.getByRole('heading', { name: 'Account Pending Verification' })).toBeVisible();
    expect(state.adminAuditAttempts).toBe(0);
    expect(state.protectedApiAttempts).toEqual([]);
  });

  test('Steps 3 & 4: admin approves pending faculty on /admin/faculty, then newly approved faculty loads /faculty/students and is blocked from /admin/dashboard', async ({ page }) => {
    const state = createInitialState();
    await installAuthRoleGuardRoutes(page, state);

    // Step 3: Admin signs in, opens /admin/faculty, and approves the pending faculty application.
    await signInViaUi(page, ADMIN_EMAIL);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);

    await page.goto('/admin/faculty');
    await expect(page.getByRole('heading', { name: 'Faculty' })).toBeVisible();

    await page.getByRole('button', { name: /Open faculty applications queue/i }).click();
    const queueDialog = page.getByRole('dialog');
    await expect(queueDialog.getByText('Pending Faculty Applicant')).toBeVisible();

    await queueDialog
      .getByRole('checkbox', { name: /Select application: Pending Faculty Applicant/i })
      .check();

    const approvalResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/functions/v1/approvals') &&
        response.request().method() === 'POST',
    );
    await queueDialog.getByRole('button', { name: 'Approve' }).click();

    const approvalResponse = await approvalResponsePromise;
    expect(approvalResponse.status()).toBe(200);
    await expect(queueDialog.getByText('1 Application Approved')).toBeVisible();

    // Verify backend state persisted the faculty member's status as active.
    const approvedProfile = state.facultyProfiles.find((entry) => entry.id === PENDING_FACULTY_ID);
    expect(approvedProfile?.status).toBe('active');

    // Step 4: Newly approved faculty user signs in, loads /faculty/students, and is blocked from /admin/dashboard.
    await clearBrowserAuth(page);
    state.adminAuditAttempts = 0;
    state.adminApiAttempts = [];

    await signInViaUi(page, PENDING_EMAIL);
    await expect(page).toHaveURL(/\/faculty\/dashboard$/);

    const studentSearchResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/rest/v1/rpc/search_students') &&
        response.request().method() === 'GET',
    );
    await page.goto('/faculty/students');
    const studentSearchResponse = await studentSearchResponsePromise;
    expect(studentSearchResponse.status()).toBe(200);
    await expect(page.getByText('Maria Santos')).toBeVisible();
    await expect(page.getByText('Juan Dela Cruz')).toBeVisible();

    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/faculty\/dashboard$/);
    expect(state.adminAuditAttempts).toBe(0);
    expect(state.adminApiAttempts).toEqual([]);
  });

  test('Step 5: authenticated admin navigating directly to /faculty/students/<id>/new-review is blocked from composing a review', async ({ page }) => {
    const state = createInitialState();
    await installAuthRoleGuardRoutes(page, state);

    await signInViaUi(page, ADMIN_EMAIL);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);

    await page.goto(`/faculty/students/${STUDENT_ID}/new-review`);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    await expect(page.getByRole('heading', { name: /Write a review/i })).not.toBeVisible();
    await expect(page.getByRole('button', { name: /Publish Review/i })).not.toBeVisible();
    expect(state.reviewCreateAttempts).toBe(0);
    expect(state.facultyReviewAttempts).toEqual([]);
  });
});
