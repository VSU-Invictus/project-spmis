import { expect, test } from '@playwright/test';

test('the app boots and renders the sign-in page', async ({ page }) => {
  await page.goto('/signin');

  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
});
