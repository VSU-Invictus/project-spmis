import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('spmis-mock-role', 'admin');
  });
});

test('admin CRUD actions are recorded in the paginated audit log', async ({ page }) => {
  const departmentName = `QA${'W'.repeat(100)}`;
  const programName = 'QA Synthetic Program';

  await page.goto('/admin/departments', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Departments' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Department' }).click();
  const departmentDialog = page.getByRole('dialog');
  await departmentDialog.getByLabel('Department Name').fill(departmentName);
  const departmentResponse = page.waitForResponse(response =>
    response.url().includes('/rest/v1/departments') &&
    response.request().method() === 'POST',
  );
  await departmentDialog.getByRole('button', { name: 'Add Department' }).click();
  expect((await departmentResponse).status()).toBe(201);
  const departmentRow = page.getByRole('row').filter({ hasText: departmentName });
  await expect(departmentRow).toContainText('Approved');

  await page.getByRole('link', { name: 'Programs' }).click();
  await expect(page.getByRole('heading', { name: 'Programs' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Program' }).click();
  const programDialog = page.getByRole('dialog');
  await programDialog.getByLabel('Program Name').fill(programName);
  const programResponse = page.waitForResponse(response =>
    response.url().includes('/rest/v1/programs') &&
    response.request().method() === 'POST',
  );
  await programDialog.getByRole('button', { name: 'Add Program' }).click();
  expect((await programResponse).status()).toBe(201);
  const programRow = page.getByRole('row').filter({ hasText: programName });
  await expect(programRow).toContainText('Approved');

  await page.getByRole('link', { name: 'Students' }).click();
  await expect(page.getByRole('heading', { name: 'Student Roster' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Student' }).click();
  const studentDialog = page.getByRole('dialog');
  await studentDialog.getByLabel('Student ID').fill('27-9-54321');
  await studentDialog.getByLabel('First Name').fill('QA');
  await studentDialog.getByLabel('Last Name').fill('Student');
  await studentDialog.getByLabel('Program').selectOption({ label: programName });
  const studentResponse = page.waitForResponse(response =>
    response.url().includes('/rest/v1/student_profiles') &&
    response.request().method() === 'POST',
  );
  await studentDialog.getByRole('button', { name: 'Save Student' }).click();
  expect((await studentResponse).status()).toBe(201);
  const createdStudentRow = page.getByRole('row').filter({ hasText: '27-9-54321' });
  await expect(createdStudentRow).toContainText(programName);

  const reviewedStudentRow = page.getByRole('row').filter({ hasText: 'Maria' });
  await reviewedStudentRow.getByRole('button', { name: 'Remove' }).click();
  const deleteDialog = page.getByRole('dialog');
  const deleteResponse = page.waitForResponse(response =>
    response.url().includes('/rest/v1/student_profiles') &&
    response.request().method() === 'DELETE',
  );
  await deleteDialog.getByRole('button', { name: 'Confirm' }).click();
  expect((await deleteResponse).status()).toBe(409);
  await expect(deleteDialog).toContainText('Cannot remove this student because it is still referenced by other records.');
  await expect(reviewedStudentRow).toBeVisible();
  await deleteDialog.getByRole('button', { name: 'Cancel' }).click();

  const auditLogResponse = page.waitForResponse(response =>
    response.url().includes('/rest/v1/audit_log_entries') &&
    response.request().method() === 'GET',
  );
  await page.getByRole('link', { name: 'Audit Log' }).click();
  expect((await auditLogResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/admin\/audit-logs$/);
  await expect(page.getByRole('heading', { name: 'Audit Log', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'department.created' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'program.created' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'student.created' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Performed By' })).toBeVisible();
  for (const action of ['department.created', 'program.created', 'student.created']) {
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: action, exact: true }) });
    await expect(row.getByRole('cell', { name: 'SPMIS Administrator admin' })).toBeVisible();
  }
  await expect(page.getByRole('cell', { name: 'Alex Reyes faculty' })).toBeVisible();
  await expect(page.getByRole('row', { name: /review\.created/ }).getByRole('cell').last())
    .toHaveText('{"status":"active"}');
  await expect(page.getByText('Page 1 of 1 · 4 audit entries')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();

  const search = page.getByRole('searchbox', { name: 'Search by action or entity type' });
  await search.fill('department');
  await expect(page.getByRole('cell', { name: 'department.created' })).toBeVisible();
  await expect(page.getByText(/Page 1 of 1.*1 audit entry/)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'program.created' })).toHaveCount(0);

  const metadataHeader = page.getByRole('columnheader', { name: 'Event Metadata' });
  const metadataCell = page.getByRole('row', { name: /department\.created/ }).getByRole('cell').last();
  const tableWrapper = page.locator('.admin-audit-table');
  const themeToggle = page.getByRole('button', { name: 'Toggle theme' });
  await expect(metadataCell).toHaveText(JSON.stringify({ name: departmentName }));
  for (const theme of ['dark', 'light']) {
    await page.setViewportSize({ width: 1280, height: 900 });
    const root = page.locator('html');
    if (await root.getAttribute('data-theme') !== theme) await themeToggle.click();
    await expect(root).toHaveAttribute('data-theme', theme);
    await expect(metadataHeader).toHaveCSS('text-align', 'center');
    await expect(metadataCell).toHaveCSS('text-align', 'center');

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const scrollableWidth = await tableWrapper.evaluate(wrapper => wrapper.scrollWidth - wrapper.clientWidth);
      if (width === 1280) {
        expect(scrollableWidth).toBeLessThanOrEqual(1);
      } else {
        expect(scrollableWidth).toBeGreaterThan(0);
        await tableWrapper.evaluate(wrapper => { wrapper.scrollLeft = wrapper.scrollWidth; });
        await expect(metadataCell).toBeInViewport();
      }

      const lines = await metadataCell.evaluate(cell => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const bounds = cell.getBoundingClientRect();
        const rects = [...range.getClientRects()];
        return {
          count: rects.length,
          fits: rects.every(rect => rect.left >= bounds.left && rect.right <= bounds.right),
        };
      });
      expect(lines.count).toBeGreaterThan(1);
      expect(lines.fits).toBe(true);
      expect(await metadataHeader.evaluate(header => header.scrollWidth <= header.clientWidth)).toBe(true);
    }
  }
});
