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

### Fold-back checklist (before clearing this file)

- [ ] Any new standing principle or correction → fold into `project-state.md`'s relevant section, or into this repo's CLAUDE.md if it's a durable workflow rule.
- [ ] Milestone order still correct?
- [ ] "Current status" / React admin portal section in `project-state.md` updated to match where things actually stand?
