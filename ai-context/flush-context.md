# Flush Context — School ERP Platform (Operion)

> Fill this in at the end of a work session and save it. It's the diff between "what project-state.md says the project is" and "what actually happened this session." Next session: read this alongside project-state.md, then fold anything durable back into project-state.md and clear this file for the next round.

## Session date

2026-12-24 (branch `feature/two-database-split`, nothing committed)

## Module / milestone worked on

Academics frontend restructure — stabilisation item SCH-3 (`docs/stabilisation/CONFUSION_LIST.md`), plus making the top-bar academic-year picker actually filter. Frontend only: no backend, API or DB changes.

## Decisions made

- `/academics` goes from 10 tabs to 3: **Classes** (default) / **Timetable** (a Timetable | Cover switch, Cover = "Needs cover (n)" + "Substitutions" inner tabs) / **More** (Grade levels, Subject catalogue, School day & periods, Rooms).
- **Deviation from the SCH-3 note**: teacher coverage sits under Timetable → Cover, not under More (daily work next to the timetable, not with setup screens). Owner not yet asked to confirm.
- Keep a single `?tab=` param. Legacy values redirect with `replace` in `academicsTabs.ts` `resolveTab`: `sections`/`classOfferings`/`teacherAssignments` → `classes`; `substitutions` → `cover&cover=substitutions` (keeps `teacher`/`from`/`to`); `uncovered` → `cover&cover=uncovered` (substitutions without TIMETABLE_VIEW). Bare `/academics` is never rewritten (e2e `institution-owner-flow.spec.ts` expects it).
- "Class teacher" belongs to a section (HOMEROOM), not a class, so the Classes table shows it per section ("A: Asha, B: Ravi").
- The "Needs cover" badge counts today + tomorrow only.
- The top-bar academic-year picker became a shared store (`web/src/layout/selectedAcademicYear.ts`), the same `useSyncExternalStore` pattern as `selectedCampus.ts`, keeping the existing `operion.selectedAcademicYearId` localStorage key. Only Academics consumes it so far; other modules still ignore the year picker.

## What was actually built

- New: `academicsTabs.ts`, `SectionScopedPicker.tsx` (class/section picker split out of AcademicsPage, optional `classId` prop, stale-response guard), `useClassSummaries.ts` (sections/students/class teachers per class), `NewGradeLevelField.tsx` (inline "+ New grade level" in Add-class, gated `GRADE_LEVEL_MANAGE`), `layout/selectedAcademicYear.ts` + test, `SectionsPanel.test.tsx`.
- `AcademicsPage.tsx` rewritten (267 → ~131 lines). `SchoolClassesPanel.tsx`: table Class · Campus · (Academic year only if mixed) · Sections · Students · Class teacher · Status; filtered by campus AND year; Add-class defaults to the picked year; error banner clears on a successful reload. `SchoolClassSectionsPage.tsx`: sub-tabs `?tab=overview|sections|subjects`. `classLabel.ts`: returns "" while loading instead of flashing `Class #N`; exports `baseClassName`.
- Tables hide on load failure (Grade levels, Subjects, Sections, Classes); SectionsPanel drops all-empty Room/Capacity columns.
- `ReviewSchoolSetupPage.tsx` links now point at `?tab=gradeLevels` / `?tab=subjects`.
- e2e page objects/specs updated (`e2e/pages/academics/AcademicsPage.ts`, `SchoolClassSectionsPage.ts`, `e2e/tests/flows/leave-cover.spec.ts`) — not run.
- SCH-3 marked fixed / awaiting validation in `CONFUSION_LIST.md`.
- Verified: `tsc -b` clean, lint 0 errors, scoped vitest (layout, academics, onboarding, hr) 11 files / 77 tests pass. A code review was run; its 3 real findings (e2e locator keyed on a conditional header, section-picker race, sticky error banner) were fixed.

## Open questions (unresolved, carry to next session)

