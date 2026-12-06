# Changelog

All notable changes to the SPMIS project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]
<!-- Active development updates -->

### Added 
- **Vercel deployment configuration (#226):** Added SPA rewrites and security headers, including CSP for the hosted Supabase project, Google Fonts and embedded Redoc. Live routing and CSP verification remain pending deployment.
- **M4 PR #243 review fixes & hardening (#246–#274):**
  - **Chat privacy & concurrency (#246 / #253, #260 / #264):** Tagged outgoing `ChatContext` requests with `userId` and a monotonic generation counter (reset before paint in `useLayoutEffect`), discarding stale in-flight replies/errors after user switches or sign-out and allowing new users to send immediately while stale requests settle.
  - **Session cache isolation & silent token refresh (#247 / #254):** Cleared the React Query cache on `signOut()`, `setMockRole()`, and authenticated `user.id` changes; refreshed profiles silently in the background on `TOKEN_REFRESHED` and same-user `SIGNED_IN` so open forms never unmount mid-session, while always clearing `loading` on the latest resolution.
  - **Auth, Google onboarding, password recovery & session persistence (#248 / #257, #266):** Fixed the Google OAuth dead-end on `PendingVerificationPage` (`session && !profile` always renders `FacultyOnboardingForm`), implemented the `PASSWORD_RECOVERY` (`/signin?mode=reset`) flow with `amr` gating and navigation cleanup, and wired `"Keep me signed in on this device"` via `authStorage` (`sessionStorage` when unchecked, preserving PKCE code verifiers in `localStorage` and resetting the session-only flag on failed sign-in, password reset, and sign-out).
  - **Admin taxonomy delete verification, email normalization & contract filters (#249 / #256, #261 / #265, #262 / #267, #270):** Added `id`-filtered pre/post-delete existence checks to `useDeleteDepartment` and `useDeleteProgram` (matching `useDeleteStudent` / `useDeleteFaculty` to block false success on RLS no-op `204` responses), added optional `id` query filters to taxonomy endpoints in `contract/openapi.yaml` and MSW handlers, and normalized/compared faculty emails case-insensitively on Admin edit to prevent unintended updates.
  - **Review rich-text DOM serialization & paste hygiene (#251 / #255, #259 / #263):** Replaced the markdown round-trip with direct DOM serialization (`serializeEditorDomToDocument`) preserving literal asterisks (`5*4*3`, `A*`) and list-like plain text (`2026. ...`, `- ...`), preserving nested/pasted lists in inline/block wrappers, stripping pasted foreground/background colors, ignoring normal font-weight bold wrappers, and pruning empty list items on blur.
  - **Seed fixtures, CI alignment & dead-code cleanup (#252):** Gave each synthetic pending faculty application in `supabase/seed.sql` its own `auth.users` + pending `faculty_profiles` row so approvals never overwrite `Example Faculty`, aligned `.github/workflows/ci.yml` with `dev` (`supabase/setup-cli@v1`, `version: '3.4.0'`), removed the unused `useCreateFacultyByAdmin` hook and unreachable `catch` in `main.tsx`, and aligned changelog entries with the merged M4 diff.
- **Faculty onboarding and invitations (#237):** Wired the frontend to the `#213` contract `v2.0.0` endpoints (`useOnboardingDepartments`, `useCompleteFacultyOnboarding`, and `useInviteFaculty`) for verified-Google onboarding and Admin faculty invitations, replacing the unused `useCreateFacultyByAdmin` hook. Covered by unit/component tests; full browser verification on the live deployed build is scheduled under Milestone 5.
- **Admin Student delete & Faculty delete (`contract-v1.1.0`):** Added contract-typed TanStack Query mutation hooks (`useDeleteStudent`, `useDeleteFaculty`, and `useApprovedDepartmentOptions`) and wired them into `AdminStudentsPage` and `AdminFacultyPage`, replacing the earlier placeholders. Enforced pre/post-delete verification so RLS no-op `204` responses cannot show false success, inline `ApiRequestError` handling (including `409 Conflict` for duplicate emails or dependent reviews), and self-deletion prevention for the signed-in admin account. Added matching MSW handlers and unit/component tests.
- **Admin queue browsing & decisions (#157):** Connected all four Admin approval queues to caller-keyed pending application queries and individual/bulk approval and rejection via `useDecideApplications` (batches of at most 100, mandatory rejection reasons up to 1,000 characters, six-family cache invalidation, and inline error preservation). Admin role and route checks prevent Faculty query-string access.
- **Faculty application history, taxonomy proposals & student registration (#157):** Added read-only Faculty application history (with search, status filter, pagination, and rejection reasons), Faculty Department/Program approved lists and proposal modals (`200`-character validation, unchanged-name edit guard), and the Faculty Student Registration modal (approved program choices, pending `student_registration` submission).
- **Admin Faculty, Student & Taxonomy management (#157):** Connected Admin Faculty, Student, Department, and Program rosters and modals to contract-backed listing, search/status filtering, server pagination, creation, updates, and deletion (with Admin Faculty onboarding now routed through `#237` invitations). Verified by Vitest unit/component suites; end-to-end browser verification on the deployed staging build is tracked in Milestone 5.
- **Faculty & Admin mutation hooks (#157):** Added typed hooks for application submissions, faculty listing/updates, student direct creation/updates, and department/program CRUD with normalized API errors and query cache invalidation.
- **ChatContext State Machine, AI Review Summary & Faculty Student Directory Mining (#156):**
  - Created `ChatContext.tsx` using `useReducer` to model deterministic chat state transitions (`idle` -> `sending` -> `succeeded` | `rate_limited` | `failed` -> `retrying`), mounted at the root provider tree so active conversations and retry state survive route navigation.
  - Refactored `FacultyChatPage.tsx` to consume `ChatContext`, preserving message threads and 429 rate limit prompts across navigation, and enforcing verified active faculty authorization.
  - Enhanced `FacultyStudentsPage.tsx` with structured review-aware multi-filter controls wired to `useSearchStudents`, `usePrograms`, `useDepartments`, and `useTags` (`query`, `program_id`, `owner_department_id`, `tag`, pagination, and cached results across route revisits).
  - Added accessible `.ui-empty-state` component with a one-click filter reset action when search/filter combinations return empty results.
  - Enhanced the AI Review Summary panel on `FacultyStudentDetailPage.tsx` positioned between student basic information and the review list, enforcing visibility rules so only active reviews contribute to AI synthesis (hidden and deleted reviews excluded).
  - Added accessible `role="status"` and `aria-live="polite"` live notification indicator in `AppShell.tsx`.
  - Added unit and integration test suites in `ChatContext.test.tsx`, `FacultyChatPage.test.tsx`, `FacultyStudentsPage.test.tsx`, and `FacultyStudentDetailPage.test.tsx`.
- **Issue #213 — invitation concurrency:** Reserved normalized invitation emails in a private service-only workflow before calling Auth, rejected overlapping requests with 409, and used expiring request tokens to prevent stale cleanup from releasing a newer reservation.
- **Issue #213 — onboarding department choices:** Added a verified-Google-only lookup exposing approved department IDs and names before a faculty profile exists, without expanding table RLS permissions.
- **Issue #213 — contract boundary review:** Enforced name and email request-length limits before trimming so padded over-limit input cannot bypass the published schemas; added boundary regression coverage.
- **Issue #213 — local invitation integration:** Added an opt-in synthetic HTTP check for real Auth invitation identity integrity, duplicate rejection, pending restrictions, admin approval, and active access; documented local-only setup and the separate Google OAuth browser coverage requirement.
- **Issue #213 — contract proposal:** Documented faculty onboarding and invitations, proposed contract v2.0.0 for the changed direct-provisioning behavior, and updated Google-only E2E guidance and migration/review notes; generated types and Redoc must be regenerated together.
- **Issue #213 — admin invitation endpoint:** Added active-admin-only faculty invitations through `inviteUserByEmail`, with preflight validation, duplicate and rate-limit responses, a minimal pending invitation result, and offline mocked handler tests.
- **Issue #213 — atomic invitations:** Added service-only admin invitation preflight and an Auth invitation trigger that creates a pending faculty profile and approval application in the Auth transaction, with fixed faculty privileges and verified inviter attribution.
- **Issue #213 — supported Auth provisioning:** Removed direct Auth-user creation from the faculty insert trigger; existing Auth identities can still be linked, while missing identities require the invitation flow. Updated admin CRUD fixtures and added no-orphan regression assertions.
- **Issue #213 — onboarding Edge Function:** Connected verified Auth users to the pending onboarding transaction, with strict request validation, safe error responses, and mocked handler tests that require no network access or existing faculty profile.
- **Issue #213 — pending faculty transaction:** Added a service-role-only onboarding RPC that validates a verified Google identity and approved department, serializes duplicate submissions, and creates a pending faculty profile and approval application atomically without writing Auth tables.
- **Issue #213 — onboarding input validation:** Added shared faculty onboarding and invitation validators with normalized names, emails, and department UUIDs; rejected caller-supplied identity, privilege, and redirect fields, with offline unit coverage.
- **Issue #212 — faculty-only department assignments:** Rejected assignments targeting student registrations or taxonomy proposals with HTTP 422 during the locked approval preflight, before any bulk decision writes; added mixed-batch rollback and valid faculty override regression coverage.
- **Issue #212 — complete review revisions:** Moved pre-edit snapshots into the update RPC so tag-only edits save old text, document, and tags exactly once; retained omitted-tag preservation and explicit tag clearing, with transactional history regression coverage.
- **Issue #212 — review edit concurrency:** Rechecked active status under the review row lock and returned a retryable HTTP 409 when an edit lacks a fresh embedding; added regression coverage for unchanged conflict state, hidden edits, and successful retries.
- **Issue #212 — approval UUIDs:** Normalized application and assignment UUID casing, rejected case-insensitive duplicates in the Edge Function and database RPC, and added validation and side-effect regression coverage.
- **Issue #212 — strict request fields:** Rejected unsupported fields across Edge Function bodies and closed nested request objects, distinguished malformed JSON (HTTP 400) from invalid object shapes (HTTP 422), and retained role checks before body processing.
- **Issue #212 — normalized tag limit:** Enforced the 30-tag limit after whitespace tokenization, lowercasing, and deduplication, while retaining the contract's input-array limit; added boundary and duplicate regression tests.
- **Issue #212 — database error handling:** Mapped foreign-key conflicts to HTTP 409 and missing/invalid values to HTTP 422, removed raw database details from generic mapper and profile-load failures, and added error-envelope regression tests.
- **Issue #211 — audit review follow-up:** Preferred the verified JWT identity over `app.actor_id`, retaining the service-role actor fallback and testing conflicting actor settings.
- **Issue #211 — redaction matching:** Matched full names across whitespace variations and aligned Unicode case-folded token lookup with regex matching, including collision regression coverage.
- **Issue #211 — redaction review:** Covered last-first-middle names and prevented malformed student markers from shielding names or IDs from redaction.
- **Issue #211 — reproducible database CI:** Pinned Supabase CLI to `3.4.0`, the version used for local migration and pgTAP verification.
- **Issue #211 — audit attribution:** Set the verified service-role RPC actor transaction-locally and used it in audit triggers with a JWT fallback; added coverage for side effects across all four approval types.
- **Issue #211 — self-deletion signal:** Added the `FACULTY_SELF_DELETE_FORBIDDEN` hint to the existing self-delete trigger while preserving `23503` / HTTP 409 and historical foreign keys; corrected the decision log and added hint regression checks.
- **Issue #211 — admin AI chat:** Allowed active admins through chat and server-only vector retrieval, retained direct-review RLS restrictions and RPC grants, and recorded the PM's resolved access decision.
- **Issue #211 — Gemini configuration:** Replaced retired model defaults, documented server-side model overrides and re-embedding requirements, and enforced 768-dimensional finite embedding responses with mocked regression coverage.
- **Issue #211 — name redaction:** Limited partial-name matching to the review target, preserved common words in chat and other students' mentions, rendered ambiguous redactions as "a student", and added regression coverage including student-ID redaction.
- **M3 Backend Review Hardening (`fix/m3-review-hardening`):**
  - Locked `create_review_transaction`, `update_review_transaction`, `set_review_status_transaction`, `match_review_embeddings`, and `decide_applications_transaction` to `service_role` only via migration `20261126000100_lock_transactional_rpcs_to_service_role.sql` with explicit `p_actor_id` verification (blocking admins from `match_review_embeddings`).
  - Updated `reviews`, `chat`, and `approvals` Edge Functions to invoke transactional RPCs via `adminClient()`, enforced faculty-only access on `chat`, removed dead `UNAUTHORIZED` catch branch, and fixed `readReview` error wording.
  - Hardened `_shared/deidentify.ts` to redact `student_id_number` and prevent single-name collisions (`{{STUDENT:REDACTED}}`), and updated `reviews` to de-identify all students mentioned in review text.
  - Hardened `_shared/gemini.ts` to send `GEMINI_API_KEY` via `x-goog-api-key` header, support model env overrides, and omit raw provider error bodies from client responses.
  - Added `supabase/tests/05_service_role_rpcs.test.sql` (14 pgTAP assertions) and a `database` job in `.github/workflows/ci.yml` running `supabase start` + `supabase test db`.
- **Contract `v1.1.0` & M3 Admin Direct CRUD (`feat/m3-admin-crud-contract`):**
  - Extended `contract/openapi.yaml` additively to `v1.1.0` (30 operations) with `deleteStudent` (`DELETE /rest/v1/student_profiles`), `createFacultyByAdmin` (`POST /rest/v1/faculty_profiles`, `FacultyCreateInput`), and `deleteFaculty` (`DELETE /rest/v1/faculty_profiles`), regenerated `contract/generated/schema.d.ts` and `app/public/docs/index.html`, and updated `docs/contract-decisions.md` and `contract/README.md`.
  - Added migration `supabase/migrations/20261124000100_add_admin_student_faculty_crud.sql` preventing admin self-deletion with `23503` (`409 Conflict`), validating approved `department_id` on insert/update, defaulting admin-direct inserts to `status = 'active'`, and linking/provisioning backing `auth.users` rows by email in `private.prepare_faculty_profile_insert()`.
  - Added pgTAP test suite `supabase/tests/04_admin_direct_crud.test.sql` (34 assertions) covering Admin student deletion, Admin faculty creation/deletion, linking existing `auth.users`, self-deletion `23503` conflict, email/department validation on insert/update, FK conflict preservation (`23503`), and non-admin/pending/`anon` denial.
- **Issue #153 Edge Functions:** Added transactional review lifecycle and
  application-decision RPCs, server-side student-name de-identification,
  Gemini embedding/chat helpers, vector retrieval, approval notifications, and
  contract-shaped error handling under `supabase/functions/`.
- **Milestone 3 database foundation (#152):** Added Supabase schema migrations, row-level security, contract-backed database functions and views, synthetic seed data, and pgTAP tests.
- **Milestone 3 Gate - pgTAP RLS, embedding lifecycle, and constraint suites (#158):** Added three pgTAP suites in `supabase/tests/`. `01_rls_reviews_and_embeddings` proves `reviews.body_text` cannot be inserted or updated by any role, checks review visibility by status (active, hidden, deleted) across `anon`, pending faculty, owner, non-owner, and admin, and verifies that `review_embeddings` rows are removed when a review becomes hidden or deleted. `02_rls_profiles_and_taxonomy` covers profile access for pending and active faculty, admin access to profiles, departments, programs, and the audit log, and admin denial on `reviews`. `03_constraints` verifies the `CHECK` and `UNIQUE` rules for department and program names and student ID numbers. All fixtures are synthetic.
- **CI Workflow, Contract Freeze (`v1.0.0`), and Pinned Tooling:**
  - Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `contract:lint`, `contract:check`, `contract:docs` verification and artifact upload, `typecheck`, `test` (Vitest), and `build` on pushes and pull requests.
  - Marked `contract/openapi.yaml` as frozen at `v1.0.0` (effective `2026-10-30`) in `contract/README.md` with cross-team change-control rules, and extended `PreferReturnRepresentation` to support `return=representation, code=403` and `return=representation, code=409` for Prism mock simulation.
  - Pinned `@redocly/cli` (`2.71.0`), `@stoplight/prism-cli` (`5.16.0`), `openapi-typescript` (`7.13.0`), and `msw` (`2.15.0`) in `app/package.json`, and migrated `api-failure-states.test.mjs` and `api-query-keys.test.mjs` to Vitest.
- **Milestone 2 Gate (A5) - Prism Mock Typed Client & Reachable Failure State (#146):**
  - Created TanStack Query hooks in `app/src/hooks/` for contract operation IDs: `useSearchStudents`, `useStudentById`, `useStudentReviews`, `useCreateReview`, `useApprovalQueueItems`, `useDecideApplications`, `useDepartments`, `usePrograms`, `useAuditLogs`, and `useAskChatbot`.
  - Derived query keys mechanically from contract `operationId` and input parameters in `queryKeys.ts`.
  - Added accessible `Skeleton`, `TableRowSkeleton`, and `CardSkeleton` components with `isPending` state handling.
  - Registered and wired Faculty Portal (`/faculty/dashboard`, `/faculty/students`, `/faculty/chat`, `/faculty/departments`, `/faculty/programs`, `/faculty/applications`) and Admin Portal (`/admin/dashboard`, `/admin/applications`, `/admin/students`, `/admin/departments`, `/admin/programs`, `/admin/audit-log`) routes in `app/src/main.tsx` backed by Prism mock server data.
  - Implemented reachable and demonstrable 422 Unprocessable Entity failure states (`REVIEW_WORD_LIMIT` and `REVIEW_BODY_REQUIRED`) on review creation with form validation highlight and contract `error.hint` guidance.
  - Implemented reachable and demonstrable 429 Too Many Requests failure state (`RATE_LIMITED`) on AI Chat Assistant with graceful retry prompt and non-crashing UI state.
  - Added unit and failure scenario test suites (`api-query-keys.test.mjs`, `api-failure-states.test.mjs`) verifying 200, 422, 429, and 401 error normalization and contract compliance.
- **API documentation:** Added a Redoc documentation route with a bundled OpenAPI viewer. Added Supabase session authentication and a sign-in page to protect access.
- **API client:** Added a typed API client with shared request and error handling, Supabase configuration, and generated TypeScript types. Added tests for API request and error handling.
- **Vitest and domain rule tests:** Added Vitest test and watch scripts, with unit tests for entity-name validation, review word limits, and review-tag normalization.
- **API testing:** Added faculty and admin endpoint test cases with reproducible Prism requests, sample bodies, and recorded responses. Documented valid requests, missing authentication, role violations, and invalid payloads; added QA task guidance and a contract mismatch log.
- **GitHub templates:** Added issue templates for bugs, tasks, and QA test cases, plus a pull request template with QA and author checklists.

- **Issue #3 detail reads:** Added dedicated getStudentById and getOwnProfile
  read-only PostgREST RPC contracts with object-or-null responses, caller/RLS
  requirements and explicit examples. Removed the shared-read mapping exception;
  all operation IDs explicitly named in Issue #3 are now declared.
- **Issue #3 contract completion:** Added the Redocly lint/theme configuration,
  explicit ReviewTag, internal ReviewEmbedding and ReviewAttachment schemas,
  reusable realistic mock examples, and documented mappings from the issue's
  product-level read names to their curated PostgREST operations.
- **Contract review alignment:** Documented the mockup's 500-word review limit and
  422 word-limit examples, added a proposed active-review tag-suggestion RPC, and
  aligned OpenAPI license metadata with the README's All Rights Reserved terms.
  Program and department proposal names now use the same nonblank, 200-character
  validation as direct admin additions.
- **OpenAPI contract draft:** Added OpenAPI 3.1 operations and shared schemas for
  profiles, student search, managed lists, reviews/history, applications, chat,
  and audit metadata. Added typed application payloads, constrained
  rich-text documents, native PostgREST filters/counts, lifecycle acknowledgements,
  pinned lint/type-generation commands and a generated-type freshness check.
  API proposals, attachment metadata boundaries and admin-access considerations are
  recorded in `docs/contract-decisions.md`; backend/RLS implementation is pending.
- **Navigation Cache & Instant Page Revisits (React Query & Mockup):** Eliminated repetitive skeleton loading states across Admin and Faculty route navigation (#113):
  - Configured `@tanstack/react-query` `QueryClient` cache defaults (`staleTime: 5m`, `gcTime: 30m`, `refetchOnMount: false`, `refetchOnWindowFocus: false`) and added `navigationCache.ts` utilities.
  - Refactored `mockup/assets/js/card-loading.js` with `window.spmisNavigationCache` storing visited routes across session navigation, bypassing skeleton overlays and timers on revisit.
  - Refactored secondary page scripts (`applications-2.js`, `chat-2.js`, `dashboard-2.js`, `departments-2.js`, `new-review-2.js`, `profile-2.js`, `programs-2.js`, `register-student-2.js`, `student-detail-2.js`, `students-2.js`) and primary table loaders (`students.js`, `programs.js`, `departments.js`, `applications.js`) to immediately render views on cached revisits.
  - Extended the shared Admin table controller (`mockup/assets/js/admin-table.js`) to consult `window.spmisNavigationCache` on initial load, so previously visited Admin routes (Dashboard, Students, Departments, Programs, Faculty, Audit Log, and the four application queues) render their tables instantly without replaying skeleton rows or the `table-fade-in` animation. First uncached visits keep the existing 280ms skeleton shimmer, and the existing row-mutation observer still refreshes data after Add/Edit/Remove.
  - Updated `mockup/tests/card-loading.cjs` test suite to verify initial loading behavior on first visit and instant zero-flash rendering on revisits for both Admin and Faculty routes.
  - Extended `mockup/tests/card-loading.cjs` to cover all 10 Admin routes and added cache-integration assertions to `mockup/tests/admin-tables.cjs`.

### Fixed
- **Documentation route authentication (#314):** Moved the Redoc bundle to `public/redoc-spec.html` so Vercel no longer serves a static `/docs` directory ahead of the SPA session guard. Updated generation and CI paths, added seven production-mode session-guard tests, and documented the public static-asset limitation. Live Vercel verification remains pending deployment.
- **Mobile Admin dashboard (#183):** At 700px and below, the overview uses the M1 horizontal Admin pages navigation and releases the desktop sidebar's width for dashboard content.
- **Admin queue filters (#183):** In light mode, only the selected queue filter uses the primary fill. Inactive filters use a transparent background and a neutral hover color.
- **Faculty proposal row (#183):** Prism serves the existing pending faculty application example for approval queue list responses, including its applicant details, linked profile and department, and submission date.
- **Admin dashboard (#183):** Restored the overview at `/admin/dashboard` with pending counts, a queue preview linking to the existing review dialogs, and recent audit events. The full approval workspace remains available at `/admin/applications`.
- **Admin roster counts without exposed headers (#157):** Student and Faculty counted queries preserve server totals when available; otherwise they load bounded, filtered collection pages to derive an actual total and requested slice. Repeated/overlapping pages and request failures remain errors instead of misleading counts. This fallback requires the server/mock to honor pagination and may issue additional reads.
- **Taxonomy status presentation (#157):** Added Pending and Rejected filters alongside All/Approved; rejected records use the established danger badge variant.
- **Queue reference loading (#157):** Program, Department, role and submitter cells distinguish pending lookups from missing records while preserving resolved labels and reference-error/retry handling. Temporary focused verification passed for these fixes. Review confirmed that static Prism examples must not bypass write confirmation and that LIKE escaping and PostgREST operand quoting are separate required layers; those safeguards remain unchanged.
- **Complete Admin queue badge counts (#157):** Student, Faculty, Department and Program management badges now reuse the same complete pending-category query and Admin identity cache as their queue modals, replacing first-page-only counts without changing badge presentation. Verified 125-item queues, category/status filtering, shared modal requests, invalidation refresh, empty queues and later-page errors. Dashboard mockup parity and rendered/live-backend verification remain outstanding.
- **Legacy Admin approval routes (#157):** Both `/admin/dashboard` and `/admin/applications` now reuse the completed `ApplicationQueue` component instead of maintaining separate browsing and decision logic. Retained the page shell, refresh control and four queue selectors; removed the combined All Types tab as approved. Existing query-string queue modals and Admin-only boundaries remain intact. The current dashboard still differs from the approved M1 summary-card/review-table/activity-panel mockup: dashboard and rendered visual parity are not complete. Queue-badge counting remains a separate, unchanged follow-up.
- **Confirm Admin write results (#157):** Student and Department/Program create/edit dialogs now require one returned record matching submitted fields and the target ID for edits before reporting success. Empty, malformed, mismatched and multiple-record responses retain input and display an inline refresh instruction. Guarded Student creation cache handling so malformed representations reach that notice. Existing API errors, cache invalidation, UI and contract-defined bodyless taxonomy deletion remain unchanged. Temporary focused checks covered valid and unconfirmed responses and API conflicts/validation errors.
- **Complete Admin taxonomy browsing (#157):** Admin Department and Program lists now load all contract-bounded pages before applying their existing search, status filter and table pagination. Reused the department collection loader and shared the program collection loader while preserving approved-only form queries and mutation invalidation prefixes. Verified both lists with 125 synthetic records, later-page failure/retry and refresh behavior. UI and empty-update success handling remain unchanged.
- **Approval cache refresh (#157):** Refresh all filtered active and inactive approval, faculty, student-search, department, program, and audit queries after successful decisions; await the caller's success callback.
- **OpenAPI/Prism compatibility (#137, #139):** Fixed the `update_own_profile` response  indentation and Prism validation issues that caused valid requests to return false `400` errors. Replaced Prism-incompatible single-value `const` schemas with `enum`, normalized request discriminators and preference header schemas, and documented required `Prefer` headers and `__code` response overrides. Regenerated the OpenAPI TypeScript definitions.
- **API client, docs, and sign-in (#138, #140):** Fixed API response handling when `error` is `undefined`, including bodyless `204` responses and `null` results, and normalized request failures into `ApiRequestError`. Updated Redoc generation to write to the bundle served at `/docs`, applied Design System components and tokens to `/docs` and `/signin`, added `/login` as a sign-in alias, and handled OAuth/session errors. Added nine regression tests. The React `/docs` route enforces its access checks, but the static documentation bundle remains directly accessible unless protected at the deployment level.
- **Issue #3 scope:** Removed five additional operations for faculty profile
  creation/removal, student directory/removal and faculty enrollment, together
  with their exclusive schemas, response and filter parameter. Narrowed current
  documentation to the 27 operations required by Issue #3 and removed the
  enrollment-specific department-access proposal from this contract.
- **Contract type optionality:** Aligned type generation and freshness-check
  options so optional rich-text formatting flags and chat history stay optional
  in TypeScript, matching the documented request examples and backend defaults.
- **Pagination error mock:** Added an explicit HTTP 416 response example using
  PostgREST's PGRST103 code instead of inheriting the generic PGRST116 example.
- **Issue #3 review corrections:** Split public attachment metadata from the
  internal Storage entity, marked review body text read-only, added completed
  approval/rejection response examples and explicit admin mutation permissions.
  Aligned operation IDs with the issue and corrected Redocly EOF formatting.
- **Contract permission descriptions:** Documented the separate safe author
  projection needed by the review view without exposing private faculty profiles.
  Backend permission implementation remains pending.
- **UI:** Displayed full Faculty Applications Decision / reason text with wrapping and expanding rows; moved the column left by narrowing the leading columns and reducing its left padding.
- **UI:** Left-aligned the Decision / reason header and cells in the Faculty Applications table, overriding the shared final-column alignment.
- **UI:** Left-aligned the Audit Log Performed By and Target headers and cells, overriding the shared table alignment rules.
- **All mockup pages:** Extended the shared initial-loading controller on all 26 Admin, Faculty, and Auth routes with the Typography text skeleton treatment. Visible headings, paragraphs, captions, and breadcrumb/year labels use font-sized, line-matched skeletons for 280ms alongside card loading. Existing card/table placeholders stay in control of their content; navigation, form controls, dialogs, and live announcements stay available. Original text nodes, spacing, accessibility attributes, and updates made during loading are preserved.
- **Design system typography:** Added a repeatable 280ms skeleton-loading preview for headings, captions, labels, body/muted paragraphs, and monospace text. The right-aligned simulation button matches Cards and Tables. Shared text placeholders follow the rendered line count and font size while preserving spacing, expose accessible loading status, and respect theme and reduced-motion preferences.
- **All mockup pages:** Applied the design-system card skeletons to Admin and Faculty dashboard metrics, content panels, rendered student reviews, forms, chat cards, and Auth/information panels through a shared 280ms initial-loading controller loaded on every application route. Loading retains content dimensions, preserves navigation and existing table skeletons, avoids duplicate nested overlays and dialogs, announces status, respects reduced motion, and restores original accessibility/interaction states.
- **Design system cards:** Added a repeatable skeleton-loading preview for standard, KPI, and interactive cards. The simulation button stays right-aligned with 32px of space before the cards, and shares its width, height, typography, padding, icon spacing, and "Simulate Skeleton Loading (280ms)" label with the table simulation button through `.ui-demo-simulate-button`. Both previews run for 280ms. Shared `.ui-skeleton` placeholders preserve card dimensions, adapt to both themes, respect reduced motion, and temporarily disable unfinished card content with accessible loading announcements.
- **Logout:** Added a shared Admin and Faculty confirmation modal based on the design system dialog and button components, centered horizontally and vertically in the full page viewport. Sidebars request the modal through a validated window-message bridge so the main page owns the dialog and backdrop, including when mockups are opened from disk with isolated iframe origins. Uses `?logout=true`, supports Cancel, Escape, backdrop dismissal, and browser history, prevents stacked dialogs, and replaces browser confirmation fallbacks. Logout clears the faculty demo session and returns to sign-in only after confirmation.
- **Faculty Portal (Students & Proposal Pages):** Addressed QA and pull request review comments:
  - Fixed premature toast notifications on the "Propose Program" and "Propose Department" buttons, ensuring success toasts deliver exclusively after valid application submission in their respective proposal modals.
  - Removed the right arrow from the "Write review" button on the Student Detail page, removed the hover translateY movement for a steady interaction, and fixed the hover state so button text maintains high contrast and does not turn orange on hover.
  - Added horizontal spacing and gap between review tags so they no longer touch each other.
  - Eliminated the orange focus outline on the left, right, and bottom sides of the review description editor box.
  - Tightened vertical spacing between input fields in the Register Student modal to make the form compact and cohesive.
  - Aligned the Edit Review feature with Write Review by connecting the review kebab menu Edit action to `new-review.html` in edit mode, mirroring the exact rich text toolbar, word count counter, file attachments, interactive tag chips, and toast workflow.
  - Standardized Previous/Next pagination buttons to the Outline Action button variant and eliminated hover effects on disabled action buttons with 50% opacity.
  - Re-aligned Register Student modal actions so Cancel (`.ui-btn-outline`) is placed directly beside Submit application (`.ui-btn-primary`) at the bottom right.
  - Enhanced Write a Review page with a section divider separating student info and review text, aligned the "Back to student" link with design system interactive action links, grouped Cancel beside Publish review at the bottom right, and added a success toast notification upon publishing.
  - Upgraded Student Detail page with the primary header "Student Information & Reviews", replaced bottom review action buttons with a three-dot kebab dropdown menu beside the status badge (Edit, Hide, Delete), added rich-text formatting support to the review edit modal, upgraded the delete confirmation dialog to the Design System decision modal architecture with a warning alert and full-width confirm action, and applied generous padding and non-overlapping card spacing.
- **Admin dashboard:** Left-aligned the approval table's Action heading and Review links with matching cell padding.
- **Admin dashboard:** Kept the approval queue and activity log as separate card surfaces by renaming their grid wrapper so the shared panel selector cannot color the gap between them.
- **Admin dashboard:** Renamed the four-card section to "Pending Action Items" and rebuilt the dashboard layout with local token-based CSS so the pending approval table remains visible inside the fixed viewport. The four table review links now open their route-backed queues.
- **Admin queues:** Kept inline rejection forms visible through table pagination refreshes in all four application queues. Bulk rejection expands below the last visible table row, while individual rejection stays beside its row. Header selection now applies only to visible, eligible rows; selection resets when the view changes, completed faculty applications and admin-direct students cannot be decided again, and approved or rejected mockup applications leave the queue. Oldest/Newest now sorts by submission date, and queue close handling no longer captures unrelated dialogs.
- **Admin Departments/Programs/Faculty:** Made success toasts consistent for Add, Edit, and Remove. The three pages now clear the previous toast timer before showing a new one (matching the approval/rejection pattern in `queue-modal.js`) and use the same 3000ms duration, so a stale timer can no longer hide a newer notification. Toasts still fire only after the operation completes (including the Add/Edit confirmation step) and never on cancel.
- **Admin Departments/Programs/Faculty:** Blocked unchanged Edit submissions. Each Edit modal now retains the original record values when it opens and compares the trimmed form values before updating. Submitting an identical value (including whitespace-only edits) is prevented and shows the established inline validation message ("Please enter a new, distinct name before updating.") via `setCustomValidity()`/`reportValidity()`, matching the Faculty Portal "Apply to edit program" behavior. The original value is refreshed for every newly selected record and cleared when switching to Add mode, so Add operations, Remove/Delete confirmation, modal headings, field labels, and the "Update" action remain unchanged.

### Removed
- **Admin student queue:** Removed the Registration Source column, source filter, and admin-direct sample entries because only faculty applications require approval; admin student management uses direct CRUD. Adjusted table width and pagination for the 12 remaining faculty applications (`7d6d71d`).
- **Auth:** Reverted the added dashboard preview links and account-chooser redesign, restoring the existing Admin Portal and Faculty Portal routing in the mockup.
- **Cleanup:** Removed seven unreferenced HTML files from `mockup/components/`: `modal-add-edit-entity.html`, `modal-approval-confirm.html`, `modal-approval-queue.html`, `modal-delete-confirm.html`, `modal-rejection-reason.html`, `table-approval-queue.html`, and `table-management-roster.html`. Four were empty placeholders; three were unused modal fragments. The active footer, both sidebars, and page/script-defined modals and tables remain available.

### Added
- **Admin Students:** Added "Confirm Addition" and "Confirm Update" notices to the Add Student and Edit Student forms, matching the shared information alert styling used by Departments, Programs, and Faculty. Each form shows the notice for its current action.
- **UI:** Added record-specific, accessible empty states to admin approval queues, management tables, the dashboard approval table, and faculty Students, Applications, Programs, and Departments tables. Empty collections and filtered zero-result views now show distinct messages.
- **UI:** Added Action Confirmation Alert blocks (`.ui-alert`, `.ui-alert--warning`, `.ui-alert--info`) to Portal Modals to safeguard users from accidental approvals or rejections, providing clear context before state mutations.
- **UI:** Added confirmation Accept Modal (`#acceptModal`) across Admin applications tables (`faculty-applications.html`, `student-applications.html`, `department-applications.html`, `program-applications.html`) with applicant summary breakdown to prevent accidental single-click approvals.
- **UI:** Added zero-blink smooth page transitions across admin portal pages using the View Transitions API (`view-transition-name: portal-sidebar`) and link hover prefetching (`bd915b5`).
- **UI:** Added skeleton shimmer loading animation (`.skeleton-row`, `.skeleton-bar`) and interactive loading simulation across Admin and Faculty data tables (`fba6ebb`).
- **UI:** Added empty-state recovery container (`.empty-state`, `.empty-state-btn`) with one-click filter reset across data tables (`fba6ebb`).
- **UI:** Added live row selection counter ("X of Y row(s) selected") and custom checkbox management to Admin portal tables (`fba6ebb`).
- **Docs:** Synchronized `DESIGN_SYSTEM.md` with living style guide `design-system.html`, adding comprehensive documentation for the 12 UI sections including Table Controls Toolbar, Skeleton Shimmers, Empty States, Docked Sidebar Navigation, Modals/Dialogs, and Workspace Frame (`3fe9e65`).
- **UI:** Converted the Register Student page into an accessible route-backed modal overlay on the Students roster.
- **UI:** Implemented Gmail/Outlook-style live visual formatting in the review editor with toolbar icons (bold, italic, bullet list, numbered list).
- **UI:** Added toolbar paperclip attachment trigger with removable file chips and batch clear support in reviews.
- **UI:** Implemented autocomplete suggestions and removable chips for review tags.
- **UI:** Added live word and character counters to the review editor.
- **UI:** Added route-backed approval queue modals for student, faculty, program, and department proposals with deep-link support (`1aa9cf7`).
- **UI:** Added inline row rejection and bulk rejection flows with accessible close, Escape, and confirmation behavior (`2bf5185`, `07d6cf5`).
- **UI:** Added Shadcn-style "Rows per page" dropdown pill to table pagination.
- **UI:** Added client-side static JavaScript pagination engine to `design-system.html` for interactive mockups.
- **UI:** Row click selection for data tables (`242e95c`).
- **UI:** Custom Shadcn-style checkboxes with indeterminate states (`fc2408e`).
- **UI:** Enter-to-send and Shift+Enter logic in chat inputs (`fc2408e`).
- **UI:** Dual-image logo toggle for robust dark/light mode switching (`b71a1a1`).
- **UI:** Fully adaptive light mode styling to brand card (`953b810`).
- **UI:** Sign-in UI layout and animated background migrated into design system (`c7c60ac`).
- **UI:** Redesigned sign-in experience (`3fa8ee2`).
- **Docs:** Comprehensive badge and tag references added to design system docs (`55b4d3c`).
- **Docs:** Missing review attachments specification added to README (`420709a`).
- **Docs:** Project context and AI rule configuration (`99ca7f1`).
- **Docs:** Workspace footer documentation added to design system (`0d6f3cf`).
- **UI:** Added Terms & Conditions acceptance step to the sign-up flow, requiring explicit agreement before account creation (`d95578d`).
- **UI:** Added "see/unsee" password visibility toggle on password and confirm-password inputs in the sign-up form (`d95578d`).
- **UI:** Added Tag Cluster & Overflow component (`.ui-tags-cluster`, `.ui-tags-more`, `.ui-tags-popover`) limiting visible badges to 2 with an interactive `+N` badge that reveals remaining tags on hover or click.

### Changed
- **Docs:** Updated `ai-context.md` to match the current repository. It now documents the `app/` React workspace (installed stack, registered routes, providers, components, shared mockup CSS, and the `serve-mockup` Vite plugin) and the extracted per-page CSS/JS under `mockup/assets/{css,js}/pages/`. Also added: the full mockup route inventory, sidebar iframes and footer includes, current modal implementations, the shared loading/navigation cache, the MoM storage location, and PR rules from MoM #1, #6, and #7. Corrected outdated items: React code now exists in `app/`, legacy classes are gone from `global.css`, `.gitignore` coverage has expanded, and the Inter and inline-style examples were wrong. Recorded new debt: unwired Tailwind and unused `zod`/`lucide-react`, duplicated tokens, unreferenced auth/admin page scripts, the missing `background.css` link, the undeclared `targetKey` in `admin-sidebar.js`, the stale `chat-enter.cjs` test, and README/DESIGN_SYSTEM references to paths that do not exist yet.
- **Admin Departments/Programs/Faculty:** Removed the extra Add/Edit confirmation step per Team Lead clarification. Submitting a valid Add or Edit form now executes the operation immediately (no second dialog). The shared `admin-entity-confirm.js` module, the `#entityConfirmModal` markup and its script tag on all three pages, and the `.confirm-modal`/`.confirm-record` CSS were removed. Form validation, modal layouts/headings/button labels, and success toasts (shown only after a successful operation) are unchanged. The Remove/Delete confirmation modals remain fully intact and still require explicit confirmation.
- **Admin Departments/Programs/Faculty:** Renamed the Edit modal primary action button from "Confirm" to "Update" on all three pages. The label is set by the current operation in the shared modal logic, so Add still shows "Add Department"/"Add Program"/"Add Faculty" and Edit shows "Update"; switching between Add and Edit always displays the correct label.
- **Admin Departments/Programs/Faculty:** Updated the Remove modals to match the design system. Removed the top-right X button and restored a secondary "Cancel" button beside the primary "Confirm" button in a standard `.modal-actions` row (reusing `.ui-btn-outline`/`.modal-btn-cancel` and `.ui-btn-primary`/`.modal-submit`). Cancel dismisses the modal without removing the record; Confirm still performs the removal. The warning alert, icon, irreversible-action message, heading, and Outfit typography are unchanged. The obsolete `.remove-modal .modal-close` and full-width `.modal-submit` CSS rules were removed.
- **Admin Departments/Programs/Faculty:** Moved the confirmation notice from the removed "Confirm Edit" step into the existing Edit modal. Each Edit modal now shows an inline `.ui-alert ui-alert--info` notice ("Confirm Update") with the established icon, colors, typography, and spacing, informing the admin they are about to update the record (no irreversible-action warning). The notice is hidden by default and toggled by the current operation, so it appears only in Edit mode and never affects the Add modal's labels, fields, or behavior. The single-modal workflow, editable Name field, "Cancel"/"Update" buttons, unchanged/whitespace-only validation, and success toasts are preserved; Remove modals still require explicit confirmation.
- **Admin Departments/Programs/Faculty:** Refined the Edit modal confirmation notice to match the original "Confirm Edit" design (commit `bea6405b`). The notice was moved inside the `.modal-form` so it inherits the same 20px horizontal padding as the modal header and fields, aligning it with the rest of the modal instead of rendering full-bleed against the card edge. It now uses the form's natural 14px gap for spacing, so it reads as an integrated part of the modal rather than a separate oversized component. The `.ui-alert--info` container, circle-info icon, colors, and Outfit typography are unchanged, and no functional behavior was altered.
- **Admin Departments/Programs/Faculty:** Added the same confirmation notice to the Add modals. Each Add modal now shows an inline `.ui-alert ui-alert--info` notice ("Confirm Addition" / "You are about to add this â€¦ record. Review the details below before proceeding.") reusing the exact Edit notice component, colors, icon, typography, border, and spacing, positioned above the form fields. The notice is informational only â€” clicking the primary Add button still submits a valid form immediately with no extra dialog. Both notices are toggled by the current operation, so Add shows "Confirm Addition" and Edit shows "Confirm Update" with no incorrect messages when switching between modes. Modal headings, primary button labels, validation, success toasts, and cancellation are unchanged.
- **Admin students:** Renamed the add modal title from "Create Student" to "Add Student" (`79cbb2f`).
- **Admin students:** Aligned the student modal with the Faculty Register Student form by placing First Name and Last Name together and Middle Name below. The submit button now reads "Add Student" when adding and "Update Student" when editing (`9a7e39a`).
- **UI:** Standardized Portal Modals across `components.css`, `design-system.html`, and Admin application pages (`faculty-applications.html`, `student-applications.html`, `department-applications.html`, `program-applications.html`) to strictly follow the **Standard Card** container specification (`background: var(--card)`, `border: 1px solid var(--border)` with 16px radius and dark shadow), eliminating light `#444746` backgrounds and outer terracotta borders (`2c7ab3f`, `f52e935`).
- **UI:** Standardized modal form inputs, dropdowns, and textareas to use standard form controls with a thin lighter-shade border (`border: 1px solid var(--input)`), muted background (`var(--muted)`), and 10px radius (`2c7ab3f`, `f52e935`).
- **UI:** Upgraded the "Reason for rejection" field to support vertical manual resizing and dynamic auto-expansion on input, and enforced it as a mandatory field with required indicators (`*`) and client-side validation before confirmation (`2c7ab3f`, `f52e935`).
- **UI:** Updated modal "Confirm Rejection" submit buttons to use the primary terracotta CTA color (`background: var(--primary, #D97251)`, `#000000` text, bold font-weight) (`2c7ab3f`, `f52e935`).
- **UI:** Standardized all entity creation actions (`.add-button`) across Admin and Faculty portals (Add Student, Add Faculty, Add Department, Add Program, Register Student, Propose Program) with unified terracotta background (`#D97251`), bold black text (`#000000`), 38px height, and standard SVG plus icon (`96f3c46`, `f55cc9d`, `028c16b`).
- **UI:** Updated Portal Sidebar navigation dark mode palette to exact specifications: `#1F1E1D` sidebar background, `#181716` border, active item with `#D97251` terracotta background and bold black text/icon (`#000000`), and inactive items with `#98938D` text and `rgba(255,255,255,0.05)` hover background (`96f3c46`, `4e5e61b`).
- **UI:** Replaced circular avatar bubbles in data table rows with clean, accessible typography (`<strong>Name</strong>` + `<span class="muted">email</span>`) (`4e5e61b`).
- **UI:** Generalized design system badges and chips into 4 portal-agnostic semantic groups (Operational & Lifecycle, Entity Classification & Origin, Audit Activity & Mutation Events, Domain & Competency Assessment) (`4e5e61b`).
- **UI:** Merged Workspace Frame section in the design system to unify the top header status bar, toast feedback notifications, and pinned viewport footer (`.workspace-footer`) (`4e5e61b`).
- **UI:** Standardized dashboard and table action links with right arrows across Admin and Faculty portals to use `.ui-link-neutral` with smooth 4px animated glide (`96f3c46`, `f55cc9d`, `028c16b`).
- **UI:** Enforced strictly comma-separated inputs for review tags.
- **UI:** Replaced the markdown Write/Preview tabbed interface with inline live visual formatting.
- **UI:** Routed standalone register student links directly into the student table modal overlay.
- **UI:** Unified all four admin proposal tables with the design-system table layout, spacing, typography, action buttons, status chips, checked-row state, and responsive widths (`2e07cc7`).
- **UI** Aligned header and row widths across all four tables, centered Faculty Role/Status and Program/Department Request Type, and added matching right alignment and padding for Faculty Registered Date (`612f426`). Tightened the Proposed By column spacing in Program and Department proposals (`3f5dc97`).
- **UI:** Applied design-system chip styling to proposal registration, request-type, role, and status badges (`a36c2e7`).
- **UI:** Standardized approval and rejection controls, including side-by-side row actions and selection-aware bulk actions (`2bf5185`).
- **UI:** Aligned dashboard pending-queue counts with the proposal rows shown in each queue (`2e07cc7`).
- **UI:** Standardized data table pagination limits to 5, 10, and 20, defaulting to 5 rows per page globally.
- **UI:** Streamlined the Design System tables showcase by removing redundant Program and Department mockups.
- **UI:** Standardized interactive cards and extracted global arrow animations (`70da99c`).
- **UI:** Refactored faculty dashboard Quick Links to use standard `.ui-card-interactive` components (`70da99c`).
- **UI:** Optimized internal card spacing and layout gaps for a tighter dashboard UI (`70da99c`).
- **UI:** Introduced `.ui-link-neutral` utility class for text links transitioning to primary color on hover (`70da99c`).
- **UI:** Overhauled chat interface for exact mockup parity and dynamic resizing (`e09f61d`, `66ac09c`).
- **UI:** Refined user chat message styling using adaptive color-mix() blending (`c9a39a0`).
- **UI:** Aligned design system pagination with faculty implementation pill layout (`0292ad3`).
- **UI:** Upgraded hardcoded tags to dynamic design system badges globally (`f2f6d2c`).
- **UI:** Implemented design system chat interface and dynamic message generation (`85df957`).
- **Docs:** Renamed project context file to `ai-context.md` (`1460e62`).
- **Docs:** Updated action item assignees in minutes of meeting 05 (`6082a87`).
- **Docs:** Updated project team table with designated UI/UX roles in README (`9d232d9`).
- **Docs:** Incorporated feedback, amendments A & B, and PM rule into README (`7686481`).
- **UI:** Merged `dev` into `mockup-public/auth-signin`, reconciling sign-in and sign-up page changes and removing the unused `SPMIS_LM.png` icon (`0e0658a`).
- **UI:** Replaced the sign-in form T&C checkbox with an inline legal notice ("By signing in, you agree to our Terms of Service") linking to the full terms (`f8e83f4`).
- **UI:** Enhanced sign-up Terms & Conditions step with scroll-to-bottom detection, keeping the acceptance checkbox disabled until the user scrolls completely through the terms content (`f8e83f4`).
- **UI:** Removed the terracotta orange border (`#D97251`) on the top and left viewport edges across all pages (`body` in `global.css` and `.app-canvas` in Admin pages), establishing a clean borderless full-screen layout (`2c7ab3f`, `f52e935`).
- **UI:** Removed orange borders in the Living Style Guide (`design-system.html`), eliminating terracotta borders on the modal preview, the sidebar user profile divider, and setting explicit borderless styling on `body` (`2c7ab3f`).
- **UI:** Updated "View all applications →" on the Faculty dashboard to render in white/foreground by default and hover to terracotta orange (`#D97251`) with smooth rightward arrow translation, matching the Admin portal action affordance (`37defc8`).
- **UI:** Upgraded Faculty portal Students roster table (`mockup/pages/faculty/students.html`) to display at most 2 review tags per student row with an accessible, keyboard-friendly `+N` popover counter to eliminate column crowding (`37defc8`, `2c7ab3f`).
- **UI:** Updated the logout confirmation dialog across Admin and Faculty portals and the Living Design System (`admin-sidebar.js`, `faculty-sidebar.js`, `design-system.html`, `DESIGN_SYSTEM.md`) to use the outline action button (`.ui-btn ui-btn-outline`) for the "Cancel" action instead of the secondary button style (`f52e935`, `2c7ab3f`).
- **Docs:** Documented the Tag Cluster & Overflow Counter pattern and uniform tag borders in `docs/DESIGN_SYSTEM.md` and `mockup/pages/design-system.html` (`2c7ab3f`).

### Fixed
- **A11y:** Named 61 previously unlabeled controls across admin and faculty pages, the living style guide, and the generated queue rejection panel. Added descriptive search/filter/chat names, application-specific checkbox names, and a valid label association for the editable review field and rejection textareas.
- **UI:** Restored the interactive hover effect on Faculty Chat prompt cards (`mockup/pages/faculty/chat.html`, `mockup/pages/design-system.html`, and `mockup/assets/css/components.css`) with terracotta orange border (`#D97251`), subtle warm background tint, `-2px` vertical lift, and soft elevation shadow; clicking any card (or pressing Enter/Space) automatically sends the prompt into the conversation and triggers automated AI evaluation synthesis. Fixed an uncaught TypeError on non-existent `#retry` that previously blocked script execution and event registration (`c439f2b`, `2c7ab3f`).
- **UI:** Excluded `#chat-form` from generic form submission success toasts to prevent toast clutter on chat messages (`c439f2b`).
- **UI:** Updated the "View Full Profile →" button (`.view-profile-btn` / `.ui-chat-context-card .ui-btn-outline`) across `chat.html`, `design-system.html`, and `components.css` to transition its text, border, and trailing animated arrow (`&rarr;`) to terracotta orange (`var(--primary, #D97251)`) on hover (`c439f2b`, `2c7ab3f`).
- **UI:** Removed redundant "Track your proposals" secondary links from Faculty portal Programs and Departments pages (`mockup/pages/faculty/programs.html`, `mockup/pages/faculty/departments.html`) to declutter the interface and rely on standard sidebar navigation (`37defc8`).
- **UI:** Restored missing footer on Admin Faculty Applications page (`mockup/pages/admin/faculty-applications.html`) by removing a stray closing `</div>` tag that prematurely ended `<main class="section-container">`, keeping `.admin-footer` neatly docked at the bottom of the viewport (`f52e935`).
- **UI:** Standardized Admin Dashboard layout (`mockup/pages/admin/dashboard.html`) to use `.app-canvas`, `#sidebar-menu.sidebar.sidebar-frame`, `<main class="section-container">`, standard `.admin-top-header`, and pinned `.admin-footer`, verifying all 10 admin portal pages have consistent top headers and bottom footers (`f52e935`).
- **UI:** Changed the sidebar horizontal divider line (`.sidebar-divider`) above the user account card from orange (`rgba(217, 114, 81, 0.35)`) to `#42423F` in `mockup/assets/css/components.css`, matching the exact color tone of the top header and bottom footer borders (`f52e935`, `2c7ab3f`).
- **UI:** Fixed broken SVG icon for Faculty Applications in `mockup/assets/js/admin-sidebar.js` and across all admin static HTML files by repairing the missing clipboard arc and line path (`H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2`), and polished the Student Applications inbox flap polyline (`f52e935`).
- **UI:** Eliminated button jumping and vertical shifting during navigation by locking all sidebar navigation buttons (both active and inactive) to an identical `min-h-[40px] h-[40px] px-3.5 rounded-2xl` height across CSS and markup (`f52e935`, `2c7ab3f`).
- **UI:** Standardized page controls vertical alignment across all admin pages by removing custom `padding: 14px 0 0;` on `student-applications.html`, enforcing global 52px height for `.controls-container`, 60px height for `.heading-wrapper`, and 38px height for `.add-button` (`.btn-add`) in `components.css` (`f52e935`, `2c7ab3f`).
- **UI:** Standardized contextual breadcrumb text in the top header bar across all admin pages (`Overview`, `Faculty Proposals`, `Student Proposals`, `Program Proposals`, `Department Proposals`, `Student Roster`, `Departments`, `Programs`, `Faculty`, `Audit Log`) (`f52e935`).
- **UI:** Enhanced table checkbox behavior across Admin portal tables (`admin-table.js`, `faculty-applications.html`, `student-applications.html`, `department-applications.html`, `program-applications.html`): clicking any table row triggers and toggles its own checkbox; when some (not all) rows are selected, the top "select all" checkbox retains its white checkmark without turning terracotta orange, and turns solid terracotta orange with a white checkmark only when all visible rows are selected (`f52e935`, `2c7ab3f`).
- **UI:** Enforced global uniform typography across all components in `global.css` and `components.css`, guaranteeing `var(--font-sans, 'Outfit', sans-serif)` applies uniformly across modals, alert messages, confirmation dialogs, toast notifications, form controls, and data tables (`2c7ab3f`).
- **UI:** Unified all badge and tag borders in `mockup/assets/css/components.css`, applying explicit 1px tinted borders to `.ui-badge--amber`, `.ui-badge--rose`, and `.ui-badge--neutral` to ensure uniform border consistency across all Domain & Competency Assessment tags (`2c7ab3f`).
- **UI:** Fixed broken data tables on mobile viewports (<768px) across Admin and Faculty portals by ensuring wrapper containers scroll horizontally (`overflow-x: auto !important`, `-webkit-overflow-scrolling: touch`) and data tables maintain a stable `min-width: 680px` (`2c7ab3f`).
- **UI:** Removed breaking `min-width: 880px` constraint on `.app-canvas` in Admin portal pages (`audit-log.html`, `departments.html`, `faculty.html`, `programs.html`, `students.html`), allowing layouts to adapt cleanly to mobile viewports (`f52e935`).
- **UI:** Fixed text truncation on Department filter dropdowns by expanding width to `195px` so "Department of..." displays fully without clipping ("Departmen...") (`f55cc9d`, `028c16b`).
- **UI:** Fixed page switching blink and flickering in the Admin portal by pre-rendering persistent sidebar markup and integrating client-side prefetching (`bd915b5`, `f55cc9d`).
- **UI:** Fixed `.nav-btn-active` font and icon color overrides in `components.css` to enforce high-contrast black text (`#000000 !important`) (`96f3c46`).
- **UI:** Fixed review editor placeholder text persisting over newly inserted bulleted or numbered list items.
- **Bug:** Fixed inline rejection panels so they span the full queue table, remain unique, close correctly, and clear when the queue modal closes (`b342595`, `2e07cc7`).
- **Bug:** Fixed proposal search, row selection highlighting, duplicate rejection panels, and horizontal table overflow (`2e07cc7`).
- **Bug:** Fixed queue table alignment and missing faculty status cells across the four proposal views (`2e07cc7`).
- **UI:** Fixed table pagination chevron vertical alignment by enforcing `min-width: 4rem` and restoring flexbox positioning.
- **Bug:** Resolved severe Javascript `SyntaxError` in the Faculty portal rendering engine caused by string literal newlines, restoring all tables.
- **UI:** Removed outdated quick action buttons from the Faculty Applications page.
- **UI:** Reverted experimental fixed-height constraints on chat containers to restore natural dynamic scaling (`242e95c`).
- **UI:** Fixed aggressive CSS wildcard overrides causing dark backgrounds and overlapping borders on dashboard panels (`70da99c`).
- **UI:** Fixed chat message text wrapping and reduced internal padding (`fc2408e`).
- **UI:** Resolved chat light mode styling overrides (`b71a1a1`).
- **UI:** Wrapped all remaining sections in the styleguide container to prevent full-screen spill (`b7daf54`).
- **UI:** Enforced light mode color overrides on nested auth elements (`847465b`).
- **UI:** Resolved encoding artifacts and ensured dark background fallback for auth card (`22cd0c3`).
- **UI:** Enabled native scrolling on main container to prevent footer overlap and hide visual scrollbars (`4c1d697`).
- **UI:** Resolved character encoding corruption in style guide footer, copyright symbols, and arrows (`715459d`, `da3d3f5`).
- **UI:** Corrected corrupted characters in password placeholder (`b61f807`).
- **UI:** Corrected javascript syntax error in generate function (`a0ca4b3`).
- **UI:** Removed hardcoded legacy orange borders and corrected component focus states (`9fbc3c9`, `567aa26`).
- **UI:** Removed stray text beside the closing `</html>` tag in the sign-up page markup (`f84144f`).


## [Milestone 1] - YYYY-MM-DD
<!-- Milestone release updates -->

### Added
- <!-- New additions -->

### Changed
- <!-- Modifications -->

### Fixed
- <!-- Bug fixes -->
