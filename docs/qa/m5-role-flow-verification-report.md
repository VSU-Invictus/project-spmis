## Live Role-Flow Verification: Results

**Environment:** https://project-spmis-git-feat-m5-integration-8f4ccd-mrasis1s-projects.vercel.app (Vercel preview of `feat/m5-integration`, real Supabase)
**Tester:** @reeseBan (QA Lead), @dollyraexe (QA)

### Results

| Role | Flow | Result | Notes |
|---|---|---|---|
| Pending Faculty | Sign up, pending/restricted screen, Faculty/Admin routes blocked | ✅ PASS | |
| Admin | Approve pending faculty, approve entity/student, Audit Log entries, Faculty review routes blocked | ✅ PASS | |
| Active Faculty | Register student, write/edit/hide review, search/filter, AI Chat, Admin portal blocked | ✅ PASS | Initial Dec 2–3 preview had `#315`, `#317`, and intermittent `#297` (all resolved in follow-up PRs). |

### Defects

| Issue | Severity | Status |
|---|---|---|
| Signup and Google login failed on `project-spmis-two.vercel.app` | Blocking | Fixed via env var correction and redeploy. Signup and role flows pass on the preview URL above. |

*Correction (2026-12-08):* Core role-based routing and authorization guards passed during this preview run, and no mock student/review data leaks were observed from PostgREST. However, the subsequent 12-point QA pass (`docs/qa/m5-12-point-qa-report.md`) logged three defects on this same preview build: an uncaught `document.body.scrollTop` `TypeError` on page load (`#315`), a hardcoded welcome-state reference card in AI Chat (`#317`), and intermittent `AI_PROVIDER_ERROR` responses on the Gemini free tier (`#297`). All three issues were resolved and merged into `feat/m5-integration-and-deployment` prior to M5 sign-off.

### Authorization checks
- Pending Faculty blocked from Faculty/Admin tools ✅
- Admin blocked from Faculty review mining/writing ✅
- Active Faculty blocked from Admin portal ✅

### Evidence
- Pending Faculty: 

<img width="573" height="281" alt="image" src="https://github.com/user-attachments/assets/959908e3-f0f8-4b91-ad8e-8415a995ab82" />

- Admin: 

<img width="572" height="282" alt="image" src="https://github.com/user-attachments/assets/48c06240-802a-4f26-bfbf-8b122db0f69a" />

- Active Faculty: 

<img width="571" height="279" alt="image" src="https://github.com/user-attachments/assets/2e1944fc-18ff-42d2-96b8-d9621e9fc824" />

- Signup bug before:

<img width="571" height="280" alt="image" src="https://github.com/user-attachments/assets/c197aaea-825b-4c79-9e60-c34cdb288f09" />

### Data
Only synthetic accounts and students were used (`faculty.qa@example.edu`, `Soobin Choi`). No real data was entered.
