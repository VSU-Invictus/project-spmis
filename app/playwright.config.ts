import { defineConfig, devices } from '@playwright/test';

const port = 4173;
const mockAuthPort = 4174;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: '**/admin-crud-audit.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium-admin-mock',
      testMatch: '**/admin-crud-audit.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://127.0.0.1:${mockAuthPort}`,
      },
    },
  ],
  webServer: [
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
      url: `http://127.0.0.1:${port}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321',
        VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'mock-anon-key',
        VITE_USE_MOCK_AUTH: process.env.VITE_USE_MOCK_AUTH ?? 'false',
      },
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${mockAuthPort} --strictPort`,
      url: `http://127.0.0.1:${mockAuthPort}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        VITE_SUPABASE_URL: 'http://127.0.0.1:4010',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'mock-anon-key',
        VITE_USE_MOCK_AUTH: 'true',
      },
    },
  ],
});
