import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'e2e-test-password';
const TIMESTAMP = '2026-12-02T00:00:00.000Z';
const DEPARTMENT_ID = '5c52a935-befa-4e5f-8bc9-ef4ea9bf5ccb';
const PROGRAM_ID = '8ef76d5f-e6b2-49aa-a627-171dee1b8b65';

interface Profile {
  id: string;
  email: string;
  full_name: string;
  department_id: string;
  role: 'faculty' | 'admin';
  status: 'active';
  created_at: string;
  updated_at: string;
}

interface RegistrationPayload {
  student_id_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  program_id: string;
}

interface Application {
  id: string;
  type: 'student_registration';
  payload: RegistrationPayload;
  status: 'pending' | 'approved';
  submitted_by: string;
  decided_by: string | null;
  decision_reason: string | null;
  created_at: string;
  decided_at: string | null;
}

interface Student {
  id: string;
  student_id_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  program_id: string;
  program_name: string;
  registration_source: string;
  visible_review_tags: string[];
  created_at: string;
  updated_at: string;
}

interface ReviewDocument {
  blocks: Array<{
    type: 'paragraph';
    content: Array<{ text: string; bold?: boolean; italic?: boolean }>;
  }>;
}

interface Review {
  id: string;
  student_id: string;
  owner_id: string;
  author_name: string;
  author_department_name: string;
  body_text: string;
  body_document: ReviewDocument;
  status: 'active' | 'hidden';
  tags: string[];
  attachments: [];
  created_at: string;
  updated_at: string;
}

interface Revision {
  id: string;
  review_id: string;
  body_text_snapshot: string;
  edited_by: string;
  edited_at: string;
  body_document_snapshot: ReviewDocument;
  tags_snapshot: string[];
}

interface BackendState {
  faculty: Profile;
  peerFaculty: Profile;
  admin: Profile;
  applications: Application[];
  students: Student[];
  reviews: Review[];
  revisions: Revision[];
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers':
    'authorization,apikey,content-type,prefer,x-client-info,x-supabase-api-version',
  'access-control-expose-headers': 'content-range',
};

const DEPARTMENTS = [{
  id: DEPARTMENT_ID,
  name: 'Computer Science',
  status: 'approved',
  proposed_by: null,
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
}];

const PROGRAMS = [{
  id: PROGRAM_ID,
  name: 'Bachelor of Science in Computer Science',
  status: 'approved',
  proposed_by: null,
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
}];

function createState(): BackendState {
  const faculty: Profile = {
    id: randomUUID(),
    email: 'faculty.e2e@example.test',
    full_name: 'E2E Faculty Reviewer',
    department_id: DEPARTMENT_ID,
    role: 'faculty',
    status: 'active',
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  };

  return {
    faculty,
    peerFaculty: {
      ...faculty,
      id: randomUUID(),
      email: 'peer.e2e@example.test',
      full_name: 'E2E Faculty Peer',
    },
    admin: {
      id: randomUUID(),
      email: 'admin.e2e@example.test',
      full_name: 'E2E Administrator',
      department_id: DEPARTMENT_ID,
      role: 'admin',
      status: 'active',
      created_at: TIMESTAMP,
      updated_at: TIMESTAMP,
    },
    applications: [],
    students: [],
    reviews: [],
    revisions: [],
  };
}