- Owner validation in the browser — not done. The owner saw the new Classes table on screen, then asked for the year filter. The year filter itself has not been looked at in a browser.
- **"Class #14" naming root cause** — not checked at runtime. `SchoolClassResponse` has no grade-level name; the frontend looks it up via `/api/v1/grade-levels` (needs GRADE_LEVEL_VIEW, failure silently swallowed in `classLabel.ts`). Either a 403, or a class whose `gradeLevelId` isn't in the tenant's list (possible on the two-database branch). The proper fix is adding `gradeLevelName` to `SchoolClassResponse` (backend).
- Which other screens (Students, Attendance, Fees, ...) should follow the year picker.
- Whether the year picker needs an "All years" option.
- Cover under Timetable vs. under More — confirm with the owner.

## Explicitly deferred / rejected

- Backend class-summary endpoint: the Classes tab costs ~2 requests per section (~240 for a large school), same as the old Sections tab. Deferred until it's actually slow.
- `DashboardWidgets.tsx:92` "Upcoming events" → `/academics` link was already wrong before this work; left as is.

## Next step

1. Owner checks `/academics` in the browser (tabs, class page sub-tabs, Add class with a new grade level, the year filter, an old `?tab=sections` link).
2. Run `cd e2e && npm test` (backend on :8080) and a full `cd web && npm test` when no other session is running vitest.
3. Commit only this work's files (the tree holds other sessions' uncommitted billing/support/platform changes).
4. Investigate "Class #14" via the network tab; add `gradeLevelName` to the class response if it's a real gap.

---

## Second session, same day: Support tickets (institution → platform) + platform page headers

2026-12-24, branch `feature/two-database-split`, nothing committed. Ran alongside the Academics session above and a GST-billing session in the same working tree.

### Decisions made

