# Workflow gaps — end-to-end product checklist (2026-12-25)

Checked the "Operion – End-to-End Product Workflow" checklist (phases 1–28) against the code on `feature/two-database-split`.

How it was checked:
- Read-only code search (controllers, services, `web/src` pages).
- The main "missing" claims were re-checked with grep.
- Nothing was clicked through in a browser.

Statuses:
- **Missing**: no backend and no screen.
- **No screen**: the API exists, but no page calls it.
- **Partial**: some of the operation exists.

Fully covered, no gaps: Phase 1 (onboarding), 2 (HR setup), 8 (timetable), 9 (exams).

**Payroll (phase 13) is excluded.** Another session owns it. Its known gaps:
- no automatic attendance or leave deductions
- no salary payment recording or paid status
- payslip is a print page, not a PDF

## Not done

| # | Phase | Item | Status | Evidence / note |
|---|---|---|---|---|
| 1 | 28 Access | Login history | **Built 2026-12-25; API tested live on MySQL (V45), UI not clicked through** | `login_events` (`school/V45`), `/me/login-history`, `/users/{id}/login-history`, `/login-history`; shown under Profile → Security (own history only). The org-wide Settings page was removed 2026-12-26. |
| 2 | 28 Access | Active session management (list and revoke) | **Built 2026-12-25; API tested live on MySQL (V45), UI not clicked through** | `user_sessions` plus a `sid` claim in the access token. `/me/sessions`, admin revoke, logout ends this device only, `logout-all` ends every device. Profile → Security; user detail → Sessions & sign-ins. |
| 3 | 28 Access | Admin-initiated password reset | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | `POST /users/{id}/reset-password` (MEMBERSHIP_MANAGE). Global config `ADMIN_PASSWORD_RESET_VIA_EMAIL` (`school/V90`) picks email link (default) or a one-time temporary password (force change, sessions revoked). Reset button on the user detail page. |
| 4 | 28 Access | Audit coverage per entity | **Checked 2026-12-26: Partial** | Covered: students, enrolments, payments/refunds/waivers/adjustments, admission-fee clearance, marks submit/approve/correct, report cards, attendance submit/lock/unlock/correct, roles, memberships, user status/contact, sessions, HR status/transfer/exit, leave approve/reject/cancel, org settings, payroll. NOT audited: library, transport, inventory, certificates, timetable + substitutions, classes/sections/subjects, terms, academic-year create/mark-current/close, guardians, fee setup (categories, structures, assignments, invoice generation), org profile + branding + campuses, initial marks entry, daily attendance marking, staff attendance, leave apply, profile change requests, applicant inquiry, transfer requests. |
| 5 | 11 Student | Student withdrawal / exit screen | No screen | `StudentExitController` exists. Only graduation is recorded, via the promotion wizard. |
| 6 | 11 Student | Section transfer screen | No screen | `StudentEnrollmentController` reassign-section. It appears only in `generated-types.ts`. |
| 7 | 11 Student | Ad-hoc class change | Partial | Class only changes through the promotion wizard. |
| 8 | 11 Student | Suspension (dated record, not a status) | **Built 2026-12-26; tests pass on H2, not yet run on MySQL or clicked through** | `school/V52`. `StudentSuspension` with start/end, reason; permission `STUDENT_SUSPEND`. Suspension days pre-fill as excused absence; invoices continue. Student detail → Suspensions. Guardian-portal banner not built. |
| 9 | 11 Student | Academic and marks history on the student record | Not verified | `StudentHistoryPanel` shows enrolment and attendance. |
| 10 | 5 Admission | Per-student subject (elective) mapping | **Dropped by decision 2026-12-26** | Built as `school/V70`, then removed in another session on the user's decision: every student in a class takes every class subject. `school/V84__drop_student_electives.sql` drops the table and `class_subjects.is_mandatory`. |
| 11 | 5 Admission | Whole-record verification step | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | Checklist (name, DOB, guardian name and phone; birth certificate, address proof and photo uploaded and verified; assessment PASS if required). `POST /applicants/{id}/verify` (ADMISSION_VERIFY). Admit needs a verified record. Verify tab in the applicant panel. |
| 12 | 27 Admissions | Enquiry follow-up tracking | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | `applicant_follow_ups` (`school/V92`), follow-ups tab, Follow-ups due tab. The due list shows no channel. |
| 13 | 27 Admissions | Waiting list | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | WAITLISTED stage with a position per class and year, Waitlist tab with Change position. |
| 14 | 27 Admissions | Separate application stage | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | Stages ENQUIRY, APPLICATION, ASSESSMENT, OFFERED, WAITLISTED, CONVERTED, REJECTED, WITHDRAWN (`school/V91`), with allowed moves, stage history and a Move to… menu. |
| 15 | 27 Admissions | Applicant document upload and verification | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | File upload per document type, verify or reject with reason (`school/V94`). Verified files carry over to the student on admit. |
| 16 | 27 Admissions | Entrance assessment workflow | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | Assessment with optional components and a PASS, FAIL or PENDING outcome (`school/V96`). The org setting "assessment required" (off by default) makes an offer need a PASS. |
| 17 | 27 Admissions | Admission fee at the applicant stage | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | For records only (user decision): amount, mode, reference and date on the applicant, shown on the student fee card. It never blocks admission. The fee-clearance override still has no screen. |
| 18 | 6 Fees | Payment cancellation | **Built 2026-12-26; tests pass on H2, not yet run on MySQL or clicked through** | `school/V49`. `POST /fees/payments/{id}/cancel` with reason and approver; any CLEARED payment incl. online. Permission `FEE_PAYMENT_CANCEL` is granted to no role yet (Owner only). Receipt shows CANCELLED. Bounce now limited to CHEQUE/BANK_TRANSFER. |
| 19 | 6 Fees | Online payment link (Razorpay) screen | No screen | `PaymentLinkController` and the webhook exist. |
| 20 | 4 Fees | Class-level bulk fee assignment | Partial | Fees can only be assigned one student at a time. |
| 21 | 4 Fees | Edit or delete fee structures and categories | Missing | Create and list only. |
| 22 | 4 Fees | Concession / discount scheme master | Partial | Discount is set per assignment. `FEE_DISCOUNT_APPROVE` is seeded but not enforced. |
| 23 | 4 Fees | Fee structure import/export screen, and revising a student's fee assignment | No screen | `FeeStructureController` import/export; `StudentFeeAssignmentController` revise. |
| 24 | 7 Attendance | Period-wise attendance | **Built 2026-12-26; tests pass on H2, not yet run on MySQL or clicked through** | `school/V71`. Alongside daily (daily stays authoritative). Global toggle `PERIOD_ATTENDANCE_ENABLED`. `/attendance/period-registers…`, `/my-periods`, `/reports/subject-percentage`. No post-submit correction/unlock flow yet. |
| 25 | 7 Attendance | Attendance rules / sessions config | Partial | Only school timings and the working calendar. |
| 26 | 7 Attendance | Staff attendance correction | Missing | Student corrections exist; staff corrections don't. |
| 27 | 3 Academic | Academic terms | **Built 2026-12-26; tests pass on H2, not yet run on MySQL or clicked through** | `school/V51`. Optional terms per academic year (`/academic-years/{id}/terms`); exams take optional `termId`. |
| 28 | 22 Certificates | Fee payment certificate | **Built 2026-12-26; tests pass on H2, not yet run on MySQL or clicked through** | `school/V50`. Preset with `fee.*` merge fields, academic-year totals from CLEARED payments only. |
| 29 | 22 Certificates | Study certificate preset | **Built 2026-12-26; tests pass on H2, not yet run on MySQL or clicked through** | Seeded in `school/V50`. |
| 30 | 22 Certificates | Generic custom-document builder | Partial | Custom certificate types exist. |
| 31 | 8 Timetable | Standalone overlap / conflict report | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | `GET /timetable/conflicts?academicYearId=` and a Conflicts tab on Academics. Conflicts are reported, not fixed. Part of the clash logic is duplicated between the save check and the report. |
| 32 | 16 Calendar | Holidays respected by attendance and timetable | **Checked 2026-12-26: Partial** | Respected: student daily + period attendance marking, timetable view/substitutions, leave day counting, payroll unpaid days, overdue reminders. NOT respected: staff attendance marking (`AttendanceService.markStaffAttendance`). Attendance % counts marked rows, not working days (a day marked before being declared a holiday still counts). Portal summary and leave accrual not checked. |
| 33 | 26 Year end | Year-level result finalisation | **Built 2026-12-26; backend + unit tests pass, not yet run on MySQL or clicked through** | Year results per section, final outcome and lock (`school/V93`). Marks writes are blocked once locked. Promotion preview uses the finalised outcome. Unfinalise permission is granted to no role (Owner only). |
| 34 | 26 Year end | Previous-year records readable after close | **Checked 2026-12-26: Mostly yes** | `requireOpen` guards writes only; no read path found that throws for a closed year (endpoints not run). The top-bar selector lists closed years, but pages have no read-only mode or 'closed' label - writes just fail with an error. Fee payments/refunds/adjustments and substitutions are allowed on a closed year (no guard). |
| 35 | 12 HR | Leave accrual / carry-forward rules | Not verified | Balances are allocated by hand. |
| 36 | 12 HR | Rename department / designation | Missing | Create and activate/deactivate only. |

Also noticed: `web/src/modules/__pp/ExamDetailPage.tsx` looks like a stray duplicate.