function encodeBase64Url(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function makeJwt(profile: Profile): string {
  const now = Math.floor(Date.now() / 1000);

  return [
    encodeBase64Url({ alg: 'HS256', typ: 'JWT' }),
    encodeBase64Url({
      aud: 'authenticated',
      exp: now + 3600,
      iat: now,
      sub: profile.id,
      email: profile.email,
      role: 'authenticated',
    }),
    'e2e-signature',
  ].join('.');
}

function getCaller(authHeader: string | undefined, state: BackendState): Profile | null {
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice('Bearer '.length).split('.');
  if (token.length < 2) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(token[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    ) as { sub?: string };

    return [state.faculty, state.peerFaculty, state.admin].find((profile) => profile.id === payload.sub) ?? null;
  } catch {
    return null;
  }
}

function extractText(document: ReviewDocument): string {
  return document.blocks
    .map((block) => block.content.map((run) => run.text).join(''))
    .join('\n');
}

function activeTags(state: BackendState, studentId: string): string[] {
  return [...new Set(
    state.reviews
      .filter((review) => review.student_id === studentId && review.status === 'active')
      .flatMap((review) => review.tags),
  )];
}

async function installApiRoutes(page: Page, state: BackendState): Promise<void> {
  await page.route(/\/(auth|rest|functions)\/v1\//, async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const { pathname } = url;

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    const json = (
      status: number,
      body: unknown,
      headers: Record<string, string> = {},
    ) => route.fulfill({
      status,
      headers: {
        ...CORS_HEADERS,
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    });

    const authUser = (profile: Profile) => ({
      id: profile.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: profile.email,
      email_confirmed_at: TIMESTAMP,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { full_name: profile.full_name },
      created_at: profile.created_at,
      updated_at: profile.updated_at,
    });

    if (pathname === '/auth/v1/token' && method === 'POST') {
      const body = (request.postDataJSON() ?? {}) as {
        email?: string;
        password?: string;
      };
      const profile = [state.faculty, state.peerFaculty, state.admin].find(
        (candidate) =>
          candidate.email === String(body.email ?? '').trim().toLowerCase(),
      );

      if (!profile || body.password !== PASSWORD) {
        await json(400, {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
        });
        return;
      }

      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      await json(200, {
        access_token: makeJwt(profile),
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: expiresAt,
        refresh_token: `e2e-refresh-${profile.id}`,
        user: authUser(profile),
      });
      return;
    }

    const caller = getCaller(request.headers()['authorization'], state);

    if (pathname === '/auth/v1/user' && method === 'GET') {
      if (!caller) {
        await json(401, { message: 'Unauthorized' });
        return;
      }
      await json(200, authUser(caller));
      return;
    }

    if (pathname === '/auth/v1/logout' && method === 'POST') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    if (!caller) {
      await json(401, { code: 'UNAUTHORIZED', message: 'Authentication is required.' });
      return;
    }

    if (pathname === '/rest/v1/rpc/get_own_profile' && method === 'GET') {
      await json(200, caller);
      return;
    }

    if (pathname === '/rest/v1/programs' && method === 'GET') {
      await json(200, PROGRAMS);
      return;
    }

    if (pathname === '/rest/v1/departments' && method === 'GET') {
      await json(200, DEPARTMENTS);
      return;
    }

    if (pathname === '/rest/v1/faculty_profiles' && method === 'GET') {
      const idFilter = url.searchParams.get('id');
      const profiles = [state.faculty, state.peerFaculty, state.admin].filter(
        (profile) => !idFilter?.startsWith('eq.') || profile.id === idFilter.slice(3),
      );
      await json(200, profiles, {
        'content-range': profiles.length
          ? `0-${profiles.length - 1}/${profiles.length}`
          : '*/0',
      });
      return;
    }

    if (pathname === '/rest/v1/audit_log_entries' && method === 'GET') {
      await json(200, [], { 'content-range': '*/0' });
      return;
    }

    if (pathname === '/rest/v1/approval_queue_items' && method === 'POST') {
      if (caller.role !== 'faculty') {
        await json(403, { code: 'FORBIDDEN', message: 'Active faculty required.' });
        return;
      }

      const body = (request.postDataJSON() ?? {}) as {
        type?: string;
        payload?: Partial<RegistrationPayload>;
      };
      const payload = body.payload;

      if (
        body.type !== 'student_registration' ||
        !payload ||
        typeof payload.student_id_number !== 'string' ||
        typeof payload.first_name !== 'string' ||
        typeof payload.last_name !== 'string' ||
        payload.program_id !== PROGRAM_ID
      ) {
        await json(422, { code: 'VALIDATION_ERROR', message: 'Invalid registration application.' });
        return;
      }

      const application: Application = {
        id: randomUUID(),
        type: 'student_registration',
        payload: {
          student_id_number: payload.student_id_number,
          first_name: payload.first_name,
          middle_name: payload.middle_name ?? null,
          last_name: payload.last_name,
          program_id: payload.program_id,
        },
        status: 'pending',
        submitted_by: caller.id,
        decided_by: null,
        decision_reason: null,
        created_at: new Date().toISOString(),
        decided_at: null,
      };
      state.applications.push(application);
      await json(201, [application]);
      return;
    }

    if (pathname === '/rest/v1/approval_queue_items' && method === 'GET') {
      if (caller.role !== 'admin') {
        await json(403, { code: 'FORBIDDEN', message: 'Admin role required.' });
        return;
      }

      const type = url.searchParams.get('type')?.replace(/^eq\./, '');
      const status = url.searchParams.get('status')?.replace(/^eq\./, '');
      const applications = state.applications.filter((application) =>
        (!type || application.type === type) &&
        (!status || application.status === status),
      );
      await json(200, applications);
      return;
    }

    if (pathname === '/functions/v1/approvals' && method === 'POST') {
      if (caller.role !== 'admin') {
        await json(403, { code: 'FORBIDDEN', message: 'Admin role required.' });
        return;
      }

      const body = (request.postDataJSON() ?? {}) as {
        decision?: string;
        application_ids?: unknown[];
      };
      const ids = (body.application_ids ?? []).filter(
        (id): id is string => typeof id === 'string',
      );
      const selected = state.applications.filter((application) => ids.includes(application.id));

      if (
        body.decision !== 'approve' ||
        ids.length === 0 ||
        selected.length !== ids.length ||
        selected.some((application) => application.status !== 'pending')
      ) {
        await json(409, { code: 'INVALID_STATE', message: 'Application is not pending.' });
        return;
      }

      for (const application of selected) {
        application.status = 'approved';
        application.decided_by = caller.id;
        application.decided_at = new Date().toISOString();

        state.students.push({
          id: randomUUID(),
          ...application.payload,
          program_name: PROGRAMS[0].name,
          registration_source: 'faculty_applied',
          visible_review_tags: [],
          created_at: application.decided_at,
          updated_at: application.decided_at,
        });
      }

      await json(200, selected);
      return;
    }

    if (pathname === '/rest/v1/rpc/search_students' && method === 'GET') {
      if (caller.role !== 'faculty') {
        await json(403, { code: 'FORBIDDEN', message: 'Active faculty required.' });
        return;
      }

      const query = (url.searchParams.get('query') ?? '').toLowerCase();
      const students = state.students
        .filter((student) => {
          const searchableText = [
            student.first_name,
            student.middle_name,
            student.last_name,
            student.student_id_number,
          ]
            .filter((value): value is string => Boolean(value))
            .join(' ')
            .toLowerCase();

          return !query || searchableText.includes(query);
        })
        .map((student) => ({
          ...student,
          visible_review_tags: activeTags(state, student.id),
        }));

      await json(200, students, {
        'content-range': students.length
          ? `0-${students.length - 1}/${students.length}`
          : '*/0',
      });
      return;
    }

    if (pathname === '/rest/v1/rpc/get_student_by_id' && method === 'GET') {
      const studentId = url.searchParams.get('p_student_id');
      await json(200, state.students.find((student) => student.id === studentId) ?? null);
      return;
    }

    if (pathname === '/rest/v1/rpc/suggest_review_tags' && method === 'GET') {
      await json(200, [{ tag: 'research' }]);
      return;
    }

    if (pathname === '/rest/v1/review_details' && method === 'GET') {
      const studentId = url.searchParams.get('student_id')?.replace(/^eq\./, '');
      const status = url.searchParams.get('status')?.replace(/^eq\./, '');
      const reviews = state.reviews.filter((review) =>
        (!studentId || review.student_id === studentId) &&
        (!status || review.status === status) &&
        (review.status === 'active' || review.owner_id === caller.id),
      );
      await json(200, reviews);
      return;
    }

    if (pathname === '/rest/v1/review_revisions' && method === 'GET') {
      const reviewId = url.searchParams.get('review_id')?.replace(/^eq\./, '');
      await json(200, state.revisions.filter((revision) => revision.review_id === reviewId));
      return;
    }

    if (pathname === '/functions/v1/reviews' && method === 'POST') {
      if (caller.role !== 'faculty') {
        await json(403, { code: 'FORBIDDEN', message: 'Active faculty required.' });
        return;
      }

      const body = (request.postDataJSON() ?? {}) as {
        student_id?: string;
        body_document?: ReviewDocument;
        tags?: string[];
      };
      const student = state.students.find((entry) => entry.id === body.student_id);

      if (!student || !body.body_document) {
        await json(422, { code: 'VALIDATION_ERROR', message: 'Invalid review.' });
        return;
      }

      const now = new Date().toISOString();
      const review: Review = {
        id: randomUUID(),
        student_id: student.id,
        owner_id: caller.id,
        author_name: caller.full_name,
        author_department_name: 'Computer Science',
        body_text: extractText(body.body_document),
        body_document: body.body_document,
        status: 'active',
        tags: [...new Set((body.tags ?? []).map((tag) => tag.trim().toLowerCase()))],
        attachments: [],
        created_at: now,
        updated_at: now,
      };
      state.reviews.push(review);
      await json(201, review);
      return;
    }

    const statusMatch = pathname.match(/^\/functions\/v1\/reviews\/([^/]+)\/status$/);
    if (statusMatch && method === 'POST') {
      const review = state.reviews.find((entry) => entry.id === statusMatch[1]);

      if (!review) {
        await json(404, { code: 'NOT_FOUND', message: 'Review not found.' });
        return;
      }
      if (review.owner_id !== caller.id) {
        await json(403, { code: 'FORBIDDEN', message: 'Review owner required.' });
        return;
      }

      const body = (request.postDataJSON() ?? {}) as { action?: string };
      if (body.action !== 'hide' && body.action !== 'unhide') {
        await json(422, { code: 'VALIDATION_ERROR', message: 'Invalid review action.' });
        return;
      }

      review.status = body.action === 'hide' ? 'hidden' : 'active';
      review.updated_at = new Date().toISOString();
      await json(200, { id: review.id, status: review.status });
      return;
    }

    const reviewMatch = pathname.match(/^\/functions\/v1\/reviews\/([^/]+)$/);
    if (reviewMatch && method === 'PATCH') {
      const review = state.reviews.find((entry) => entry.id === reviewMatch[1]);

      if (!review) {
        await json(404, { code: 'NOT_FOUND', message: 'Review not found.' });
        return;
      }
      if (review.owner_id !== caller.id) {
        await json(403, { code: 'FORBIDDEN', message: 'Review owner required.' });
        return;
      }

      const body = (request.postDataJSON() ?? {}) as {
        body_document?: ReviewDocument;
        tags?: string[];
      };
      if (!body.body_document) {
        await json(422, { code: 'VALIDATION_ERROR', message: 'Review text is required.' });
        return;
      }

      state.revisions.unshift({
        id: randomUUID(),
        review_id: review.id,
        body_text_snapshot: review.body_text,
        edited_by: caller.id,
        edited_at: new Date().toISOString(),
        body_document_snapshot: review.body_document,
        tags_snapshot: [...review.tags],
      });
      review.body_document = body.body_document;
      review.body_text = extractText(body.body_document);
      review.tags = [...new Set((body.tags ?? review.tags).map((tag) => tag.trim().toLowerCase()))];
      review.updated_at = new Date().toISOString();
      await json(200, review);
      return;
    }

    await json(501, {
      code: 'UNMOCKED_ENDPOINT',
      message: `No E2E route stub for ${method} ${pathname}`,
    });
  });
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/signin');
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In to Account' }).click();
}

async function signInAs(page: Page, email: string): Promise<void> {
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await signIn(page, email);
}

test('faculty can register a student, get admin approval, and create, edit, hide, and unhide a review', async ({ page }) => {
  const state = createState();
  await installApiRoutes(page, state);

  const suffix = randomUUID().slice(0, 8);
  const student = {
    idNumber: `E2E-${randomUUID()}`,
    firstName: 'Taylor',
    lastName: `Lifecycle-${suffix}`,
  };
  const fullName = `${student.firstName} ${student.lastName}`;
  const reviewText = 'Demonstrated thoughtful research and reliable collaboration.';
  const updatedReviewText = 'Demonstrated excellent research and thoughtful collaboration.';
  const tag = `e2e-${suffix}`;

  await signIn(page, state.faculty.email);
  await expect(page).toHaveURL(/\/faculty\/dashboard$/);
  await page.goto('/faculty/students');

  await page.getByRole('button', { name: 'Register Student' }).click();
  await page.getByLabel('Student ID number').fill(student.idNumber);
  await page.getByLabel('First name').fill(student.firstName);
  await page.getByLabel('Last name').fill(student.lastName);
  await page.getByLabel('Program').selectOption({ label: PROGRAMS[0].name });

  const registrationResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/rest/v1/approval_queue_items' &&
    response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit application' }).click();

  const registrationResponse = await registrationResponsePromise;
  expect(registrationResponse.status()).toBe(201);
  const [application] = await registrationResponse.json() as Application[];
  expect(application.status).toBe('pending');
  await expect(page.getByText(
    'Student registration application submitted! Awaiting administrator approval.',
  )).toBeVisible();

  await signInAs(page, state.admin.email);
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await page.goto('/admin/applications');
  await page.getByRole('button', { name: 'Student Registrations', exact: true }).click();
  await page.getByRole('checkbox', { name: `Select application: ${fullName}` }).check();

  const approvalResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/functions/v1/approvals' &&
    response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Approve', exact: true }).click();

  const approvalResponse = await approvalResponsePromise;
  expect(approvalResponse.status()).toBe(200);
  expect(state.students).toHaveLength(1);
  expect(state.students[0]).toMatchObject({
    first_name: student.firstName,
    last_name: student.lastName,
  });

  await signInAs(page, state.faculty.email);
  await expect(page).toHaveURL(/\/faculty\/dashboard$/);
  await page.goto('/faculty/students');
  await page.getByRole('searchbox', {
    name: 'Search by student name or keyword',
  }).fill(fullName);

  const studentRow = page.getByRole('row').filter({ hasText: fullName });
  await expect(studentRow).toBeVisible();
  await studentRow.getByRole('link', { name: /Write review/ }).click();
  await expect(page).toHaveURL(/\/faculty\/students\/[^/]+\/new-review$/);
  await expect(page.locator('[data-student-name]')).toHaveText(fullName);

  const editor = page.locator('#review-editor');
  await editor.fill(reviewText);
  await editor.press('ControlOrMeta+A');
  await page.getByRole('button', { name: 'Bold' }).click();

  await page.locator('#review-tag-input').fill(tag);
  await page.locator('#review-tag-input').press('Enter');

  const createReviewResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/functions/v1/reviews' &&
    response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Publish review' }).click();

  const createReviewResponse = await createReviewResponsePromise;
  expect(createReviewResponse.status()).toBe(201);
  const createdReview = await createReviewResponse.json() as Review;
  expect(createdReview.author_name).toBe(state.faculty.full_name);

  await page.waitForURL(/\/faculty\/students\/[^/]+$/);
  const reviewCard = page.getByTestId(`review-card-${createdReview.id}`);
  await expect(reviewCard.getByRole('heading', {
    name: `${state.faculty.full_name} · You`,
  })).toBeVisible();
  await expect(reviewCard).toContainText(reviewText);
  await expect(reviewCard.locator('strong')).toContainText(reviewText);
  await expect(page.locator('[data-student-tags]')).toContainText(tag);

  await reviewCard.getByRole('button', { name: 'Review options' }).click();
  await reviewCard.getByRole('menuitem', { name: 'Edit' }).click();
  await page.locator('#review-editor').fill(updatedReviewText);

  const updateReviewResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === `/functions/v1/reviews/${createdReview.id}` &&
    response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();

  const updateReviewResponse = await updateReviewResponsePromise;
  expect(updateReviewResponse.status()).toBe(200);
  await expect(reviewCard).toContainText(updatedReviewText);

  const history = reviewCard.locator('details');
  await expect(history.locator('summary')).toContainText('Edit history (1)');
  await history.locator('summary').click();
  await expect(history).toContainText(reviewText);

  const profilePath = `/faculty/students/${createdReview.student_id}`;
  const hideButton = reviewCard.getByRole('button', { name: 'Hide review', exact: true });
  const unhideButton = reviewCard.getByRole('button', { name: 'Unhide review', exact: true });
  const optionsButton = reviewCard.getByRole('button', { name: 'Review options' });

  await page.setViewportSize({ width: 375, height: 812 });
  await hideButton.scrollIntoViewIfNeeded();
  await expect(hideButton).toBeInViewport({ ratio: 0.99 });
  await expect(optionsButton).toBeInViewport({ ratio: 0.99 });
  const controlsFit = await reviewCard.evaluate((card) => {
    const bounds = card.getBoundingClientRect();
    return Array.from(card.querySelectorAll('.review-header-right button:not([role="menuitem"])')).every((button) => {
      const control = button.getBoundingClientRect();
      return control.left >= bounds.left && control.right <= bounds.right;
    });
  });
  expect(controlsFit).toBe(true);

  await optionsButton.press('Shift+Tab');
  await expect(hideButton).toBeFocused();
  const hideResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === `/functions/v1/reviews/${createdReview.id}/status` &&
    response.request().method() === 'POST',
  );
  await page.keyboard.press('Enter');

  const hideResponse = await hideResponsePromise;
  expect(hideResponse.status()).toBe(200);
  expect(await hideResponse.json()).toMatchObject({
    id: createdReview.id,
    status: 'hidden',
  });
  await expect(reviewCard).toContainText('Hidden · Only you');
  await expect(page.getByText('Review hidden from public roster.')).toBeVisible();
  await expect(page.locator('[data-student-tags]')).not.toContainText(tag);

  await page.reload();
  await expect(reviewCard).toContainText('Hidden · Only you');
  await expect(unhideButton).toBeVisible();

  await signInAs(page, state.peerFaculty.email);
  await page.goto(profilePath);
  await expect(page.getByText('No visible reviews yet. Be the first to write one.')).toBeVisible();
  await expect(reviewCard).toHaveCount(0);

  await signInAs(page, state.faculty.email);
  await page.goto(profilePath);
  await unhideButton.click();
  await expect(reviewCard).toContainText('Active');
  await page.reload();
  await expect(hideButton).toBeVisible();
  await expect(reviewCard).toContainText(updatedReviewText);
});