- **The platform half already existed** (`com.operion.support`, `support_tickets` in the platform DB, platform list/detail pages from #277). This session added the institution half on top. It did not build a second ticket store.
- **Who can raise tickets:** institution users need `ORGANISATION_MANAGE`. No new permission. Organisation comes from `TenantContext` and requester email from the acting user, never from the request body.
- **Module per ticket:** `GENERAL` ("General / other"), `SETTINGS` ("Settings"), or an `AppModule` name. Validated in `SupportTicketModule`. GENERAL and SETTINGS are always offered. On the school side the dropdown and filter show only modules enabled for the org. On the platform list, the module filter narrows to the selected school's enabled modules once an Organisation filter is set.
- **Raising and editing are full pages, not dialogs** (user asked explicitly): `/settings/support/new`, `/settings/support/:id/edit`, `/platform/support/:id/edit`. The platform's own "New ticket" stays a dialog.
- **School edit rule:** a school may edit while OPEN or IN_PROGRESS and is blocked once RESOLVED/CLOSED. The first version allowed OPEN only. The user couldn't find Edit on an IN_PROGRESS ticket, so it was relaxed. Platform admins can edit at any status.
- **Comments:** one shared thread per ticket, insert-only, max 5000 chars, no posting on CLOSED tickets. On the org side, PLATFORM comments come back with `authorEmail: null` and show as "Operion support". The platform admin's email comes from `TenantContext.getActorId()` + `PlatformAdminRepository`, never the body.
- **Filters are client-side** (search, status, module, plus organisation on the platform side). Fine at current ticket volume. Move server-side only if it gets slow.
- **Platform page headers:** every platform page except the dashboard uses the new `web/src/platform/layout/PlatformPageTitle.tsx`: back arrow inline left of an h6 title (same look as Settings `PanelTitle`), `actions` right-aligned, plus `adornment` and `subtitle`. List pages go back to the dashboard and detail pages to their list. The big name banner on Organisation detail moved into this header.
- Settings tiles can be permission-gated through a new `requiredPermissions` field in `settingsSections.tsx`. The Support tile uses it.

### What was built

- **Backend** (`com.operion.support`): `OrganisationSupportTicketController` (`/api/v1/support-tickets`: list, get, create, PATCH, `/modules`, `/{id}/comments`), plus PATCH, `/modules` and comments on the platform `SupportTicketController`. `SupportTicketModule`, `SupportTicketComment(+Author, Repository)`, `SupportTicketPriorityParser` (an unknown priority now returns 400 on both create paths). Platform migrations `V5__support_ticket_module.sql` and `V6__support_ticket_comments.sql`, both applied to the local `operion_platform`.
- **Frontend:**
  - Org: `SupportTicketsPanel` (list, filters, clickable rows), `RaiseSupportTicketPage` (create + edit mode), `SupportTicketDetailPage`, client `web/src/api/supportTickets.ts`.
  - Platform: filters and Module column on `SupportTicketsPage`, Edit + comments on `SupportTicketDetailPage`, new `EditSupportTicketPage`.
  - Shared: `web/src/components/SupportTicketComments.tsx`.
  - `PlatformPageTitle` rolled out to 15 platform pages.
- **Verified:**
  - `OrganisationSupportTicketServiceTest`: 14/14. `PlatformCrmServicesTest`: 13/13.
  - Every endpoint checked by hand with curl against a live backend: cross-org 404, masked platform email, 400s, edit-rule boundaries, closed-ticket comment block.
  - tsc clean, lint exit 0, `npm run build` passes (once the billing session fixed its own TS errors). Settings/platform/auth vitest suites pass.

### Open questions / not done

- **No browser check at all.** The user asked not to use Playwright, so everything UI-side has only been typechecked. The user is clicking through themselves. The first report back was the missing Edit button, now fixed.
- No vitest tests for the new pages or the comment thread, and no controller/MockMvc tests for the support endpoints.
- The platform "New ticket" dialog still lists every module, not the chosen school's.
- **Pre-existing bug found:** `POST /api/v1/platform/organisations` without `adminFirstName` returns a misleading 409 "conflicts with an existing one". The request record allows null, but `persons.first_name` is NOT NULL. Not yet logged in `docs/stabilisation/`.
- Test data left in the dev DB: orgs `verify-support-1798092186` (id 10) and `verifysupb…`, tickets #1 and #3–#6 with comments.

### Gotchas worth keeping

- Another session running `gradle --stop` kills any `./gradlew bootRun` on the machine ("Gradle build daemon has been stopped: stop command received"). If the backend dies mid-session with that message, it wasn't a crash. Just restart.
- The first `bootRun` of this session applied the billing session's in-progress platform migrations (V3/V4 GST). Booting a shared working tree applies everyone's unfinished migrations to the local DB.
- Platform login returns `{token, expiresAt, platformAdminId}`, not `accessToken`.

### Next step

1. The user finishes the browser click-through: raise → detail → edit → comment on the school side, then filters → reply → close on the platform side.
2. Commit only the support and platform-header files (see the file lists above). Leave the billing and academics work alone.
3. Add the missing vitest + controller tests. Log the `adminFirstName` 409 in `docs/stabilisation/`.

---

## Third session, 2026-12-26: Dedicated vs shared database per school (hybrid routing)

Branch `feature/two-database-split`. Not committed or pushed yet: the user asked to commit and push, then asked for a security and code review first.

### Decisions made

- **Hybrid model:** each school is SHARED (one shared school DB, rows filtered by `@TenantId`) or DEDICATED (its own MySQL DB). Only the platform decides, through the `organisation_database` row (platform V10) and module-grouped `platform_configurations` (platform V9, `tenancy.*` keys, shaped like the user's `c_configuration` DDL plus a `module` column).
- One routing point: a Hibernate `MultiTenantConnectionProvider` on the school persistence unit (`OrganisationConnectionProvider` + `TenantDataSourceRegistry`). The same tenant id picks the database and filters rows.
- **Never fall back to shared:** a DEDICATED school with the master switch off, or with a status other than ACTIVE, gets 503. A tenant of -1/null goes to shared.
- Existing schools move with **adopt** (copy rows by hand per the runbook, then the server migrates and verifies). **Register** only accepts schools with no data.
- Settings pages are a read-only list plus a ⋮/Edit dialog (user feedback; saved to memory).

### What was built

Backend: V9/V10, `platform/settings/*`, `PlatformConfigurationController`, `DedicatedDatabaseService` + controller, registry/provider/`CrossDatabaseLookup`/migrator/startup migration, `ReportingDataSourceRouter`, backup dedicated targets, 503 mapping. Frontend: `PlatformConfigurationsPage`, `OrganisationDatabaseSection`. Runbook: `docs/runbooks/dedicated-database-upgrade.md`.

### Verified

- Live E2E on MySQL, on a separate backend on :8097 with scratch DBs, all cleaned up afterwards. Passed:
  - switch off refuses; register refuses a school with data; adopt of an empty DB refuses and leaves it UNAVAILABLE (503 on login); adopt after the copy → ACTIVE
  - writes and reads land in the right DB
  - reports go through `reporting_ro` on the dedicated DB
  - backup includes `school-org-<id>`
  - kill switch is instant (503 for the dedicated school, the shared school unaffected); stale config version → 409; switch-back refused while ACTIVE
  - restart auto-migrated the dedicated DB (V96 from another session)
  - Brevo webhook found the row in the right DB
- Isolated snapshot of exactly the files to commit: compiles; 13 classes / 93 tests pass; tsc clean; vitest 11/11.

### Review findings (not fixed yet)

- **Security High:** a newline in the dedicated DB password injects options into the mysqldump option file (`BackupService.escapeOption`). **Medium:** a database name starting with `-` becomes a mysqldump option (`validateJdbcUrl`); app reporting credentials are sent to an admin-chosen host; the pool cap fills permanently (no idle close); stale routes when several app instances run.
- **Code:**
  - scheduler loops have no catch, so one unavailable dedicated school stops that job for every school after it
  - the config event fires before commit, so the route cache can go stale for up to the TTL
  - the resolve/put vs evict race
  - pool creation (5 s connect) runs under a global lock
  - `requireNoSchoolData` fails under default_mode=DEDICATED
  - startup migration marks a school UNAVAILABLE on a transient blip
  - one decrypt failure aborts the whole backup
  - webhook lookup fans out to every dedicated DB

### Runbook / E2E findings

- The copy step needs explicit column lists (generated column `periods.template_key`) and must copy `role_permissions` through `roles`.
- Dropping a DB leaves `reporting_ro` grants behind.
- Row ids overlap across databases.

### Gotchas

- `DedicatedDatabaseRoutingIntegrationTest` originally used another session's uncommitted `com.operion.configuration.GlobalConfiguration`. Switched to `FeeCategory`.
- The index already held other sessions' staged changes (load-context rename, two deletions). Commit through a temporary index (`GIT_INDEX_FILE`), not `git commit -a`.
- App.tsx, PlatformLayout.tsx and OrganisationDetailPage.tsx hold other sessions' hunks; only this work's lines were staged.
- Port 8090 is taken by another local Java process.

### Open decisions (user)

- `is_trap_door` meaning
- reject unknown org ids?
- backup unhealthy on a partial failure?
- same or a separate MySQL server
- privileges for the migrating user
- per-org reporting credentials
- several app instances in production?

### Next step

1. Fix the security High + Mediums and the important code findings (scheduler catch, after-commit event, register check, backup decrypt), then rerun the snapshot tests.
2. Commit only this work's 54 files through the temporary index and push `feature/two-database-split`.
3. Fix the runbook (column lists, role_permissions, revoking grants).

---

## Fourth session, 2026-12-25/26: Workflow gaps (access, admissions, timetable, year end) + settings tidy-up

Branch `feature/two-database-split`, nothing committed. Payroll is owned by another session. Gap list: `docs/stabilisation/WORKFLOW_GAPS.md`.

### Decisions made

- Login history: only the user's own history, under Profile → Security. The org-wide Settings → Login history page was removed (backend `/login-history` is unused).
- Business settings merged into Settings → Organisation profile (`/settings/business` redirects). The logo lives only in the organisation profile. A settings save no longer wipes the logo (`logoUrl` set only when present).
- Setup wizard steps (org details, business settings) show a read-only view once saved, with Edit.
- Admin password reset: the global config `ADMIN_PASSWORD_RESET_VIA_EMAIL` (default true) chooses between an emailed link and a one-time temporary password (force change, sessions revoked).
- Admissions: full pipeline ENQUIRY → APPLICATION → ASSESSMENT → OFFERED / WAITLISTED → CONVERTED (+ REJECTED, WITHDRAWN). The admission fee at applicant stage is informational and never blocks. Convert needs OFFERED + verified. "Assessment required" is an org setting, off by default.
- Year end: final result + lock per section. Unfinalise permission is granted to no role (Owner only).
- Electives were removed by another session on the user's decision (`school/V84` drops them). Don't reintroduce them.
- Admissions page: no tabs; a filter icon beside the search (status + "Follow-up due"), combined with the search text.

### What was built

- Migrations (school): V49–V52 (payment cancel, certificates, terms, suspension), V71 (period attendance), V90 (password reset config), V91 (pipeline v2 + stage history + ADMISSION_VERIFY), V92 (follow-ups), V93 (year results + locks), V94 (applicant document uploads), V96 (assessment + verification notes + assessment_required). **V95 is reserved** for deleting the 12 unneeded seeded config rows (awaiting user yes).
- Backend: AdminPasswordResetService + `POST /users/{id}/reset-password`. student: ApplicantStageHistory, ApplicantFollowUpService, ApplicantWaitlistService, ApplicantDocumentService, ApplicantAssessmentService, ApplicantVerificationService, ApplicantPipelineController, StudentAdmissionFeeRecordController. examination: YearResultService, ResultLockGuard, YearResultController. timetable: TimetableConflictService/Controller.
- Frontend: ApplicantDetailDrawer + tabs, stage-aware AdmissionsPage with a filter, YearResultsPage, ConflictsPanel, ResetPasswordButton, LogoPreview. AdmissionFeeSettingsPanel gets the assessment switch; AdmissionFeeCard gets the applicant-stage fee line.
- e2e: playbook 01 rewritten for the pipeline (`readyToConvert()` helper, `uploadAsset` in pb-helpers).

### Verified

- Backend: compile clean. 449 tests pass across student, finance, examination, identity, configuration and timetable (private build dir).
- Frontend: `npm run build` OK, lint 0 errors, `npm test` 144 files / 710 tests pass. Admissions page after the filter change: 26/26.
- e2e playbook 01: 10/19 against a **stale** backend started by another session (new endpoints 404). Not yet run against this branch.
- V91–V96 **not applied to MySQL**. Nothing clicked through in a browser.

### Open questions (user)

- Restart the backend on :8080 (started by another session) so V91–V96 apply.
- V95 cleanup of the seeded config rows: yes/no.
- Required documents (birth certificate, address proof, photo). Backfill verification for already-OFFERED applicants?
- Roles for YEAR_RESULT_UNFINALISE and FEE_PAYMENT_CANCEL.
- Audit gaps (#4) priority. Holidays in staff attendance, attendance % vs working days, closed-year read-only UI and writes (#32, #34).
- Security + code review of this session's work done 2026-12-26 (3 reviewers, read-only). **No fixes applied yet.** Must-fix list:
  - Admin password reset: any MEMBERSHIP_MANAGE holder can reset a higher-privileged user. The Owner check is tenant-scoped, so a cross-org Owner or member passes. The temp-password branch doesn't consume old reset links. No Cache-Control: no-store on the response.
  - `ApplicantService.reject/startReview` self-call `transition()` with no @Transactional, so the pessimistic lock runs outside a transaction (likely 500).
  - `convert` doesn't lock or re-read the applicant (double-admit race).
  - The assessment gate blocks WAITLISTED → OFFERED, but an assessment can't be recorded at WAITLISTED (dead end).
  - `AdmissionSettings.DEFAULT_FEE_CLEARANCE_MODE` changed OFF → TRACK (uncommitted; who changed it is unknown). Confirm with the user.
  - `YearResultService.finalise` doesn't re-check current enrolments. A concurrent finalise gives a duplicate-key 500.
  - `ApplicantDocumentService.verify` has no lock and no OPEN check.
  - The conflict report misses the weekly-off rule.
  - Web: admissions search asks for 200 rows but the backend clamps to 100. No stale-response guards (AdmissionsPage, YearResultsPage). The drawer shows stale data after verify. The assessment tab swallows 403/500 and can overwrite with blanks. The marks banner is matched on message text.
  - Flaky `ApplicantAdmissionsPipelineTest` counts shared audit rows.
  - Lows: user-exists message enables enumeration, follow-up owner not validated, DTO @Size, raw fee mode enum on AdmissionFeeCard, UTC `today()` in the drawer, dialogs closing on error, clipboard failure silent, e2e near the public-form rate limit (10/hour).

### Gotchas

- Other sessions run Gradle and stop/start the backend in the same tree. Use private build dirs (`-I scratchpad/init-*.gradle`) and don't kill a backend you didn't start.
- `pt_slabs.month_override` needed `@JdbcTypeCode(SqlTypes.TINYINT)` for MySQL schema validation (payroll's file, edited once to unblock startup).
- `global_configurations` is per organisation (unique org+key), so one seeded key shows one row per org.

### Next step

1. Restart the backend (after the user says yes), check the Flyway log, rerun e2e playbook 01.
2. Fix the review findings, then browser click-through.
3. Commit only this session's files through a temporary index.

---

## Fifth session, 2026-12-26: Students toolbar, attendance panel, global search, full-name search fix

Branch `feature/two-database-split`, nothing committed. Other sessions were active in the same tree.

**Correction to the sections above:** at the start of this session the work of the four earlier sessions was already committed (HEAD `555fd58`), so their "nothing committed" lines are out of date. Some fourth-session review findings are also fixed (`reject`/`startReview` transaction, backup decrypt failure); the rest were not re-checked.

### Decisions made

- Students page: search, filter and a ⋮ menu sit on the Students | Admissions tabs row, right side. The student count is gone. Both tabs work the same way.
- One date control: the student Attendance panel follows the top-bar date, with no Month/Year filters of its own, and opens on the graph. Keep separate dates only where they mean something else (report or fee due ranges).
- Global search, first set: students, guardians, staff, classes/sections, settings pages, quick actions. It covers every campus the caller may see, whatever campus is picked in the top bar.
- Never in global search: salaries/payslips/bank/tax, medical notes, suspensions, marks, messages, support tickets, leave reasons, audit logs, login history, keys. Later: applicants, receipts/invoices, then exams, books, transport, inventory, announcements.
- Recommended against a stored full-name column (user asked; no reply yet). If search gets slow, use a generated column on `persons` plus a full-text index.

### What was built

- **Student search bug:** "Kiara " and "Kiara Sharma" found nothing because the text was matched against first name, last name and admission number separately. `StudentRepository.MATCHES_SEARCH` now matches the whole name in either order; new `common/LikePattern` splits the words and escapes wildcards; `StudentController` uses it.
- **Backend search:** new `com.operion.search` package, `GET /api/v1/search?q=&academicYearId=`. The endpoint itself is ungated; each kind of result is checked for permission and module. Max 5 per kind. Guardian phone shows the last 4 digits and the row opens the child. Added to `CORE_PACKAGES` in `ModuleCoverageTest`. No migration.
- **Frontend:** `api/globalSearch.ts`, `AppLayout.tsx` (quick actions, settings, record lookup), `TopbarParts.tsx` (groups, unique keys, Enter never opens a stale result), `StudentAttendanceSummaryPanel.tsx`, `StudentListPage.tsx`, `AdmissionsPage.tsx`.
- **Tests:** new `GlobalSearchServiceTest`, `GlobalSearch.test.tsx`, `AppLayout.search.test.tsx`, `StudentAttendanceSummaryPanel.test.tsx`, `StudentListPage.menu.test.tsx`; updated `StudentSearchTest`, the Admissions filter/rbac tests and the e2e `StudentListPage.ts` helper.

### Verified

- Backend: 43 tests pass (search, student search, campus scope, architecture, module coverage), on H2.
- Frontend: `tsc -b` clean, lint exit 0, layout 39 tests, students + platform 167 tests, admissions + CompactFilterBar 46 tests.
- The name-matching rule was compared with read-only SQL on local MySQL `operion_school`: "Kiara Sharma" 0 before, 7 now.

### Not done

- The other session restarted :8080 at 23:54 with its own build (`operion-leave-2.jar`). Checked inside the jar: it has the student list fix and the first version of global search, but not the later global search change (names typed surname first, or partial words like "kia sha"). Not tried with a signed-in user. V98-V100 are already applied to `operion_school`.
- The global search queries have not run on MySQL. No browser check, no e2e run, no full backend or frontend suite, no commit.
- Search text (including phone numbers) is in the URL, so it can reach server logs. Not addressed.
- The aidlc-security skill's `references/` files are missing on this machine; only its summary page was followed.

### Gotchas

- `StudentRepository`, `StudentController`, `AdmissionsPage.tsx` and `TopbarParts.tsx` also hold other sessions' uncommitted edits: stage only this work's lines. This work also depends on uncommitted files from others: `CampusScope`/`CampusGrant` and the `iconOnly` mode of `CompactFilterBar`.
- A private Gradle build directory must be named `build`. Under any other name `ArchitectureBoundaryTest` counts test classes and reports hundreds of false violations.
- `@testing-library/user-event` is not installed; use `fireEvent`.

### Next step

1. Rebuild and restart :8080 for the last global search change, once the user agrees (another session owns that process).
2. Try "Kiara Sharma" in the student list and the top bar, then one search of each kind on MySQL.
3. Run the e2e specs that use the Students page.
4. Commit only this session's lines through a temporary index, when the user asks.

---

## Sixth session, 2026-12-26/27: Merge readiness for `main` + four product bug fixes

Branch `feature/two-database-split`. `origin/main` has nothing this branch lacks (0 commits behind, 36 ahead at `555fd58`), so the merge has no conflicts.

### Decisions made (user)

- Failing e2e tests are updated to the latest features, not the other way round.
- Teachers may open and list students they don't teach. Accepted behaviour, not a bug; two playbook tests now assert it.
- Fix the other four product bugs, then commit and push once all tests pass.

### What was built

- **Walk-in applicants:** staff can enter a guardian when adding an applicant, or later through `PUT /api/v1/applicants/{id}/guardian-contact` (open applications only; clears verification).
- **Cover lists:** `UncoveredPeriodsPanel` and `SubstitutionsPanel` ignore answers that arrive late for an older filter.
- **Uploads (SEC-M5):** `/uploads/**` needs a login and serves a file only to the organisation that owns it (`TenantAssetStorageService`, `AssetDownloadController`, `V99__asset_objects.sql` with backfill). The web app loads files through `useAssetUrl`, `AssetImage`, `AssetLink`. Report card logo, stamp and signature now display; before, their references were never turned into links.
- **Campus limits:** `CampusScope`, `StudentCampusAccess`, `CampusScopeInterceptor`. Staff whose memberships are all tied to campuses see only those campuses' students, classes and sections, in single reads, lists, exports, enrolment, promotion and transfer requests. A hidden record gives the same 404 as a missing one. The class/section and enrolment imports are refused (403) for them.
- **e2e:** suites updated to the current screens.

### Verified

- Full working tree, copied at 23:26 on 2026-12-26: backend 1,918 tests, 1,917 passed; the last one needed a web file missing from the copy and passed when rerun. API playbook 209/209.
- V98 and V99 on MySQL over a V97 database: all 21 uploaded files got the right owner; a file used by two schools got none; no login gives 401.
- Clean clone holding only this session's changes: compiles, installs on empty databases, API playbook 209/209.
- One independent code review. Its High finding (`/students/0x10` got past the campus check) is fixed and tested.

### Not done / still running when this was written

- **Not committed or pushed.** Waiting on the clean clone's backend, web, browser and security (`blk`) suites.
- Browser suite on the full tree: 144 passed, 5 failed, 6 did not run. All 5 failures were "Tearing down context exceeded the test timeout" at a machine load of 99. Cause not confirmed; needs a rerun.
- Campus limits do not cover lists and query-parameter endpoints in attendance, fees, exams, transport, library, inventory, HR, payroll, reports, dashboard, applicants and messaging.
- Inside one organisation, any signed-in user who has a file's link can open it.
- No human security review yet. The aidlc-security `references/` files are missing on this machine.

### Gotchas

- **Migration order:** V99 (this work) sits between V98 and V100 (other sessions, uncommitted). Flyway runs with `outOfOrder=false`, so a database that gets V99 without V98 will refuse V98 later. Commit V98 before deploying this anywhere.
- After V99, a file that no record refers to, or that two schools share, is no longer served.
- Staff with a campus on their membership may lose sight of other campuses. Fix: make that membership organisation-wide.
- `build/` is shared: another session's build breaks a running test suite with `NoClassDefFoundError`. Test from a clone.
- Shared files with other sessions' lines: `StudentRepository`, `StudentController`, `AdmissionsPage.tsx`, `StudentDetailPage.tsx`, and e2e `FeesPage.ts`, `ExaminationsPage.ts`, `fee-setup.spec.ts`, `institution-owner-flow.spec.ts`. The live e2e versions match uncommitted screens; the commit needs versions that match the committed screens.

### Next step

1. Finish the four suites on the clean clone, then commit only this session's changes and push.
2. Commit V98 (fees session) before any deployment.
3. User decides whether to extend campus limits to the remaining areas.

---

## Seventh session, 2026-12-26/27: Fees module simplified

Branch `feature/two-database-split`. Code is in the fees commit (V98 included).

### Decisions made (user)

- A fee is applied in one of three ways: everyone, a class, or chosen students.
- Collecting and recording a payment open as pages, not popups. After recording, a success stamp shows and the page returns to the student's fees.
- Less-used actions sit behind a ⋮ menu. Lists open by clicking the row.
- Every list, picker and total follows the campus chosen in the top bar.
- Filters are applied silently: no "Status: ..." tags on any page.
- The fee ledger shows unpaid students by default. "With dues" was merged into "Unpaid", which means anything still owed, including part-paid and overdue.

### What was built

- **Applying fees:** `FeeApplyService`, `FeeApplyClassWorker`, `V98__fee_structure_applies_to.sql`, `AddFeeDialog` (preview, then apply exactly what was previewed). Limits: 24 instalments, 500 chosen students.
- **Pages:** fee collection, record payment, bulk collection, bulk refund and bulk cancellation (`BulkReversePage`), fees setup.
- **Fee categories:** edit, and delete while no class uses the category.
- **Review fixes:** refund, cancel and bounce lock the payment, then its invoices (`FeeService.lockPaymentAndInvoices`). Reducing an invoice through a refund also needs `FEE_ADJUSTMENT_MANAGE`. Category edits reload the row under a lock.

### Verified

- Finance backend tests pass, including three overlap tests that confirm the second change waits on the lock (H2).
- Fees on top of `550f6e3`: 804 web tests passed; two test files could not load because `web/src/utils/studentSearch.ts` was not in that commit. It must be committed with or before the fees code.
- Two rounds of independent code and security review. The second round found the locking and permission fixes clean.

### Not done / known gaps

- Browser (Playwright) tests were not run on the fees screens, and the locking was not tested on MySQL.
- No human security review. The aidlc-security `references/` files are missing, so there is no risk report.
- The person requesting a refund can name themselves as approver.
- Re-applying a fee charges a student again if their earlier assignment was deliberately cancelled.
- A student who enrols at the moment a fee is applied can be missed; applying again picks them up.
- Staff with `FEE_VIEW` can see every campus's fees: the campus is a filter, not an access limit.
- The audit entry for applying a fee records counts, not student ids.

### Gotchas

- Flyway runs with `outOfOrder=false`: V98 must reach a database before V99.
- In `lockPaymentAndInvoices`, the locks must stay the first reads in the transaction, or MySQL can use stale refund totals.
- The full backend suite runs out of memory with two test processes at 2 GB unless they restart regularly (`forkEvery = 30`).

### Next step

1. User decides: self-approval of refunds, re-charging cancelled assignments, and a default amount on fee categories.
2. Run the browser suite on the fees screens.
3. Check campus filtering on exam details, year results, transport, class sections and student search.

---

### Fold-back checklist (before clearing this file)

- [ ] Any new standing principle or correction → fold into `project-state.md`'s relevant section, or into this repo's CLAUDE.md if it's a durable workflow rule.
- [ ] Milestone order still correct?
- [ ] "Current status" / React admin portal section in `project-state.md` updated to match where things actually stand?
