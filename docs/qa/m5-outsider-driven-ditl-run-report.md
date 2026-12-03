# Issue #233 — Outsider-Driven Day in the Life Acceptance Run

**Report status:** Incomplete — not a clean run
**Run date:** 2026-12-03
**Deployed URL:** https://project-spmis-git-feat-m5-integration-8f4ccd-mrasis1s-projects.vercel.app (Vercel preview of `feat/m5-integration-and-deployment`, real Supabase)
**Related task:** [Issue #233](https://github.com/VSU-Invictus/project-spmis/issues/233)
**Driver:** Princess Madijanon (outsider)
**Scribe:** @dollyraexe (non-intervening)
**Data environment:** Hosted Supabase with historical/synthetic data

---

## 1. Run Requirements

All four mandatory conditions were verified before Run #1 started. The run itself was incomplete and is not accepted as a clean run.

| Requirement | Status | Evidence |
|---|---|---|
| Deployed URL and real hosted Supabase database; no localhost or mocks | Verified | Deployed preview URL above; hosted Supabase, not localhost or a mock |
| Driven by an outsider with no team-member intervention or explanation | Verified | Princess Madijanon drove; team did not touch the keyboard or explain the UI |
| Started from data that already contains history | Verified | Existing departments, programs, students, and reviews were present; this was not a fresh empty reset |
| No fixes or configuration changes during the run | Verified | Scribe recorded defects and hesitations while the driver continued; no mid-run fixes |

Every defect or hesitation must be logged as an issue or follow-up while the run continues. No implementation or configuration fixes were made during Run #1.

### Run #1 — Scribe Log

- **Run status:** Incomplete — not a clean run
- **Start conditions:** All four mandatory DITL conditions above were verified before starting.
- **Observation:** Detailed scenario results and any defects or hesitations should be recorded in the logs below; the run did not reach clean-run acceptance.

### Run #1 Observations

#### Signup and Faculty Registration

- The driver initially entered an email and password instead of selecting **Continue with Google**.
- The terms statement led the driver to believe a VSU email was required. The driver returned to signup and entered a VSU email ([VSU-Invictus/project-spmis#300](https://github.com/VSU-Invictus/project-spmis/issues/300)).
- On **Complete Faculty Registration**, the driver could enter a name but could not select a department ([VSU-Invictus/project-spmis#295](https://github.com/VSU-Invictus/project-spmis/issues/295)).
- The driver could not click **Submit Registration** and returned to sign-in.
- The driver then used **Continue with Google**, completed faculty registration, and reached the pending-verification page.

#### Admin Approval and Login

- Admin login completed without reported difficulty.
- After the faculty account was approved, the faculty member successfully logged in.
- Admin approval of the proposed student completed without reported difficulty.

#### Student Proposal or Registration

- The driver hesitated while locating the action to propose or register a student ([VSU-Invictus/project-spmis#303](https://github.com/VSU-Invictus/project-spmis/issues/303)).

#### Faculty Reviews

- The driver took time to locate the action for writing a review.
- The driver was unsure which tags to use ([VSU-Invictus/project-spmis#302](https://github.com/VSU-Invictus/project-spmis/issues/302)).
- The review was submitted and later deleted. The notes do not establish whether deletion was intentional test cleanup, so it is not recorded as a defect.
- When attempting to hide a review, the driver hesitated while locating the previously submitted review ([VSU-Invictus/project-spmis#294](https://github.com/VSU-Invictus/project-spmis/issues/294)).

#### Faculty Search and AI Chat

- After submitting a prompt in AI Chat, the application displayed an `AI_PROVIDER_ERROR` popup ([VSU-Invictus/project-spmis#297](https://github.com/VSU-Invictus/project-spmis/issues/297)).
- The prompt, account, timestamp, and whether the driver could continue afterward were not recorded.

#### Full Profile

- After selecting **View full profile**, the page remained in a skeletal loading state for an extended period ([VSU-Invictus/project-spmis#298](https://github.com/VSU-Invictus/project-spmis/issues/298)).
- The notes do not establish whether the page eventually loaded or displayed an error.

#### Audit Log

- The Admin inspected the Audit Log without reported hesitation.

### Findings Filed and Triage

The following are scribe findings, not confirmed defects. Each is tracked in the linked issue; reproduction and browser/device details remain outstanding where noted. GitHub triage statuses below were checked on 2026-12-04.

#### Functional Findings for Reproduction

##### 1. Faculty Registration — Department Selection Unavailable

- **Issue:** [VSU-Invictus/project-spmis#295](https://github.com/VSU-Invictus/project-spmis/issues/295)
- **Observed:** The driver could not select a department during the initial email/password registration attempt.
- **Impact:** The initial registration attempt could not proceed.
- **Triage (Backlog):** Reproduce and record browser/device details and any relevant console or network errors.

##### 2. Faculty Registration — Submit Action Unavailable

- **Issue:** [#296 — Faculty registration submit action is unavailable](https://github.com/VSU-Invictus/project-spmis/issues/296)
- **Observed:** The driver could not click **Submit Registration** and returned to sign-in.
- **Impact:** The initial registration attempt was blocked.
- **Follow-up:** Reproduce; record the form state, validation messages, and browser/device details.

##### 3. AI Chat — `AI_PROVIDER_ERROR`

- **Issue:** [VSU-Invictus/project-spmis#297](https://github.com/VSU-Invictus/project-spmis/issues/297)
- **Observed:** An `AI_PROVIDER_ERROR` popup appeared after prompt submission.
- **Impact:** AI Chat did not complete successfully in this attempt.
- **Triage (Backlog):** Reproduce and record the prompt, account context, timestamp, browser/device, retry behavior, and provider/network evidence.

##### 4. Full Profile — Prolonged Loading State

- **Issue:** [VSU-Invictus/project-spmis#298](https://github.com/VSU-Invictus/project-spmis/issues/298)
- **Observed:** The skeletal loading state remained for an extended period after **View full profile** was selected.
- **Impact:** Access to full profile details may have been blocked.
- **Triage (Todo):** Determine whether the profile eventually loads or displays an error; record elapsed time, browser/device, and console/network evidence.

#### Usability Findings — Track Each Hesitation

##### 5. Signup Path — `Continue with Google` Not Initially Chosen

- **Issue:** [#299 — Signup methods are not immediately discoverable](https://github.com/VSU-Invictus/project-spmis/issues/299)
- **Observed:** The driver initially chose email/password rather than **Continue with Google**.
- **Impact:** The signup path was initially diverted.
- **Follow-up:** Ask another outsider to complete signup and report whether the intended path is immediately obvious.

##### 6. Terms Statement — Email Requirement Misunderstood

- **Issue:** [VSU-Invictus/project-spmis#300](https://github.com/VSU-Invictus/project-spmis/issues/300)
- **Observed:** The driver believed a VSU email was required.
- **Impact:** The misunderstanding redirected the driver to return to signup and enter a VSU email.
- **Triage (Backlog):** Verify the intended email policy, capture the exact signup text, and ask another outsider whether it is clear.

##### 7. Review Workflow — Writing Action Difficult to Locate

- **Issue:** [#301 — Review-writing action is difficult to locate](https://github.com/VSU-Invictus/project-spmis/issues/301)
- **Observed:** The driver took time to locate the review-writing action.
- **Impact:** The review workflow was delayed.
- **Follow-up:** Ask another outsider to locate the review-writing action; record the navigation path and any hesitation.

##### 8. Review Tags — Selection Guidance Unclear

- **Issue:** [VSU-Invictus/project-spmis#302](https://github.com/VSU-Invictus/project-spmis/issues/302)
- **Observed:** The driver was unsure which tags to use.
- **Impact:** Review completion was delayed while the driver considered tag choices.
- **Triage (Backlog):** Capture the tag options and current guidance, then ask another outsider to explain and select suitable tags.

##### 9. Student Workflow — Proposal or Registration Action Difficult to Locate

- **Issue:** [VSU-Invictus/project-spmis#303](https://github.com/VSU-Invictus/project-spmis/issues/303)
- **Observed:** The driver hesitated while locating the action to propose or register a student.
- **Impact:** The student workflow was delayed.
- **Triage (Backlog):** Ask another outsider to locate and start student proposal or registration; record the page, labels considered, and navigation path.

##### 10. Review Visibility — Hide Action Difficult to Locate

- **Issue:** [VSU-Invictus/project-spmis#294](https://github.com/VSU-Invictus/project-spmis/issues/294)
- **Observed:** The driver hesitated while locating the previously submitted review to hide.
- **Impact:** Review visibility management was delayed; failure to hide was not reported.
- **Triage (Backlog):** Ask another outsider to find and hide a submitted review, then confirm the expected visibility result. Establish whether the observed deletion was intentional cleanup; do not treat it as a defect without evidence.

---

## 2. DITL Roles and Personas

Use only synthetic accounts and synthetic student records. Do not enter real student or personal data.

| Persona | Purpose | Account/result |
|---|---|---|
| Outsider / first-time visitor | Discover and evaluate the public experience | Pending |
| Pending faculty | Complete onboarding and observe restricted access | Pending |
| Active faculty | Search, review, and chat using existing history | Pending |
| Active admin | Verify approvals, CRUD, and audit visibility | Pending |

---

## 3. 12-Point Acceptance Checklist

| # | Criterion | Auth/Public | Faculty | Admin | Evidence / Notes |
|---|---|---:|---:|---:|---|
| 1 | Direct load and hard-refresh/deep-link routing | Pending | Pending | Pending | |
| 2 | Role and authorization guards | Pending | Pending | Pending | |
| 3 | Real live data; no mock or fixed-card data leaks | Pending | Pending | Pending | |
| 4 | Loading and skeleton states | Pending | Pending | Pending | |
| 5 | Empty states | Pending | Pending | Pending | |
| 6 | Error states and inline validation | Pending | Pending | Pending | |
| 7 | Core CRUD and end-to-end persistence after reload | Pending | Pending | Pending | |
| 8 | Responsive layout and overflow | Pending | Pending | Pending | |
| 9 | Theme and design-system consistency | Pending | Pending | Pending | |
| 10 | Keyboard navigation and accessibility | Pending | Pending | Pending | |
| 11 | Browser console and network cleanliness | Pending | Pending | Pending | |
| 12 | Privacy and security hygiene | Pending | Pending | Pending | |

Status values: `Pass`, `Fail`, `Blocked`, or `Pending`.

---

## 4. DITL Scenario Log

Record each action as observed by the outsider, with no coaching or team explanation.

| Step | Starting state | Outsider action | Expected result | Actual result | Evidence | Issue |
|---:|---|---|---|---|---|---|
| 1 | Deployed public entry point | First-time visitor explores the app | Clear sign-in or sign-up path | Pending | | |
| 2 | Public/auth flow | Sign up or sign in through the supported method | Accepted account/session or clear verification state | Pending | | |
| 3 | Pending faculty state | Attempt authorized faculty and admin routes | Protected routes remain blocked | Pending | | |
| 4 | Active faculty with history | Search/filter and open a student | Existing historical data renders correctly | Pending | | |
| 5 | Active faculty with history | Create/edit/hide a review | Review persists and history updates correctly | Pending | | |
| 6 | Active faculty | Submit chat prompts | Real response, retrieval, and references appear | Pending | | |
| 7 | Active faculty | Reload, sign out, and return | Session and persisted data remain consistent | Pending | | |
| 8 | Active admin | Process pending application queues | Decisions persist and audit entries appear | Pending | | |
| 9 | Active admin | Perform permitted CRUD | Valid changes persist; conflicts return usable errors | Pending | | |
| 10 | Outsider/unauthorized user | Request protected URLs directly | Redirect or denial is enforced | Pending | | |
| 11 | Across the run | Observe console, network, layout, and keyboard behavior | No blocking runtime or accessibility defect | Pending | | |

---

## 5. Defect and Hesitation Log

The scribe must record every defect or hesitation without intervening or fixing it during the run.

| Time | Persona/screen | Observation | Severity | Reproducible | GitHub issue |
|---|---|---|---|---|---|
| | | | | | |

---

## 6. Completion Decision

The DITL run is clean only when there are:

- no blocking defects;
- no unresolved security or authorization defects;
- no unhandled runtime exceptions;
- no mock data leaks or real personal data;
- all 12 checklist items passing for Auth/Public, Faculty, and Admin scopes.

| Result | Status |
|---|---|
| Accepted | No — Run #1 was incomplete and not clean |
| Repeat required | Yes |
| Rework/issue fixes required | Pending |

**Repeat/acceptance notes:**

Run #1 did not achieve clean-run acceptance. Record detailed findings and the outcome of the repeat run here.
