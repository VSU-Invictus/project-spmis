import { expect, test, type Page } from '@playwright/test';

const initialDirectoryCount = 'Page 1 of 1 · 2 entries';
const filteredDirectoryCount = 'Page 1 of 1 · 1 entry';
const STUDENT_ID = '45b54332-e470-4c21-a839-7428c4f6bf42';
const FACULTY_ID = 'e48adc9e-1b79-4b92-9848-aa12b25d63d7';
const DEPARTMENT_ID = '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb';
const PROGRAM_ID = '8ef76d5f-e6b2-49aa-a627-171dee1b8b65';
const TIMESTAMP = '2026-10-26T00:00:00.000Z';

const studentProfile = {
  id: STUDENT_ID,
  student_id_number: '27-1-12345',
  first_name: 'Maria',
  middle_name: null,
  last_name: 'Santos',
  program_id: PROGRAM_ID,
  registration_source: 'admin_direct',
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
};

function makeJwt(): string {
  const encode = (value: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(value))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const now = Math.floor(Date.now() / 1000);
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    aud: 'authenticated',
    exp: now + 3600,
    iat: now,
    sub: FACULTY_ID,
    email: 'alex.morgan@example.edu',
    role: 'authenticated',
    amr: [{ method: 'password', timestamp: now }],
  })}.signature`;
}

async function installFacultyRoutes(page: Page): Promise<void> {
  await page.route(/\/(auth|rest|functions)\/v1\//, async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': 'authorization,apikey,content-type,prefer,x-client-info,x-supabase-api-version',
      'access-control-expose-headers': 'content-range',
    };
    const json = async (status: number, body: unknown, extra: Record<string, string> = {}) =>
      route.fulfill({
        status,
        headers: { ...cors, 'content-type': 'application/json', ...extra },
        body: JSON.stringify(body),
      });

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (pathname === '/auth/v1/token' && method === 'POST') {
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      await json(200, {
        access_token: makeJwt(),
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: expiresAt,
        refresh_token: 'faculty-refresh-token',
        user: {
          id: FACULTY_ID,
          aud: 'authenticated',
          role: 'authenticated',
          email: 'alex.morgan@example.edu',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: { full_name: 'Alex Morgan' },
          created_at: TIMESTAMP,
          updated_at: TIMESTAMP,
        },
      });
      return;
    }
    if (pathname === '/auth/v1/logout' && method === 'POST') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (pathname === '/auth/v1/user' && method === 'GET') {
      await json(200, {
        id: FACULTY_ID,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'alex.morgan@example.edu',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { full_name: 'Alex Morgan' },
        created_at: TIMESTAMP,
        updated_at: TIMESTAMP,
      });
      return;
    }
    if (pathname === '/rest/v1/rpc/get_own_profile') {
      await json(200, {
        id: FACULTY_ID,
        email: 'alex.morgan@example.edu',
        full_name: 'Alex Morgan',
        department_id: DEPARTMENT_ID,
        role: 'faculty',
        status: 'active',
        created_at: TIMESTAMP,
        updated_at: TIMESTAMP,
      });
      return;
    }
    if (pathname === '/rest/v1/rpc/get_student_by_id' && method === 'GET') {
      const studentId = url.searchParams.get('p_student_id');
      await json(200, studentId === STUDENT_ID ? studentProfile : null);
      return;
    }
    if (pathname === '/rest/v1/rpc/search_students') {
      const allStudents = [
        {
          ...studentProfile,
          program_name: 'Bachelor of Science in Computer Science',
          visible_review_tags: ['leadership', 'research'],
        },
        {
          id: '27b5cc8d-1679-4e44-9e42-7b4cac5ae119',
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
      let students = allStudents;
      const query = url.searchParams.get('query')?.toLowerCase().trim();
      const departmentId = url.searchParams.get('owner_department_id');
      const tag = url.searchParams.get('tag');
      const ownerId = url.searchParams.get('owner_id');
      if (query) {
        students = students.filter((student) =>
          [
            student.first_name,
            student.last_name,
            student.student_id_number,
            ...student.visible_review_tags,
          ].join(' ').toLowerCase().includes(query)
        );
      }
      if (departmentId) {
        students = students.filter((student) => student.id === STUDENT_ID);
      }
      if (tag) {
        students = students.filter((student) => student.visible_review_tags.includes(tag));
      }
      if (ownerId) {
        students = students.filter((student) => student.id === STUDENT_ID);
      }
      const start = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const page = students.slice(start, start + limit);
      await json(200, page, {
        'content-range': page.length ? `${start}-${start + page.length - 1}/${students.length}` : `*/${students.length}`,
      });
      return;
    }
    if (pathname === '/rest/v1/departments') {
      await json(200, [
        { id: DEPARTMENT_ID, name: 'Computer Science', status: 'approved', created_at: TIMESTAMP, updated_at: TIMESTAMP },
        { id: '98a12d0b-73c2-4e02-b7c9-aebc20e823de', name: 'Mathematics', status: 'approved', created_at: TIMESTAMP, updated_at: TIMESTAMP },
      ]);
      return;
    }
    if (pathname === '/rest/v1/programs') {
      await json(200, [{ id: PROGRAM_ID, name: 'Bachelor of Science in Computer Science', status: 'approved', created_at: TIMESTAMP, updated_at: TIMESTAMP }]);
      return;
    }
    if (pathname === '/rest/v1/rpc/suggest_review_tags') {
      await json(200, [{ tag: 'leadership' }, { tag: 'research' }]);
      return;
    }
    if (pathname === '/functions/v1/chat' && method === 'POST') {
      const body = request.postDataJSON() as { message?: string };
      await json(200, body.message?.toLowerCase().includes('leadership')
        ? { message: 'Matching active review evidence: Maria Santos (student 27-1-12345, review 67015de8-1ce8-4ac4-8634-384bf5fb3821): "Demonstrated strong leadership and research skills."' }
        : { message: 'No matching active review evidence was found.' });
      return;
    }
    await json(200, []);
  });
}

test.beforeEach(async ({ page }) => {
  await installFacultyRoutes(page);
  await page.goto('/signin');
  await page.getByLabel('Email').fill('alex.morgan@example.edu');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  const signInResponse = page.waitForResponse((response) =>
    response.url().includes('/auth/v1/token') &&
    response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Sign In to Account' }).click();
  expect((await signInResponse).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/signin$/);
});

test('faculty can filter the student directory and see accurate pagination totals', async ({ page }) => {
  await page.setViewportSize({ width: 1365, height: 900 });
  const initialSearch = page.waitForResponse((response) =>
    response.url().includes('/rest/v1/rpc/search_students') &&
    response.request().method() === 'GET'
  );
  await page.goto('/faculty/students');
  expect((await initialSearch).status()).toBe(200);

  await expect(page.getByRole('heading', { name: 'Students' })).toBeVisible();
  await expect(page.getByText(initialDirectoryCount)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Maria Santos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juan Dela Cruz' })).toBeVisible();

  const search = page.getByRole('searchbox', {
    name: 'Search by student name or keyword',
  });
  await search.fill('leadership');
  await expect(page.getByRole('link', { name: 'Maria Santos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juan Dela Cruz' })).toHaveCount(0);
  await expect(page.getByText(filteredDirectoryCount)).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByText(initialDirectoryCount)).toBeVisible();

  await page.getByRole('combobox', { name: 'Filter by department' }).selectOption({
    label: 'Computer Science',
  });
  await expect(page.getByRole('link', { name: 'Maria Santos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juan Dela Cruz' })).toHaveCount(0);
  await expect(page.getByText(filteredDirectoryCount)).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByText(initialDirectoryCount)).toBeVisible();

  await page.getByRole('combobox', { name: 'Filter by review tag' }).selectOption({
    label: 'leadership',
  });
  await expect(page.getByRole('link', { name: 'Maria Santos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juan Dela Cruz' })).toHaveCount(0);
  await expect(page.getByText(filteredDirectoryCount)).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByText(initialDirectoryCount)).toBeVisible();

  await page.getByRole('combobox', { name: 'Filter by faculty contributor' }).selectOption('self');
  await expect(page.getByRole('link', { name: 'Maria Santos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juan Dela Cruz' })).toHaveCount(0);
  await expect(page.getByText(filteredDirectoryCount)).toBeVisible();

  const tableContainer = page.locator('#roster-results .table-wrap');
  await expect(tableContainer).toBeVisible();
  expect(
    await tableContainer.evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
});

test('clearing filters from an empty state restores the full directory', async ({ page }) => {
  await page.goto('/faculty/students');
  await expect(page.getByText(initialDirectoryCount)).toBeVisible();

  const department = page.getByRole('combobox', { name: 'Filter by department' });
  const tag = page.getByRole('combobox', { name: 'Filter by review tag' });
  const contributor = page.getByRole('combobox', { name: 'Filter by faculty contributor' });
  await department.selectOption({ label: 'Mathematics' });
  await tag.selectOption({ label: 'leadership' });
  await contributor.selectOption('self');
  await page.getByRole('searchbox', {
    name: 'Search by student name or keyword',
  }).fill('no-such-student-231');

  await expect(page.getByRole('heading', { name: 'No matching students' })).toBeVisible();
  await expect(page.getByText('0 entries')).toBeVisible();
  await expect(department).toHaveValue('98a12d0b-73c2-4e02-b7c9-aebc20e823de');
  await expect(tag).toHaveValue('leadership');
  await expect(contributor).toHaveValue('self');

  const results = page.getByRole('region', { name: 'Student results' });
  await results.getByRole('button', { name: 'Clear filters' }).click();

  await expect(page.getByRole('searchbox', {
    name: 'Search by student name or keyword',
  })).toHaveValue('');
  await expect(department).toHaveValue('');
  await expect(tag).toHaveValue('');
  await expect(contributor).toHaveValue('');
  await expect(page.getByRole('link', { name: 'Maria Santos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juan Dela Cruz' })).toBeVisible();
  await expect(page.getByText(initialDirectoryCount)).toBeVisible();
});

test('chat opens real student profiles through Browse Student', async ({ page }) => {
  await page.goto('/faculty/chat');
  await expect(page.getByRole('heading', { name: 'AI Chat Assistant' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Referenced student' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'View Full Profile' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Browse Student' }).click();
  await expect(page).toHaveURL('/faculty/students');
  await page.getByRole('link', { name: 'Maria Santos', exact: true }).click();

  await expect(page).toHaveURL(`/faculty/students/${STUDENT_ID}`);
  const basicInformation = page.getByRole('region', { name: 'Basic Information' });
  await expect(basicInformation.getByText('Maria Santos', { exact: true })).toBeVisible();
  await expect(basicInformation.getByText(studentProfile.student_id_number, { exact: true })).toBeVisible();
});

test('chat cites active review evidence and reports when no evidence matches', async ({ page }) => {
  await page.goto('/faculty/chat');
  await expect(page.getByRole('heading', { name: 'AI Chat Assistant' })).toBeVisible();

  const messageBox = page.getByRole('textbox', {
    name: 'Message to AI Chat Assistant',
  });
  await messageBox.fill('Which students have leadership experience?');

  const groundedResponse = page.waitForResponse((response) =>
    response.url().includes('/functions/v1/chat') &&
    response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Send Message' }).click();
  expect((await groundedResponse).status()).toBe(200);

  const evidenceReply = page.locator('.faculty-chat-message')
    .filter({ hasText: 'Matching active review evidence:' })
    .last();
  await expect(evidenceReply).toContainText('27-1-12345');
  await expect(evidenceReply).toContainText('67015de8-1ce8-4ac4-8634-384bf5fb3821');
  await expect(evidenceReply).toContainText('Maria Santos');
  await expect(evidenceReply).toContainText('Demonstrated strong leadership and research skills.');

  await messageBox.fill('Which students have superconducting fusion expertise?');
  const noEvidenceResponse = page.waitForResponse((response) =>
    response.url().includes('/functions/v1/chat') &&
    response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Send Message' }).click();
  expect((await noEvidenceResponse).status()).toBe(200);

  const noEvidenceReply = page.locator('.faculty-chat-message')
    .filter({ hasText: 'No matching active review evidence was found.' })
    .last();
  await expect(noEvidenceReply).toBeVisible();
  const replyText = await noEvidenceReply.innerText();
  expect(replyText).not.toContain('Maria Santos');
  expect(replyText).not.toContain('Juan Dela Cruz');
  expect(replyText).not.toContain('27-1-12345');
});