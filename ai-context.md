# SPMIS Project Context & AI Rules

## 1. Source of Truth (Hierarchical)
When resolving conflicts, AI agents must evaluate directives in this strict order:
1. **`README.md`** — the master 17-section authoritative specification (domain rules, data model, sitemap, assumptions log). Treat it as the ultimate source of truth for *what the system is*.
2. **`contract/openapi.yaml` (`v2.0.0`)** — the single source of truth for all 33 callable PostgREST, RPC, and Edge Function operations, request/response schemas, and error envelopes (`contract/generated/schema.d.ts` is generated from it and must never be hand-edited).
3. **Minutes of the Meeting (MoM)** — binding project decisions, stored as `docs/minutes/mom-0N/mom-0N.md` (+ signed `.pdf`), currently **MoM #1–#13** (26 Aug – 22 Nov 2026). Per README §13, the Project Manager holds the tiebreak on contract disputes; MoM decisions govern project process, priorities, and UI/UX direction, and supersede the spec where the two conflict.
4. **`docs/DESIGN_SYSTEM.md`** — the official token, spacing, and typographic standard.
5. **`mockup/pages/design-system.html`** — the living, interactive style guide. Consult it for `.ui-*` primitives before inventing new components. Its React port is `app/src/pages/StyleguidePage.tsx` (`/styleguide`).
6. **This `ai-context.md` file.**

---

## 2. Repo Map & Structural Constraints
Top level: `README.md`, `ai-context.md`, `.gitignore`, `.github/`, `app/`, `contract/`, `docs/`, `mockup/`, `supabase/`.

* **`contract/` — API Contract (`v2.0.0`, evolved from frozen `v1.0.0` → `v1.1.0` → `v2.0.0`).**
  * `openapi.yaml` defines all **33 curated operations** (original 27 `v1.0.0` operations, `v1.1.0` Admin CRUD `deleteStudent`, `createFacultyByAdmin`, `deleteFaculty`, `v2.0.0` `#213` faculty onboarding & invitations `listFacultyOnboardingDepartments`, `completeFacultyOnboarding`, `inviteFaculty`, plus `#270` optional `id` query filters on `listDepartments` / `listPrograms` for targeted delete verification):
    * **Faculty Onboarding:** `listFacultyOnboardingDepartments`, `completeFacultyOnboarding`, `inviteFaculty`
    * **Profiles & Auth:** `getOwnProfile`, `updateOwnProfile`, `listFaculty`, `createFacultyByAdmin`, `updateFacultyByAdmin`, `deleteFaculty`
    * **Student Directory & Search:** `searchStudents`, `getStudentById`, `createStudentDirect`, `updateStudent`, `deleteStudent`
    * **Academic Taxonomy:** `listDepartments`, `createDepartment`, `updateDepartment`, `deleteDepartment`, `listPrograms`, `createProgram`, `updateProgram`, `deleteProgram`
    * **Reviews, Tags & History:** `listStudentReviews`, `createReview`, `updateReview`, `setReviewStatus`, `listReviewRevisions`, `listTags`
    * **Approval Queues:** `listApprovalQueueItems`, `submitApplication`, `decideApplications`
    * **AI Chat Assistant & Audit:** `askChatbot`, `listAuditLogs`
  * `generated/schema.d.ts` contains the `openapi-typescript` (`7.13.0`) types verified in CI by `contract/check-generated.mjs`.
  * `collection/` contains `spmis-contract.postman_collection.json` and `spmis-prism.postman_environment.json` (original 27-operation Prism contract suite) plus `spmis-instructor-demos.postman_collection.json` and `spmis-supabase-local.postman_environment.json` for local Supabase RLS/validation demos.
