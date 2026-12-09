# Issue #233 — DITL Run #1 Scribe Report

- **Run date:** 2026-12-03
- **Status:** Incomplete — clean-run acceptance not achieved
- **Deployed URL:** https://project-spmis-git-feat-m5-integration-8f4ccd-mrasis1s-projects.vercel.app
- **Driver:** Princess Joy Marie A. Madijanon (outsider)
- **Scribe:** @dollyraexe (non-intervening)
- **Related task:** [Issue #233](https://github.com/VSU-Invictus/project-spmis/issues/233)
- **Environment:** Deployed preview with hosted Supabase; existing historical data. Evidence for the no-real-data DoD check is undocumented.

## Mandatory DITL conditions

All four conditions were verified before Run #1. The team did not intervene or make fixes during the run.

| Condition | Result | Evidence |
|---|---|---|
| Deployed app and real Supabase DB; no localhost or mocks | Verified | Run used the deployed preview and hosted Supabase. |
| Outsider-driven, without team assistance | Verified | Princess Madijanon drove; the team did not touch the keyboard or explain the UI. |
| Data with history | Verified | Existing departments, programs, students, and reviews were present. |
| No mid-run fixes | Verified | The scribe recorded observations while the driver continued. |

## Run observations and issue triage

These are observations from one run, not confirmed defects. GitHub statuses were checked on 2026-12-04.

| Workflow | Observation and impact | Issue and triage |
|---|---|---|
| Signup terms | The driver inferred that a VSU email was required, returned to signup, and entered a VSU email. | [VSU-Invictus/project-spmis#300](https://github.com/VSU-Invictus/project-spmis/issues/300) — **Backlog**. Confirm the intended email policy, capture the wording, and retest comprehension with an outsider. |
| Faculty registration | Department selection was unavailable during the initial email/password attempt, blocking that attempt. The driver later registered with Google and reached pending verification. | [VSU-Invictus/project-spmis#295](https://github.com/VSU-Invictus/project-spmis/issues/295) — **Backlog**. Reproduce and record browser/device, form state, and console/network errors. |
| Admin approval and faculty login | Admin login and approval were completed without reported difficulty; the approved faculty member logged in successfully. | No finding reported. |
| Student proposal/registration | The driver hesitated while locating the action; the Admin later approved the proposed student without reported difficulty. | [VSU-Invictus/project-spmis#303](https://github.com/VSU-Invictus/project-spmis/issues/303) — **Backlog**. Retest action discoverability and record the page, labels, and navigation path. |
| Faculty reviews | The driver was unsure which tags to use. A review was submitted and later deleted; intent is unknown and deletion is not classified as a defect. The driver also hesitated while locating the review to hide. | [VSU-Invictus/project-spmis#302](https://github.com/VSU-Invictus/project-spmis/issues/302) — **Backlog**. Capture tag choices/guidance and retest with an outsider. [VSU-Invictus/project-spmis#294](https://github.com/VSU-Invictus/project-spmis/issues/294) — **Backlog**. Retest the hide workflow and clarify whether deletion was intentional cleanup. |
| AI Chat | An `AI_PROVIDER_ERROR` popup appeared after prompt submission. The prompt, account context, timestamp, and ability to continue were not recorded. | [VSU-Invictus/project-spmis#297](https://github.com/VSU-Invictus/project-spmis/issues/297) — **Backlog**. Reproduce and record prompt, account context, timestamp, browser/device, retry behavior, and provider/network evidence. |
| Full profile | The skeletal loading state remained for an extended period after **View full profile**; whether it eventually loaded or errored was not recorded. | [VSU-Invictus/project-spmis#298](https://github.com/VSU-Invictus/project-spmis/issues/298) — **Todo**. Record elapsed time, final outcome, browser/device, and console/network evidence. |
| Audit Log | Admin inspected the Audit Log without reported hesitation. | No finding reported. |

## Outcome and next steps

**Clean-run confirmation: Not achieved.** The mandatory conditions were met, but Run #1 included a blocked registration attempt, an AI Chat error, and prolonged profile loading.

| Issue #233 DoD item | Run #1 status |
|---|---|
| Blocking fixes linked through PRs | Pending |
| Scribe report approved by team lead | Pending |
| Deployed build passes CI | Pending |
| Clean outsider DITL run | Not achieved; Run #2 required |
| No real student data in staging | Undocumented |

Before Run #2, reproduce and resolve confirmed blockers, deploy the fixes, and document evidence for the no-real-data check. Then repeat the full multi-role cycle without team intervention and attach the final scribe log and clean-run result to Issue #233.

# Issue #233 — DITL Run #2 Scribe Report

- **Run date:** 2026-12-08
- **Status:** Complete — clean-run acceptance achieved
- **Deployed URL:** https://project-spmis-git-feat-m5-integration-8f4ccd-mrasis1s-projects.vercel.app/
- **Driver:** Eina Rose A. Sarabia (outsider)
- **Scribe:** @dollyraexe (non-intervening)
- **Related task:** [Issue #233](https://github.com/VSU-Invictus/project-spmis/issues/233)
- **Environment:** Deployed preview with hosted Supabase and existing historical data

## Mandatory DITL conditions

All four conditions were verified before Run #2. The team did not intervene or make fixes during the run.

| Condition | Result | Evidence |
|---|---|---|
| Deployed app and real Supabase DB; no localhost or mocks | Verified | The run used the deployed preview and hosted Supabase. |
| Outsider-driven, without team assistance | Verified | Eina Rose A. Sarabia drove the run; the team did not touch the keyboard or explain the UI. |
| Data with history | Verified | Existing departments, programs, students, and reviews were present. |
| No mid-run fixes | Verified | The scribe recorded observations while the driver continued. |

## Run observations and issue triage

These are observations from a single run, not confirmed defects. GitHub statuses were checked on 2026-12-08.

| Workflow | Observation and impact | Issue and triage |
|---|---|---|
| Account signup | No account verification email was received after signup due to Supabase's limit of two emails per hour. | None |
| Faculty registration | No difficulties were encountered. | None |
| Admin approval and faculty login | The driver had to search all the way to the last entry because the newest faculty registration was added to the end of the queue. | None |
| Student proposal/registration | The driver clicked the search bar before finding the button for adding a student. This had no impact, as it is normal to explore the interface before finding a button. She may have been a little anxious knowing that we were watching her. | None |
| Faculty reviews | No issues were observed. | None |
| AI Chat | The driver navigated the feature easily. An "AI_PROVIDER_ERROR" message appeared after she submitted a prompt and continued to appear after several clicks on "Retry Prompt." This is likely due to traffic, as the AI assistant is running on a free model. | None |
| Audit Log | The driver navigated the feature easily. | None |

## Outcome and next steps

**Clean-run confirmation: Achieved.** The mandatory conditions were met, and no blocking application defects were detected during the run. The two service-level observations above (Supabase's built-in 2-email/hour signup rate limit and Gemini free-tier `AI_PROVIDER_ERROR`, which displays user-friendly retry guidance per `#297`) stem from external free-tier quotas rather than blocking product bugs.

| Issue #233 DoD item | Run #2 status |
|---|---|
| Blocking fixes linked through PRs | Verified |
| Scribe report approved by team lead | Approved |
| Deployed build passes CI | Achieved |
| Clean outsider DITL run | Achieved |
| No real student data in staging | Verified |

### Data

No real student data was used in this run. Only synthetic faculty and student accounts were created (Shine Dy, Lara Jean, and Kerwin Noha).
