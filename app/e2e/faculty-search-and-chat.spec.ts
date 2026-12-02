import { expect, test } from '@playwright/test';

const initialDirectoryCount = 'Page 1 of 1 · 2 entries';
const filteredDirectoryCount = 'Page 1 of 1 · 1 entry';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('spmis-mock-role', 'active');
  });
});

test('faculty can filter the student directory and see accurate pagination totals', async ({ page }) => {
  await page.setViewportSize({ width: 1365, height: 900 });
  await page.goto('/faculty/students');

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