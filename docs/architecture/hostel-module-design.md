# Hostel module: design

Status: **phase 1 is built (2027-01-02); phases 2 and 3 are not.** Replaces section 9 of `build-plans-2026-10.md` (decision D-HOS1).
The four recommendations in section 9 were approved. Where phase 1 differs from the proposal, section 10 says how.

## 1. Purpose

Residential schools need to know who sleeps in which bed, who is out, and that the hostel fee is charged correctly.

| Who | What they do |
|---|---|
| Platform admin | Switches Hostel on or off for a school |
| School admin | Sets up hostels, rooms, beds, wardens |
| Warden | Allots beds, records out and in, takes roll call, decides leave. Sees only their own hostels |
| Accountant | Collects the hostel fee through the normal Fees screens |
| Guardian | Sees their child's room, asks for leave, is told when the child goes out and returns |

## 2. Switching the module on and off

The platform admin already has a per-school feature switch (organisation page, Features). Hostel joins it as
`AppModule.HOSTEL`; the switch appears there without new screen code, because that page lists every module the backend returns.

- **Off for every school until switched on.** `defaultEnabled()` returns false for any module not in its short "on" list.
- **Needs Students.** Fees is optional: without it, beds can be allotted but no fee is charged.
- **Only the platform admin can switch it on.** It is left out of the onboarding questions, so schools without a hostel never see the word.
- **Switching off deletes nothing.** Switching it on again brings back the same data.
- **The switch is added in the first release that has working screens,** not earlier, so nobody can switch on an empty module.

### What "off" must hide

| Place | How | Work needed |
|---|---|---|
| Menu, home redirect, direct URL | `/hostel` mapped to `HOSTEL` in `web/src/auth/modules.ts` | One line |
| All hostel API calls, even for the Owner | `ModuleAccessInterceptor`, by package `com.operion.hostel` | Package name in the enum |
| Guardian hostel endpoints | They live in the portal package, so each needs `@RequireModule(HOSTEL)` | Yes |
| Guardian home page section | `isModuleEnabled("HOSTEL")` | Yes |
| Hostel permissions in the role editor | `forPermissionGroup("hostel")` | One line |
| Hostel card on the student page | `<ModuleEnabled module="HOSTEL">` | Yes |
| Dashboard tile | `isPathEnabled("/hostel")`; the backend must also skip the numbers | Yes |
| "Hostel fee" choice on a fee category | Hide when off | Yes |
| Leaving-certificate clearance line | Add the line only when Hostel is on | Yes |
| Late-return job and its messages | The interceptor covers web requests only, so the job must check the switch per school | Yes |
| General settings page | It does not filter by module today; fix before adding any hostel setting | Yes, if settings are added |

Fees already invoiced stay visible in Fees when Hostel is off: they are real dues. No further hostel action is possible.

### Existing gap in the switch

`AppModule.requires()` says switching a module on also switches on what it needs, but `ModuleAccessService.setEnabled()` changes
only the one module. A platform admin could turn Hostel on with Students off. Proposed fix, for all modules: switching on also
switches on what is needed; switching off is refused, naming the modules that depend on it.

## 3. Data

New package `com.operion.hostel`. Every table carries `organisation_id` and the usual audit columns.

