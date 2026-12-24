# Flush Context — School ERP Platform (Operion)

> Fill this in at the end of a work session and save it. It's the diff between "what load-context.md says the project is" and "what actually happened this session." Next session: read this alongside load-context.md, then fold anything durable back into load-context.md and clear this file for the next round.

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

### Fold-back checklist (before clearing this file)

- [ ] Any new standing principle or correction → fold into `load-context.md`'s relevant section, or into this repo's CLAUDE.md if it's a durable workflow rule.
- [ ] Milestone order still correct?
- [ ] "Current status" / React admin portal section in `load-context.md` updated to match where things actually stand?
