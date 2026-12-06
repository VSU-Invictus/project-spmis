# Playwright E2E tests

The end-to-end tests live in `app/e2e` and run against the Vite development server. Playwright starts the server automatically when you run the tests.

From the repository root, install the browser once and run the suite:

```sh
npm --prefix app ci
npx --prefix app playwright install chromium
npm --prefix app run test:e2e
```

To work with Playwright's interactive UI:

```sh
npm --prefix app run test:e2e:ui
```

Or run these commands from `app/` after changing into that directory:

```sh
npx playwright install chromium
npm run test:e2e
npm run test:e2e:ui
```

Add new Playwright specs to this directory. The configured `baseURL` is `http://127.0.0.1:4175`.