| Table | Main columns | Rules |
|---|---|---|
| `hostels` | campus, name, `gender_policy` (BOYS, GIRLS, MIXED), status | Name unique per campus |
| `hostel_wardens` | hostel, staff profile, role (WARDEN, ASSISTANT), from, to | History kept |
| `hostel_rooms` | hostel, floor, number, `room_type` (school's own label), status | Number unique per hostel |
| `hostel_beds` | room, label, status (ACTIVE, MAINTENANCE, RETIRED) | Label unique per room. Occupied is worked out, not stored |
| `hostel_stays` | bed, student, enrolment, from, to, status (ACTIVE, ENDED), `active_marker`, end reason, fee assignment | At most one active stay per bed and per student, enforced by unique keys |
| `hostel_leaves` | stay, type (OUTING, HOME), from, expected return, reason, requested by, status, decided by | PENDING, APPROVED, REJECTED, CANCELLED |
| `hostel_movements` | stay, direction (OUT, IN), time, leave, collected by, recorded by, `correction_of` | Insert-only; a mistake is corrected by a new row |
| `hostel_roll_calls`, `hostel_roll_call_entries` | hostel, date, session; student, PRESENT, ON_LEAVE, ABSENT | One roll call per hostel, date and session |

Room capacity is the number of active beds, so the two can never disagree.
A stay belongs to the student's enrolment for the year, as transport does, because fees are per year.

## 4. Rules

**Allotting a bed**
- The student is active, currently enrolled and on the hostel's campus.
- The student's gender fits the hostel. If gender is not recorded, the warden must confirm and the confirmation is audited.
- The bed is active and free. The row is locked, and the unique keys are the backstop.
- Changing bed ends the stay and starts a new one. The same fee carries over and is not charged twice.

**Fees**
- New fee category type `HOSTEL`, next to `TRANSPORT`. Allotment can pick a hostel fee structure and assigns it through `FeeService.assignFee`.
- The places that skip `TRANSPORT` when applying class fees must also skip `HOSTEL`. **Otherwise every student in the class would be charged hostel fees.** Today these are `FeeApplyService`, `FeeChargeService`, `AdmissionFeeService`, `SchoolTemplateService` and the fee dialogs.
- Vacating stops instalments not yet invoiced. Invoices already raised stay; the vacate screen lists them so an accountant can waive or refund in Fees.
- This needs a new ENDED status and an "end assignment" method in Fees. Neither exists: ending a transport assignment today leaves its fee active.

**Leaving school:** recording a student's exit ends the stay on the exit date. The student package exposes a port that Hostel
implements, as Finance does for admissions, so student code does not depend on Hostel. This runs even when Hostel is off, so no bed
stays blocked. The leaving certificate shows a Hostel clearance line.

**New academic year:** stays belong to a year, so a "Renew stays" screen moves selected students to the new year in the same beds,
with the new year's fee. Without it, every bed would have to be allotted again by hand.

**Leave and movement**
- A guardian or warden raises leave; a warden with the approve permission decides. Nobody approves a request they raised themselves.
- Going out needs approved leave, or a recorded reason. The collector is a guardian marked as allowed to pick up, or a named person.
- Guardians who accept messages are told on OUT and IN. A job alerts the wardens when a student is past the expected return.
- Roll call fills in ON_LEAVE for students who are out on approved leave.
- Hostel leave does not change class attendance.

## 5. Access

| Permission | Allows |
|---|---|
| `HOSTEL_VIEW` | See hostels, occupancy and residents |
| `HOSTEL_SETUP` | Manage hostels, rooms, beds and wardens |
| `HOSTEL_ALLOCATE` | Allot, change bed, vacate, renew |
| `HOSTEL_MOVEMENT_RECORD` | Record out and in, take roll call |
| `HOSTEL_LEAVE_APPROVE` | Approve or reject leave |

- Holders of `HOSTEL_SETUP` see every hostel in their allowed campuses. Everyone else sees only hostels where they are a current warden.
- Every list, total, picker and bulk action also follows the campus picked in the top bar.
- Actions a person cannot use are left out, not greyed out.
- Owners have access at once. Other roles get these permissions only when the school grants them.
- Allotment, vacating, leave decisions, overrides and corrections are audited.

## 6. Screens

- **`/hostel`**: Occupancy (hostel, floor, room, beds with free and taken counts), Residents, Leave and movement, Roll call.
- **Hostel setup**: a readable list with a menu and an edit dialog. Adding a room creates its beds in one step.
- **Student page**: a Hostel card with the current bed, past stays and a link to allot or vacate.
- **Guardian portal**: room, warden contact, leave requests and movement history for their own child only.
- **Platform admin**: the existing Features switch.

API paths: `/api/v1/hostels`, `/hostel-rooms`, `/hostel-beds`, `/hostel-stays` (with `/change-bed`, `/vacate`, `/renew`),
`/hostel-leaves`, `/hostel-movements`, `/hostel-roll-calls`, and `/api/v1/me/children/{studentId}/hostel` for guardians.

## 7. Build order

| Phase | Contents | Usable result |
|---|---|---|
| 1 | Module switch and hiding, setup, wardens, allot, change bed, vacate, fee link, exit handling, clearance line, student card | A school can run rooms and hostel fees |
| 2 | Leave, movement, roll call, messages, late-return job, guardian portal | Wardens stop using the paper register |
| 3 | Renew stays, CSV import of rooms and stays, occupancy report, dashboard tile | Year-end and larger schools |

Renew stays must ship before the first year-end of any school using the module, even if the rest of phase 3 waits.

**Left out:** mess menus, meal attendance and rebates; visitor log; room inventory; staff residents; biometric or gate devices.
Until mess exists, its charge can be a separate fee.

**Migrations:** new files only, at the next free number. That is V113 today, because V107 to V111 are uncommitted in this worktree.

## 8. Tests that must pass

- Hostel is off by default. When off, every hostel endpoint returns 403 even for an Owner, and the menu, student card, portal section, role permissions, dashboard tile, fee choice and clearance line are all absent. Data is unchanged after off and on.
- The late-return job sends nothing for a school with Hostel off.
- One school can never read another's hostels; a warden cannot read another warden's hostel; campus limits hold.
- Two people allotting the same bed at once: one succeeds. Run on MySQL as well as H2.
- Applying class fees never adds the hostel fee. Changing bed does not charge twice. Vacating stops later instalments.
- Recording an exit frees the bed, with Hostel on and off.
- Browser check: the platform admin switches Hostel on, the menu appears after a reload, then off, and it disappears.

## 9. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| 1 | Is mess management needed in the first version? | No. Charge it as a fee for now |
| 2 | Can one hostel house students from several campuses? | No. One campus per hostel, as with transport routes |
| 3 | When a student vacates mid-year, what happens to fees? | Stop future instalments; an accountant handles invoices already raised |
| 4 | Should the switch also turn on needed modules and refuse unsafe switch-offs, for all modules? | Yes |

## 10. Phase 1 as built

- **Endpoints** are all under `/api/v1/hostels`. Allotting is `POST /{id}/stays` with a list of students, for the whole hostel, one room or
  one bed. It is all or nothing. `GET /{id}/fees` lists the hostel fees with the amount set for each class.
- **The fee is invoiced when the bed is allotted:** every instalment already due, plus the next one. Later instalments are left for
  "Generate due invoices" in Fees, so vacating stops them. Invoices already raised stay due.
  Amounts are not reduced for a student who joins part-way through the year. Allotting needs only the Allocate permission, so a
  warden raises these invoices without a Fees permission; the amounts always come from Fees.
- **A student who returns in the same year** carries on with the hostel fee that ended, so nothing already invoiced is charged again.
  An instalment that fell due while they were away is invoiced when they come back.
- **Applying a hostel fee to a class in Fees only sets its amount.** Nobody is charged until they get a bed.
- **Screens:** `/hostel/{id}/allot` allots students and `/hostel/{id}/rooms` edits one room at a time. The student page shows the bed and
  this year's hostel invoices.
- **Migration** is V113.
