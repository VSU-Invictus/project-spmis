# Milestone 5 — 12-Point QA Pass Consolidated Report

**Deployed Staging URL:** `https://project-spmis-two.vercel.app/`  
**Audit Dates:** December 2–3, 2026  
**Auditors:** `@gerymeee` (Admin Portal, Faculty Portal), `@eNJay143` (Auth & Public Screens, cross-role edits)  
**Overall Status:** Done — All actionable findings resolved and merged into `feat/m5-integration-and-deployment` (Dec 2–3 baseline audit matrix preserved below with linked issue statuses).

---

## 1. Cross-Portal 12-Point Summary Matrix

| # | QA Checklist Criterion | Auth & Public (`@eNJay143`) | Admin Portal (`@gerymeee`) | Faculty Portal (`@gerymeee`) | Issue status |
|---|---|---|---|---|---|
| 1 | Direct Load & Hard Refresh (Deep-Link Routing) | PASS | PASS | PASS | — |
| 2 | Role & Authorization Guard | **FAIL** (`/docs` bypass) | PARTIAL (FK delete) | PARTIAL (pending faculty) | Done — [#314](https://github.com/VSU-Invictus/project-spmis/issues/314), [#316](https://github.com/VSU-Invictus/project-spmis/issues/316), [#319](https://github.com/VSU-Invictus/project-spmis/issues/319), [#333](https://github.com/VSU-Invictus/project-spmis/issues/333) |
| 3 | Real Live Data (No Mock Leaks) | PASS | PASS | **FAIL** (Chat fixed card) | Done — [#313](https://github.com/VSU-Invictus/project-spmis/issues/313), [#317](https://github.com/VSU-Invictus/project-spmis/issues/317) |
| 4 | Loading States | PASS | PASS *(minor flicker)* | PARTIAL | Done — [#311](https://github.com/VSU-Invictus/project-spmis/issues/311), [#321](https://github.com/VSU-Invictus/project-spmis/issues/321) |
| 5 | Empty States | PASS *(Auth scope)* | PASS | PARTIAL | Done — [#320](https://github.com/VSU-Invictus/project-spmis/issues/320) |
| 6 | Error States & Inline Validation | PARTIAL (email signup 403) | PASS *(Admin scope)* | **FAIL** (`AI_PROVIDER_ERROR`) | Done — [#295](https://github.com/VSU-Invictus/project-spmis/issues/295), [#297](https://github.com/VSU-Invictus/project-spmis/issues/297) |
| 7 | Core CRUD & End-to-End Persistence | PARTIAL (hash strip / recovery) | PARTIAL (FK delete) | PARTIAL (review lifecycle) | Done — [#316](https://github.com/VSU-Invictus/project-spmis/issues/316) |
| 8 | Responsive Layout & Overflow | PASS | PASS | **FAIL** (`Clear filters` overlap) | Done — [#318](https://github.com/VSU-Invictus/project-spmis/issues/318) |
| 9 | Theme & Design System Consistency | PARTIAL (title / toggle consult) | PASS | PARTIAL | Done — [#315](https://github.com/VSU-Invictus/project-spmis/issues/315) |
| 10 | Keyboard Navigation & Accessibility | PASS | PASS | PASS | — |
| 11 | Browser Console & Network Cleanliness | **FAIL** (`scrollTop`, 403 retries) | **FAIL** (`scrollTop`, CSP) | **FAIL** (`scrollTop`, CSP) | Done — [#295](https://github.com/VSU-Invictus/project-spmis/issues/295), [#312](https://github.com/VSU-Invictus/project-spmis/issues/312), [#315](https://github.com/VSU-Invictus/project-spmis/issues/315) |
| 12 | Privacy & Security Hygiene | PASS *(checks performed)* | PASS *(checks performed)* | PARTIAL | Done — [#314](https://github.com/VSU-Invictus/project-spmis/issues/314), [#333](https://github.com/VSU-Invictus/project-spmis/issues/333) |

---

## 2. Deduplicated Action Backlog (Prioritized for Follow-Up Issues)

### High Priority (Blocking Release / Security / Functional)

#### QA-01: `/docs` bypasses authentication on Vercel (Auth & Public — #2)
- **Severity:** High (Security / Spec Violation — `README.md` §8 requires `/docs` to be authenticated-only in deployed environments)
- **Observed:** Opening `https://project-spmis-two.vercel.app/docs` in an Incognito (logged-out) window serves the Redoc API documentation directly instead of redirecting to `/signin?redirect=%2Fdocs`.
- **Root Cause:** `app/public/docs/index.html` builds to `dist/docs/index.html`. Vercel resolves matching static files/directories before applying `vercel.json` SPA rewrites, bypassing `DocsPage.tsx`.
- **Recommended Fix:** Output the Redoc bundle to a non-`/docs` path (e.g., `app/public/redoc-spec.html` in `app/package.json` `contract:docs` and `.github/workflows/ci.yml`) and update `app/src/routes/docs/DocsPage.tsx` `<iframe src>` accordingly.

#### QA-02: Uncaught `TypeError` on `document.body.scrollTop` across all portals (Auth, Admin, Faculty — #11)
- **Severity:** High (Uncaught runtime exception on every page load)
- **Observed:** `Uncaught TypeError: Cannot set properties of null (setting 'scrollTop')` at `app/index.html:34`.
- **Root Cause:** Synchronous `<script>` inside `<head>` assigns `document.body.scrollTop = 0` before `<body>` exists.
- **Recommended Fix:** Guard with `if (document.body) document.body.scrollTop = 0;` or remove the synchronous assignment (the `load` handler already resets scroll).

#### QA-03: Faculty deletion blocked by `approval_queue_items_submitted_by_fkey` & referenced-entity delete UX (Admin — #2, #7)
- **Severity:** High (Blocks Admin Faculty CRUD)
- **Observed:**
  - Deleting a faculty member fails with: `update or delete on table "faculty_profiles" violates foreign key constraint "approval_queue_items_submitted_by_fkey" on table "approval_queue_items"`.
  - Deleting a Student, Department, or Program that is referenced by another table also fails with a foreign key violation.
- **Triage Note:** Blocking deletion of Students/Departments/Programs/Faculty referenced by active reviews or records is intentional `409 Conflict` (`23503`) historical-attribution protection per `README.md` §6/§10 and `docs/contract-decisions.md`, though inline error messages should be clear and human-readable. For `faculty_profiles`, an invited/self-registered faculty member's own `approval_queue_items` row currently blocks deletion even when they have zero reviews — investigate `ON DELETE SET NULL` on `approval_queue_items.submitted_by` (already nullable per `README.md` §7) or explicit `409` UX policy.

---

### Medium Priority (Functional UX, Data Integrity & Auth Edge Cases)

#### QA-04: AI Chat welcome state renders a hardcoded/fixed student reference card (Faculty — #3)
- **Severity:** Medium (Mock leak / broken profile link)
- **Observed:** Opening `/faculty/chat` in its initial welcome state displays a referenced-student card before any prompt is submitted. Clicking **View Full Profile** navigates to a student detail page that fails with `"Student not found"` and a database UUID syntax error.
- **Recommended Fix:** Remove the hardcoded reference card from the welcome state in `app/src/pages/faculty/FacultyChatPage.tsx`; only render references returned by real responses, and display a readable `"Student not found"` state without raw DB UUID diagnostics.

#### QA-05: AI Chat surfaces raw `AI_PROVIDER_ERROR` code on provider failure (Faculty — #6)
- **Severity:** Medium
- **Observed:** Submitting generic prompts during a provider failure displayed an alert containing only `AI_PROVIDER_ERROR` with no explanation or next step.
- **Recommended Fix:** Map `AI_PROVIDER_ERROR` in `ChatContext` / `FacultyChatPage` to a user-friendly message with retry guidance, and cover the failure path in a controlled test.

#### QA-06: Populated Faculty Students header obstructs `Clear filters` at laptop widths (Faculty — #8)
- **Severity:** Medium (Functional click obstruction)
- **Observed:** At `1024 × 768` (and `~960px`) in both Light and Dark Mode on `/faculty/students` with matching rows, the header/controls overlap partially covers the **Clear filters** button, causing center clicks to leave selected tag filters active.
- **Recommended Fix:** Fix layout/z-index/wrapping in `app/src/pages/faculty/FacultyStudentsPage.css` so filters and `Clear filters` remain fully visible and clickable across laptop viewports.

#### QA-07: `app/index.html` strips URL hash fragments before Supabase reads them (Auth — #7)
- **Severity:** Medium
- **Observed:** `app/index.html` lines 29–31 execute `history.replaceState` to remove `window.location.hash` synchronously in `<head>`, which can strip Supabase hash callbacks (`#type=recovery`, `#error=...`) before `app/src/lib/supabase.ts` initializes.
- **Recommended Fix:** Preserve Supabase auth/recovery hash parameters (only strip non-auth hashes or remove the hash-stripping snippet entirely).

#### QA-08: Repeated `403` retries on `useOnboardingDepartments` & email/password self-signup dead-end (Auth — #6, #11)
- **Severity:** Medium
- **Observed:**
  - Email/password self-signup on `/signup` creates an `email` Auth user without a `faculty_profiles` row; landing on `/pending-verification` triggers `GET /functions/v1/faculty-onboarding` → `403 Forbidden` (`"A verified Google account is required..."`), leaving the user at a dead-end.
  - `useOnboardingDepartments` (`app/src/hooks/useFacultyOnboarding.ts`) retries `403` responses 3 additional times (4 total failed requests).
- **Recommended Fix:** Set `retry: false` (or skip retries on `401`/`403`/`404`) in `useOnboardingDepartments`, and either restrict self-signup on `/signup` to Google OAuth (matching `README.md` Assumption 1 & `#213`) or show clear guidance on `403`.

#### QA-09: Recovery mode cancelled when clicking "New here? Sign Up" on `/signin` (Auth — #7)
- **Severity:** Medium
- **Observed:** Clicking **"New here? Sign Up"** while in password recovery mode navigates to `/signup`, where `SignUpPage.tsx` (`if (hasSession)`) immediately redirects to `/pending-verification`, cancelling recovery mode.
- **Recommended Fix:** Hide `"New here? Sign Up"` during recovery mode in `SignInPage.tsx` and/or guard `SignUpPage.tsx` with `isPasswordRecoverySession()`.

#### QA-10: Remaining live verification gaps (Admin & Faculty — #2, #7)
- **Severity:** Medium (QA coverage)
- **Outstanding Checks:**
  - Verify an authenticated **Pending Faculty** account is blocked on protected `/faculty/*` and `/admin/*` URLs on the live staging deployment.
  - Verify full **Faculty review lifecycle** (create, edit, hide, unhide, delete) end-to-end on staging, confirming AI summary counts and tag updates persist across reloads.
  - Review whether invited faculty appearing in both `/admin/faculty` (as `pending`) and the pending Faculty Accounts queue is intentional UX or needs clearer visual distinction.

---

### Low Priority (UI Polish, Spec Consultations & Environment Config)

#### QA-11: Browser tab title and favicon still show Vite defaults (Auth & Global — #9)
- **Where:** `app/index.html` (lines 5, 24)
- **Fix:** Replace `<title>Vite + React + TS</title>` with `<title>SPMIS</title>` and update `/vite.svg` to the SPMIS icon.

#### QA-12: Empty review-tag list labeled `"No active reviews"` instead of `"No review tags"` (Faculty — Additional Issues)
- **Where:** `app/src/pages/faculty/FacultyStudentDetailPage.tsx`, `app/src/pages/faculty/FacultyStudentsPage.tsx`
- **Observed:** A student with 1 active review that has zero tags displays `"No active reviews"` in the Review Tags section alongside an active review count of 1.
- **Fix:** Use `"No review tags"` when a student has active reviews with no tags, reserving `"No active reviews"` for students with 0 active reviews.

#### QA-13: Comma-separated multi-word tags (Faculty — Additional Issues / Spec Consultation)
- **Observed:** Entering `"outstanding student,"` splits on whitespace into two tags (`outstanding`, `student`) instead of one multi-word tag (`outstanding student`).
- **Triage Note:** `README.md` §6/§7 and `supabase/functions/_shared/review-document.ts` (L90) currently specify **whitespace-tokenized** tags (`split(/\s+/u)`). Confirm with PM/instructors whether to keep whitespace tokenization (and update helper copy) or approve a contract/backend/frontend change to support comma-delimited multi-word phrases.

#### QA-14: Audit Log UI polish & repeated skeleton loaders (Admin — #4, Additional Issues)
- **Observed:**
  - `/admin/audit-log`: Requested rename from **System Audit Trail** → **Audit Log**, replace technical subheading with a search bar, add color styling to Entity Type badges, and center-align the last column.
  - Repeated skeleton loaders appear briefly when revisiting previously visited Admin pages even without refreshing (review `useMinimumLoadingDuration` / `isFetching` vs `isPending` gating).

#### QA-15: Auth page Light/Dark toggle consultation (Auth — #9)
- **Observation:** No Light/Dark mode toggle is exposed on `/signin`, `/signup`, or `/pending-verification` (they inherit stored theme). Confirm with PM/designers whether to add a toggle on Auth pages or keep it inside authenticated portals only.

#### QA-16: Vercel Preview Toolbar CSP notice (Environment Config — Not an App Bug)
- **Observed:** `Loading the script "https://vercel.live/_next-live/feedback/feedback.js" violates Content Security Policy directive: "script-src"`.
- **Action:** **Keep CSP strict** (do NOT allowlist `https://vercel.live`). Disable **Vercel Toolbar on Preview Deployments** in **Vercel Dashboard → Project Settings → Vercel Toolbar** for a clean preview console (already disabled on Production).

---

## 3. Codebase Assessment Hygiene Verification (Section 5.5)

Audited on `feat/m5-integration-and-deployment` (December 3, 2026):
- **Tracked `.env*` files:** Only `app/.env.example` and `supabase/.env.example` (`git ls-files "*.env*"`). No `.env` or `.env.local` files are committed.
- **Secret scan:** Zero matches for Gemini API keys (`AIza...`), Supabase secret keys (`sb_secret_...`), or hardcoded JWTs (`eyJhbGciOi...`) across tracked application/config files.
- **Synthetic data verification:** `supabase/seed.sql`, `app/src/mocks/handlers.ts`, and `app/src/mocks/rosterFixtures.ts` contain only synthetic placeholder records (`TEST-001`, `example.test`, `example.edu`). Zero real student data present.
- **CI Pipeline (`.github/workflows/ci.yml`):** All 5 jobs configured (`edge-functions`, `database`, `contract`, `app`, `e2e`).