* **`app/` — React SPA Workspace (`spmis-app`).**
  * `app/.env.example` documents browser-public `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_SITE_URL` (`app/src/lib/supabase.ts` checks `VITE_SUPABASE_PUBLISHABLE_KEY ?? VITE_SUPABASE_ANON_KEY`). **Never** put `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `sb_secret_*`, or OAuth client secrets in `app/.env*`.
  * `app/server/redoc-spec.html` is the pre-built Redoc bundle served strictly via the authenticated `/api/docs` Vercel Serverless Function (`app/api/docs.ts`, validating the caller's Supabase Bearer token against `/auth/v1/user`) and rendered into `<iframe srcDoc>` by `app/src/routes/docs/DocsPage.tsx` (kept outside both `app/public/` and `app/src/` so it is never publicly downloadable as a static asset or JS chunk).
* **`supabase/` — Implemented Backend Database, RLS & Edge Functions (M3 Complete).**
  * `supabase/.env.example` defines server-only `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` for Edge Functions and local Supabase Auth.
  * Implemented subdirectories:
    * `supabase/migrations/` — 25 versioned SQL migrations (tables, constraints, triggers, `service_role`-locked transactional RPCs, RLS policies, persistent chat rate limiter, and supported Auth faculty onboarding/invitation workflows).
    * `supabase/functions/` — 5 Edge Functions (`reviews`, `chat`, `approvals`, `faculty-invitations`, `faculty-onboarding`) + `_shared/` utilities and offline Deno unit test suites (`*.test.ts`).
    * `supabase/tests/` — 14 pgTAP SQL test suites (`01`–`14`) + `database/issue_152.test.sql` + `integration/faculty-invitations.mjs`.
    * `supabase/seed.sql` — synthetic local/CI fixtures with distinct Auth users and pending faculty profiles.
* **`mockup/` — Static M1 Mockup (Locked Structure).**
  * Per MoM #4, the mockup folder structure is locked and a strict **one-file-per-route** rule applies. Do NOT add React, bundlers, or new top-level folders inside `mockup/`.
* **`docs/` — Documentation, Contract Decisions, QA Logs & Changelog.**
  * `docs/contract-decisions.md` records architectural decisions and trade-offs for the OpenAPI contract (`v1.0.0`, `v1.1.0`, `v2.0.0`).
  * `docs/api/` holds QA endpoint test logs (`faculty-admin-api-tests.md`), manual `#213` E2E results (`issue-213-e2e-results.md`), and E2E test specifications (`e2e-test-cases.md`).
  * `docs/qa/` holds the Milestone 5 consolidated 12-Point QA Pass report and prioritized follow-up backlog (`m5-12-point-qa-report.md`).
  * `docs/change log/CHANGELOG.md` (Keep a Changelog format; update under `[Unreleased]` alongside relevant PRs per MoM #6).
* **`.github/workflows/ci.yml` — Automated CI Merge Gate (5 Jobs).**
  * Runs five required status check jobs on PRs and pushes to `main`, `staging`, `dev`, `feat/**`, `fix/**`, and `qa/**`:
    1. `Edge Function Tests` (`edge-functions` — Deno `v2.x`, offline `--cached-only --lock=deno.lock --allow-env --deny-net`).
    2. `Database Migrations & pgTAP Tests` (`database` — Supabase CLI `3.4.0`, `supabase start`, `supabase test db`).
    3. `Contract Lint, Check & Docs` (`contract` — `contract:lint`, `contract:check`, `contract:docs` + freshness diff + Redoc artifact upload).
    4. `Typecheck, Unit Tests & Build` (`app` — `typecheck`, `test` via `vitest run`, and `build`).
    5. `Playwright E2E Tests` (`e2e` — Chromium `npm --prefix app run test:e2e`, uploading reports/traces on failure).

---

## 3. Project Management & Workflow (Rule §13 & MoMs)
* **No Feature Suggestion Issues:** Per MoM #5, feature suggestions are handled verbally in weekly meetings, not via GitHub Issues. GitHub Issues are reserved for actual bugs, approved tasks, and QA test cases.
* **Naming Conventions:** "Chat" must be labeled **"AI Chat Assistant"** (implemented in both sidebars and `FacultySidebar.tsx`). "Register Student" is a **pop-up modal** over `/faculty/students`, not a dedicated page.
* **Branching & PRs (M5 Active):**
  * **Feature / QA / Fix development:** Branch from the active milestone branch (`feat/m5-integration-and-deployment`) and open PRs targeting `feat/m5-integration-and-deployment` (never directly to `dev` or `main`).
  * **Milestone completion:** Open a PR from `feat/m5-integration-and-deployment` → `dev` titled `[Milestone] <milestone-name>`.
  * **Promotions:** `dev` → `staging` → `main` titled `[Promotion] <source-branch> -> <target-branch>`.
  * **Commits:** Conventional Commits (`type: description` or `type(scope): description`; breaking contract changes use `feat(contract)!:` or `contract!:`).
  * **Lockfile Discipline:** Shared dependencies are pinned in `app/package.json` and `app/package-lock.json`. Feature branches must **not** modify `app/package-lock.json` unless explicitly coordinated with the PM (e.g., adding Playwright for M5 E2E).

---

## 4. Current Phase: M3 & M4 Complete — Active Milestone 5 (`feat/m5-integration-and-deployment`)

Milestones 1 (UI/UX Mockup), 2 (Contract & Typed Client), 3 (Supabase Backend, RLS, Edge Functions & Hardening `#211`–`#214`), and 4 (React Frontend & PR `#243` Review Fixes `#246`–`#274`) are merged into `dev`. Active work is now **Milestone 5 — Integration, Deployment, QA & Acceptance** on `feat/m5-integration-and-deployment`.

### 4.1 What Exists in `app/` Right Now
* **Installed & Configured Stack:** React 19, React Router 7 (`createBrowserRouter`), TanStack Query 5, `openapi-fetch` (`0.14.0`), `@supabase/supabase-js` (`^2.57.0`), `react-hook-form` (`^7.90.0`), `@hookform/resolvers` (`^5.9.1`), `zod` (`^4.6.7`), TypeScript 5.6 (`strict`, `noEmit`), Vite 6, Vitest 3 (`vitest run`), MSW (`2.15.0`), React Testing Library (`@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`), `@redocly/cli` (`2.71.0`), `openapi-typescript` (`7.13.0`), and `@stoplight/prism-cli` (`5.16.0`).
* **Typed API Client (`app/src/lib/api/`):**
  * `client.ts`: `apiClient` bound to `contract/generated/schema.d.ts`, resolving `globalThis.fetch` lazily at request time so MSW intercepts requests in Vitest; injects `Authorization: Bearer <token>` and `apikey` headers (`configureApiAuth`, `getApiAuth`, `resetApiAuth`).
  * `request.ts`, `errors.ts`, & `countedPage.ts`: `request()` unwrapper, `ApiRequestError` normalizer (`code`, `message`, `details`, `hint`, `status`), and `Content-Range` pagination helper.
* **Auth & Session Storage (`app/src/lib/supabase.ts` & `app/src/context/SessionContext.tsx`):**
  * Custom `authStorage` supporting session-only persistence (`sessionStorage` when "Keep me signed in" is unchecked) while keeping PKCE code verifiers in `localStorage`.
  * `SessionContext` clears the React Query cache on sign-out/user switch and performs silent background profile refreshes on `TOKEN_REFRESHED` / same-user `SIGNED_IN` so open forms never unmount.
* **Domain Validation Rules (`app/src/lib/rules/` & `app/src/lib/validation/`):**
  * `review.ts`: `REVIEW_WORD_LIMIT` (500), `extractPlainText()`, `countReviewWords()`, `validateReviewWordLimit()`.
  * `tags.ts`: `normalizeTag()`, `normalizeTags()` (lowercase, trim, collapse whitespace, deduplicate, max 30 tags / 50 chars).
  * `entityName.ts`: `validateEntityName()` (1–200 chars, case-insensitive duplicate detection, unchanged-edit rejection).
  * `richTextDocument.ts`: direct DOM-to-`ReviewDocument` serializer (`serializeEditorDomToDocument`) preserving literal asterisks and list-like plain text, with `escapeHtml` rendering parity.
* **TanStack Query Hooks (`app/src/hooks/`):**
  * `queryKeys.ts`: mechanical `operationId`-derived query keys.
  * **Profiles, Auth & Onboarding:** `useOwnProfile`, `useUpdateOwnProfile`, `useFacultyList`, `useInviteFaculty`, `useFacultyOnboarding` (`useOnboardingDepartments`, `useCompleteFacultyOnboarding`), `useUpdateFacultyByAdmin`, `useDeleteFaculty`.
  * **Students:** `useSearchStudents`, `useStudentById`, `useCreateStudentDirect`, `useUpdateStudent`, `useDeleteStudent`.
  * **Reviews & Tags:** `useStudentReviews`, `useCreateReview`, `useUpdateReview`, `useSetReviewStatus`, `useReviewRevisions`, `useTags`.
  * **Academic Taxonomy:** `useDepartments`, `useCreateDepartment`, `useUpdateDepartment`, `useDeleteDepartment`, `usePrograms`, `useCreateProgram`, `useUpdateProgram`, `useDeleteProgram`.
  * **Approval Queues, Chat & Audit:** `useApprovalQueueItems`, `useSubmitApplication`, `useDecideApplications`, `useAskChatbot`, `useAuditLogs`.
* **MSW Mock Infrastructure (`app/src/mocks/`):**
  * `handlers.ts`, `server.ts`, `browser.ts` (strictly gated behind `import.meta.env.DEV && isLocalMockAuth`), and `setupTests.ts` (registered in `app/vite.config.ts`).
* **Registered Routes (`app/src/main.tsx`):**
  * **Public / Auth / Docs / Reference:** `/`, `/signin` (including `?mode=reset` password recovery), `/login`, `/signup`, `/pending-verification` (renders `FacultyOnboardingForm` when `session && !profile`), `/about`, `/terms`, `/privacy-policy` (`/privacy` redirect), `/docs`, `/styleguide` (`/design-system` redirect), `/components/*`.
  * **Faculty Portal (`/faculty`, guarded by `RequireAuth` + `RequireRole role="faculty"`):** `/faculty/dashboard`, `/faculty/students`, `/faculty/students/:id`, `/faculty/students/:id/new-review`, `/faculty/chat`, `/faculty/departments`, `/faculty/programs`, `/faculty/applications`.
  * **Admin Portal (`/admin`, guarded by `RequireAuth` + `RequireRole role="admin"`):** `/admin/dashboard`, `/admin/applications`, `/admin/students`, `/admin/departments`, `/admin/programs`, `/admin/audit-log`, `/admin/faculty`.

---

## 5. Engineering Guardrails

### 5.1 Milestone 3 — Backend Rules (Maintained in M5)
1. **Strict Contract Alignment (`v2.0.0`):**
   * All SQL tables, views (`review_details`), RPCs (`search_students`, `get_student_by_id`, `get_own_profile`, `update_own_profile`), and Edge Functions must match `contract/openapi.yaml`.
   * Transactional `SECURITY DEFINER` RPCs (`create_review_transaction`, `update_review_transaction`, `set_review_status_transaction`, `match_review_embeddings`, `decide_applications_transaction`, `complete_faculty_onboarding`, `validate_faculty_invitation`, `reserve_faculty_invitation`, `finish_faculty_invitation`, `get_faculty_onboarding_departments`, `consume_chat_rate_limit`) must set `search_path = ''`, revoke `public`/`anon`/`authenticated`, and grant `execute` solely to `service_role`.
2. **Row Level Security (RLS) & `reviews.body_text` Lock:**
   * Enable RLS on **every** table in `public` (and lock down `private` helper tables).
   * Enforce the 4 contract identities: `pending` faculty (own `faculty_profiles` row only), `active` faculty (active reviews, students, approved taxonomy, own `hidden` reviews; own review mutations only), `admin` (manage profiles, students, taxonomy, approval queues, metadata-only audit log; **blocked** from mutating reviews or reading `hidden`/`deleted` reviews), and `anon` (denied).
   * **Direct PostgREST writes to `reviews.body_text` are blocked for all roles**; review mutations go exclusively through Edge Functions, and hiding/deleting removes `review_embeddings` atomically.
   * Direct inserts into `faculty_profiles` no longer create `auth.users` rows; new faculty accounts are provisioned via `faculty-onboarding` (verified Google OAuth) or `faculty-invitations` (active Admin via `auth.admin.inviteUserByEmail`).
3. **Edge Functions, De-identification & Gemini Isolation (`supabase/functions/`):**
   * Verify caller JWTs via `requireUser` / `getProfile` before invoking `service_role` RPCs; never trust caller-supplied actor IDs, roles, or statuses.
   * De-identify all student name variants and `student_id_number` with `{{STUDENT:<system_uuid>}}` before calling Gemini, and reverse-substitute in `chat` before returning the answer.
   * `GEMINI_API_KEY` is read strictly via `Deno.env.get('GEMINI_API_KEY')` inside `supabase/functions/` and sent via `x-goog-api-key` (never rejecting `AQ.` keys).
   * All Deno unit tests (`supabase/functions/**/*.test.ts`) must mock Gemini and pass offline (`--deny-net`).

### 5.2 Milestone 4 — Frontend Rules (Maintained in M5)
1. **Three-Bucket State Taxonomy (No State Duplication):**
   * **Server / Remote State:** Managed exclusively by **TanStack Query** (`app/src/hooks/` + `queryKeys.ts`). Never copy query results into React Context or `useState`.
   * **True Cross-Cutting Client State (React Context — max 3 providers):**
     1. `SessionContext` (`app/src/context/SessionContext.tsx`): Supabase `onAuthStateChange` + `getOwnProfile`, silent token refresh, query cache clear on logout/user switch, and dev-only mock-role switcher.
     2. `ChatContext` (`app/src/context/ChatContext.tsx`): `useReducer` state machine with generation/user-ID tagging so in-flight replies never leak across user switches.
     3. `ThemeContext` (`app/src/context/ThemeContext.tsx`): theme and persisted UI preferences.
   * **Form & Ephemeral UI State:** Managed by **React Hook Form + Zod** (`app/src/lib/validation/` + `app/src/lib/rules/`).
2. **Two-Layer Validation & Error Handling:**
   * Client forms validate via Zod before firing mutations; server errors (`400`, `401`, `403`, `404`, `409`, `422`, `429`) are normalized via `ApiRequestError` and surfaced inline with `error.message` and `error.hint`.
   * Destructive PostgREST `DELETE` hooks verify record existence before and after `204` using `id=eq.<uuid>` filters so RLS no-ops never show false success.
   * Any dev mock-only header (`Prefer: code=...`), mock switcher, or MSW browser worker must be strictly gated behind `import.meta.env.DEV` (and `isLocalMockAuth`), never active in deployed builds.
3. **Vitest / React Testing Library Environment:**
   * `app/vite.config.ts` sets `test.environment: 'node'` globally; React component tests (`.test.tsx`) must include `// @vitest-environment jsdom` at the top of the file.
4. **Modal & Design System Rules:**
   * No nested modals (e.g., rejection reasons use inline row expansion).
   * Use `.ui-*` Design System primitives (`app/src/components/ui/`) and CSS custom properties (`var(--*)`).

### 5.3 Milestone 5 — Integration & Deployment (`feat/m5-integration-and-deployment`) Guardrails
1. **Vercel SPA Routing & Security Headers (`vercel.json`):**
   * Configure a catch-all SPA rewrite (`/(.*)` → `/index.html`) in `vercel.json` so direct navigation and hard reloads on deep links (e.g., `/faculty/students/:id/new-review`, `/admin/dashboard`, `/signin?mode=reset`) never return `404`.
   * Configure security headers including a strict `Content-Security-Policy` that allows `self` plus the hosted Supabase project URL (Auth, PostgREST, Edge Functions) and blocks unsafe origins, along with `X-Content-Type-Options: nosniff` and `Referrer-Policy`.
2. **Environment & Secret Separation (Preview / Staging / Production):**
   * Configure only browser-public variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`, `VITE_USE_MOCK_AUTH=false`) in Vercel per environment (Preview, Staging, Production).
   * **`GEMINI_API_KEY` must live strictly in Supabase Edge Function secrets** (`supabase secrets set GEMINI_API_KEY=...`) — never in Vercel env vars, `app/.env*`, or client bundles.
   * Never expose `SUPABASE_SERVICE_ROLE_KEY`, `sb_secret_*`, or Google OAuth client secrets to the frontend.
3. **Supabase Auth Redirect URL Allowlist:**
   * Register every deployed environment's callback URLs in Supabase Auth URL Configuration (Site URL + Additional Redirect URLs), explicitly including `/pending-verification`, `/pending-verification?source=signup`, `/signin`, and **`/signin?mode=reset`** (for password recovery), as well as local development URLs (`http://localhost:5173/**`).
4. **Playwright E2E & Test-Cases-as-Issues (§12 / A10):**
   * Follow the split workflow: QA/PM files Given/When/Then `[QA]` test-case issues; a **different** contributor implements each Playwright spec (`app/e2e/*.spec.ts`) in a PR that closes the issue, executed automatically in CI.
   * Use only synthetic test accounts and synthetic student records; never commit real student data or production credentials.
5. **Day In The Life (DITL) & 12-Point QA Acceptance:**
   * DITL runs must satisfy all four mandatory conditions: (1) on the **deployed URL + real hosted Supabase DB** (not `localhost`, not mocks), (2) **driven by an outsider** without team intervention or explanations, (3) starting from **data with history**, and (4) **no mid-run fixes** (scribe logs every defect/hesitation as an issue and repeats until a clean run completes with zero blocking defects).
   * Every Auth, Faculty, and Admin screen must pass the 12-point QA checklist on the deployed build before final promotion.
6. **Promotion & Release Workflow:**
   * All M5 integration, deployment, E2E, and QA fix PRs target **`feat/m5-integration-and-deployment`**.
   * Promotion sequence: **`feat/m5-integration-and-deployment` → `dev` → `staging` → `main`** (never merge feature branches directly into `dev`, `staging`, or `main`, and never promote with failing CI or missing required approvals).

---

## 6. Known Debt & Active Migrations
* **Legacy Hex & Inline Styles:** When touching existing React pages in `app/src/pages/`, prefer `.ui-*` classes and CSS custom property tokens (`var(--foreground)`, `var(--muted)`, `var(--border)`, `var(--destructive)`) over ad-hoc hex colors.
* **Typography:** `DESIGN_SYSTEM.md` specifies **Outfit** for UI text, headings, and tabular numbers (`--font-number: var(--font-sans)`), and standard system monospace for developer code.
* **Mockup Isolation:** `mockup/` remains the frozen Milestone 1 static reference served at `/mockup/*` via `app/vite.config.ts`; all application work happens in `app/src/`.
