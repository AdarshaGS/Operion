# Platform billing and finance: Pricing, Schools' billing, Quotations, Payments, Menu

Status: implementation spec (no code written). Date: 2026-12-24. Branch: `feature/two-database-split`.
Scope: platform-admin plane only, web only, PDFs are download-only, and nothing runs on a schedule (renewal-due, expiry and overdue are all worked out when the data is read).

Build five steps in order: A Pricing, B Schools' billing, C Quotations, D Payments, E Menu and cleanup. Each step ships on its own. Each one is tested and shown to the user before the next step starts.
Every step is split into implementer parts with no more than 10 production files each (a migration counts as one file; e2e and test files are not counted).

---

## 0. What exists today (read before building)

| Area | Fact that shapes the design | Where |
|---|---|---|
| Subscriptions | Insert-only history; `plan_id NOT NULL`; `price_per_student_per_year` is copied in when the row is created; only ACTIVE and CANCELLED exist; no `@Version` | `billing/Subscription.java`, V1 `subscriptions` |
| Plans | Global catalogue; `GET /api/v1/platform/plans` returns ACTIVE plans only; used by provisioning (`PlanSelection`) and by `e2e/tests/api/blockers/open-security.spec.ts` | `billing/Plan*.java`, `organisation/PlanSelection.java` |
| Pricing model | Versioned slabs priced per student per month (`pricing_models`, V2). Nothing else uses it: no subscription, invoice or marketing code reads it | `billing/PricingModel*.java` |
| Invoices | DRAFT -> ISSUED -> PAID / CANCELLED. Credit notes are rows in the same table. `subscription_id NOT NULL`. `createDraft` builds one line described as `plan.getName() + " subscription, " + start + " to " + end`; that is the "150 subscription, ..." bug | `billing/PlatformInvoiceService.java` |
| Numbering | `PlatformDocumentNumberService.next(type, fy, format)` gives gapless numbers per FY inside the caller's transaction. A counter row is created on first use for any `PlatformDocumentType` | `billing/PlatformDocumentNumberService.java` |
| GST maths | `GstCalculator`: rounds every line HALF_UP to the paise (CGST = SGST = taxable x rate / 200), then rounds the grand total to the rupee and records the difference as round-off | `billing/GstCalculator.java` |
| Feature switches | `organisation_module_settings` is an insert-only history and the latest row per (org, module) wins. A module with no row falls back to `AppModule.defaultEnabled()`. `ModuleAccessInterceptor` enforces it on every request. The endpoints are `GET/PUT /api/v1/platform/organisations/{id}/modules[/{code}]` | `modules/ModuleAccessService.java`, `modules/AppModule.java` |
| Module catalogue | 19 `AppModule` codes. Admissions and Certificates are part of `STUDENTS`. Members & roles, Settings and the parent and teacher portals are core areas that are never switched off. `COMPLIANCE` exists but appears in none of the user's packs | `modules/AppModule.java` |
| Finance | `FinanceService.summary(fy)`: income = the `taxable_total` of PAID invoices, counted by `paid_at`. The budget comes per category with a `CostType` | `billing/expense/FinanceService.java` |
| Public endpoints | `JwtAuthenticationInterceptor.isPublic()` has an allow-list. The walkthrough endpoint is listed for POST only. Pattern test: `ClaimInvitePublicAccessTest` | `identity/auth/JwtAuthenticationInterceptor.java` |
| Errors | `ApiExceptionHandler`: IllegalArgumentException -> 404, InvalidRequestException -> 400, IllegalStateException -> 409, StaleUpdateException -> 409 | `common/api/ApiExceptionHandler.java` |
| Migrations | Platform DB `src/main/resources/db/migration/platform/` V1..V7. New ones start at **V8**. `ddl-auto=validate`. H2 tests use create-drop with Flyway off, so CHECK constraints are **not** present in tests and the services must enforce every rule themselves | |

Rules followed throughout: new code throws `InvalidRequestException` (400) for validation and for state errors (such as "only a draft can be ..."), the same way `PlatformInvoiceService` does. `IllegalArgumentException` is used only for not-found (404) and `StaleUpdateException` for version mismatch (409). New code does not throw `IllegalStateException`. Every editable entity has `@Version`. Immutable, insert-only rows (price-list versions, subscription rows) instead carry a `version` or `basedOnVersion` check on the request. Every write calls `AuditLogService.record`. Writes about one organisation borrow TenantContext the same way `PlatformInvoiceService.audit` does. Money is `BigDecimal`, rounded HALF_UP to the paise, and every GST figure goes through `GstCalculator`.

---

## 1. Defaults chosen (instead of asking)

1. **Plans strategy.** V9 seeds one system plan, `code='PACKS'`, `name='Operion modules (packs)'`, price 0.00, status `INACTIVE` (so `GET /plans` and the old pickers never show it). Every pack-based subscription points to it. The `plans` and `pricing_models` tables and their APIs stay but are dropped from the menu. Deleting them is deferred (see Risks).
2. **New price-list tables instead of reusing `pricing_models`.** The old model prices whole-school slabs per month, which is a different shape. Nothing references it, so nothing is migrated from it.
3. **Mapping packs to features (stored as editable data, seeded in V8).** Certificates and Admissions cannot be sold apart from `STUDENTS` because they share its switch, so they are part of Core. `COMPLIANCE` goes into Core. Members & roles, Settings and the portals are shown as "Always included" text only; they have no switch.
   - CORE (100): DASHBOARD, STUDENTS, ACADEMICS, ATTENDANCE, COMPLIANCE
   - ACADEMICS_PLUS "Academics+" (30): EXAMINATIONS, LEARNING, LIBRARY
   - FEES_OPS "Fees & operations" (40): FEES, TRANSPORT, COMMUNICATION, MESSAGING, REPORTS
   - STORES "Stores" (10): INVENTORY, PURCHASE, SALES
   - STAFF "Staff" (15): HR, PAYROLL, PERFORMANCE
   - The `AppModule.requires()` closure of every pack stays inside Core plus that pack (Transport needs Fees: same pack; Learning needs Examinations: same pack; Performance needs HR and Academics: Staff plus Core). Publishing a price list checks this.
4. **Seed values for price list v1:** minimum per school ₹20,000 a year (taken from pricing model v1), setup fee ₹10,000, 3 terms per year, one discount slab (from 2,000 students, 10%), and the quote terms text exactly as given. All of these are editable.
5. **Discount applies to the per-student rate.** The agreed pack rate is `r2(list x (100 - d) / 100)`. Quotations and invoices both use the agreed rate, so their totals match to the paise. The list price is shown in the line description. The slab gives the default discount, and the operator may override it (0 to 90%) on a quotation or subscription.
6. **Billing periods** run in whole months: YEARLY is 12, PER_TERM is 12 / terms per year (so terms per year must be one of 1, 2, 3, 4, 6, 12), and MONTHLY is 1. The first period starts on the term start date. The last period is cut off at the renewal date.
7. **Mid-year changes** create an adjustment draft only for *increases*. A decrease takes effect from the next unbilled period, and no automatic credit is issued; the response lists the amount not credited.
8. **Renewal** is allowed only after every period of the current term has been invoiced, so no period is ever skipped. "Renewal due" means ACTIVE and today is on or after `renewal_date - 60 days`.
9. **Trial** length is `platform_settings.trial_days`. Packs drive features during the trial. Nothing switches off by itself when a trial ends or a subscription is cancelled; the card shows a warning instead.
10. **Quotations.** Number format is the constant `OP/Q/{FY}/{SEQ:3}`, which needs no new company-profile column. Validity defaults to 30 days from Send. For a lead, the state is required before Send, and so is the GSTIN unless "Unregistered (no GSTIN)" is ticked, because government schools often have no GSTIN. Revising a quotation marks the old one `SUPERSEDED`, an extra stored status. Accepting a lead's quotation does not move the lead's stage.
11. **Payments.** Settled = sum of (amount received + TDS). Overpayment is rejected. A reference is optional for every mode. TDS is at most the invoice's taxable value. A payment date cannot be in the future or before the invoice date. Existing PAID invoices are **backfilled** by SQL in V11 (one `OTHER` payment each, flagged `backfilled`).
12. **Income on part payments.** Each payment's income excluding GST is `r2(settled x taxable_total / amount)`, where `amount` is the grand total. TDS counts as income because it settles the invoice. Legacy invoices (no `taxable_total`) count in full. Income is counted by `payment_date` within the FY.
13. **Cost check** is a pure client-side calculation over the existing `GET` finance summary. No new endpoint.
14. **Public price list** is not rate-limited because it is read-only and cached for 5 minutes. The pack codes a visitor sends with a walkthrough request are filtered against the current price list, and unknown codes are dropped without an error.
15. **e2e** page objects and specs are updated in the step whose UI changes them (B, C, D). E removes what is left.

No open question blocks the work. The seed values in default 4 are placeholders that can be edited on the Pricing page.

---

## Step A: Pricing (price list, cost check, public card)

### A. Migration `platform/V8__price_lists.sql`

```sql
CREATE TABLE `price_lists` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `list_version` int NOT NULL,
  `minimum_annual_amount` decimal(12,2) NOT NULL,
  `setup_fee` decimal(12,2) NOT NULL,
  `terms_per_year` int NOT NULL,
  `quote_terms` text NOT NULL,
  `change_note` varchar(300) DEFAULT NULL,
  `published_at` datetime(6) NOT NULL,
  `published_by_platform_admin_id` bigint DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_price_lists_list_version` (`list_version`),
  CONSTRAINT `chk_price_lists_terms` CHECK (`terms_per_year` IN (1,2,3,4,6,12)),
  CONSTRAINT `chk_price_lists_amounts` CHECK (`minimum_annual_amount` >= 0 AND `setup_fee` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `price_list_packs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `price_list_id` bigint NOT NULL,
  `code` varchar(30) NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` varchar(300) DEFAULT NULL,
  `core` tinyint(1) NOT NULL DEFAULT 0,
  `price_per_student_per_year` decimal(10,2) NOT NULL,
  `sort_order` int NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_price_list_packs_list_code` (`price_list_id`, `code`),
  CONSTRAINT `fk_price_list_packs_list` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists` (`id`),
  CONSTRAINT `chk_price_list_packs_price` CHECK (`price_per_student_per_year` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `price_list_pack_modules` (
  `pack_id` bigint NOT NULL,
  `module_code` varchar(40) NOT NULL,
  PRIMARY KEY (`pack_id`, `module_code`),
  CONSTRAINT `fk_price_list_pack_modules_pack` FOREIGN KEY (`pack_id`) REFERENCES `price_list_packs` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `price_list_discount_slabs` (
  `price_list_id` bigint NOT NULL,
  `min_students` int NOT NULL,
  `discount_percent` decimal(5,2) NOT NULL,
  PRIMARY KEY (`price_list_id`, `min_students`),
  CONSTRAINT `fk_price_list_discount_slabs_list` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists` (`id`),
  CONSTRAINT `chk_price_list_discount_slabs` CHECK (`min_students` >= 1 AND `discount_percent` > 0 AND `discount_percent` <= 90)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `crm_leads` ADD COLUMN `interested_packs` varchar(300) DEFAULT NULL;

INSERT INTO `price_lists` (`id`, `list_version`, `minimum_annual_amount`, `setup_fee`, `terms_per_year`, `quote_terms`, `change_note`, `published_at`, `created_at`, `updated_at`)
VALUES (1, 1, 20000.00, 10000.00, 3,
  'Prices are reviewed every year. Shared hosting costs are split across all schools on Operion, so this price may come down at renewal as more schools join. Prices exclude GST at 18%.',
  'Initial price list', CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

INSERT INTO `price_list_packs` (`price_list_id`, `code`, `name`, `description`, `core`, `price_per_student_per_year`, `sort_order`, `created_at`, `updated_at`) VALUES
  (1, 'CORE', 'Core', 'Dashboard, students and admissions, academics, attendance, certificates, members and roles, settings, parent and teacher portals.', 1, 100.00, 1, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'ACADEMICS_PLUS', 'Academics+', 'Examinations, learning and library.', 0, 30.00, 2, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'FEES_OPS', 'Fees & operations', 'Fees, transport, communication, messaging and reports.', 0, 40.00, 3, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'STORES', 'Stores', 'Inventory, purchase and sales.', 0, 10.00, 4, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
  (1, 'STAFF', 'Staff', 'HR, payroll and performance.', 0, 15.00, 5, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

INSERT INTO `price_list_pack_modules` (`pack_id`, `module_code`)
SELECT p.`id`, m.`module_code`
FROM `price_list_packs` p
JOIN (
  SELECT 'CORE' AS `pack`, 'DASHBOARD' AS `module_code`
  UNION ALL SELECT 'CORE', 'STUDENTS' UNION ALL SELECT 'CORE', 'ACADEMICS' UNION ALL SELECT 'CORE', 'ATTENDANCE' UNION ALL SELECT 'CORE', 'COMPLIANCE'
  UNION ALL SELECT 'ACADEMICS_PLUS', 'EXAMINATIONS' UNION ALL SELECT 'ACADEMICS_PLUS', 'LEARNING' UNION ALL SELECT 'ACADEMICS_PLUS', 'LIBRARY'
  UNION ALL SELECT 'FEES_OPS', 'FEES' UNION ALL SELECT 'FEES_OPS', 'TRANSPORT' UNION ALL SELECT 'FEES_OPS', 'COMMUNICATION'
  UNION ALL SELECT 'FEES_OPS', 'MESSAGING' UNION ALL SELECT 'FEES_OPS', 'REPORTS'
  UNION ALL SELECT 'STORES', 'INVENTORY' UNION ALL SELECT 'STORES', 'PURCHASE' UNION ALL SELECT 'STORES', 'SALES'
  UNION ALL SELECT 'STAFF', 'HR' UNION ALL SELECT 'STAFF', 'PAYROLL' UNION ALL SELECT 'STAFF', 'PERFORMANCE'
) m ON m.`pack` COLLATE utf8mb4_0900_ai_ci = p.`code`
WHERE p.`price_list_id` = 1;

INSERT INTO `price_list_discount_slabs` (`price_list_id`, `min_students`, `discount_percent`) VALUES (1, 2000, 10.00);
```

### A. Backend (package `com.operion.billing.pricing`)

- `PriceList` (`@PlatformPlane`, immutable once saved). Fields: `listVersion`, `minimumAnnualAmount`, `setupFee`, `termsPerYear`, `quoteTerms`, `changeNote`, `publishedAt`, `publishedByPlatformAdminId`, `packs` (`@OneToMany` cascade, ordered by `sortOrder`), and `discountSlabs` (an `@ElementCollection` of the nested `@Embeddable DiscountSlab(minStudents, discountPercent)` in `price_list_discount_slabs`).
- `PriceListPack`. Fields: `code`, `name`, `description`, `core`, `pricePerStudentPerYear`, `sortOrder`, and `modules` (an `@ElementCollection Set<String>` in `price_list_pack_modules`, holding AppModule codes).
- `PriceListRepository`: `findTopByOrderByListVersionDesc()`, `findAllByOrderByListVersionDesc()`, `findByListVersion(int)`.
- `PriceCalculator`, a pure static class used by A, B and C:
  - `static Quote quote(PriceList list, Set<String> packCodes, int students, BigDecimal discountOverride)`
  - `record Quote(List<PackLine> packs, BigDecimal discountPercent, BigDecimal ratePerStudent, BigDecimal packsAnnual, BigDecimal minimumAnnual, BigDecimal minimumTopUp, BigDecimal yearlyValue, BigDecimal setupFee)`
  - `record PackLine(String code, String name, boolean core, BigDecimal listPrice, BigDecimal agreedPrice, BigDecimal annualAmount)`
  - The core pack is always added. An unknown pack code throws a 400. Students must be 1..100,000. The discount is `discountOverride` if given (0..90), otherwise the slab with the largest `minStudents` that is at or below the student count, otherwise 0.
  - `agreedPrice = r2(list x (100-d)/100)`, `annualAmount = r2(students x agreedPrice)`, `yearlyValue = max(packsAnnual, minimumAnnual)`, `minimumTopUp = yearlyValue - packsAnnual`.
- `PriceListService`:
  - `current()`: throws 404 "No price list published" if there is none.
  - `history()` and `get(listVersion)`.
  - `publish(PublishPriceListCommand)`. Validation, all 400:
    - 1 to 10 packs;
    - exactly one core pack;
    - codes match `^[A-Z][A-Z0-9_]{1,29}$` and are unique;
    - names 1 to 100 characters, descriptions up to 300;
    - prices 0 or more with at most 2 decimals;
    - every module code is a known `AppModule`;
    - each `AppModule` is in exactly one pack, so no module is left unpriced;
    - for each pack, `AppModule.withDependencies(pack modules)` is a subset of core modules plus that pack's modules;
    - terms per year is in {1,2,3,4,6,12};
    - the minimum and setup fee are 0 or more;
    - up to 5 slabs, with unique `minStudents` of 1 or more and a discount above 0 and at most 90;
    - quote terms are 1 to 2,000 characters.
  - Concurrency: if `basedOnVersion` is not the current `listVersion`, it throws `StaleUpdateException` (409). Otherwise it inserts `listVersion + 1`.
  - Audit: `("PriceList", id, "PUBLISH", previousVersion, newVersion)`.

Endpoints (platform-admin only, under `/api/v1/platform/**`):

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/v1/platform/price-lists/current` | - | `PriceListResponse` | 404 if none |
| GET | `/api/v1/platform/price-lists` | - | `PriceListResponse[]`, newest first | - |
| GET | `/api/v1/platform/price-lists/{listVersion}` | - | `PriceListResponse` | 404 |
| POST | `/api/v1/platform/price-lists` | `PublishPriceListRequest{basedOnVersion, minimumAnnualAmount, setupFee, termsPerYear, quoteTerms, changeNote, packs[{code,name,description,core,pricePerStudentPerYear,sortOrder,modules[]}], discountSlabs[{minStudents,discountPercent}]}` | 201 `PriceListResponse` | 400, 409 |
| POST | `/api/v1/platform/price-lists/quote` | `{listVersion?, packCodes[], students, discountPercent?}` | `PriceQuoteResponse` (the `Quote` fields) | 400, 404 |

`PriceListResponse` = `{listVersion, publishedAt, publishedByEmail, changeNote, minimumAnnualAmount, setupFee, termsPerYear, quoteTerms, packs[{code,name,description,core,pricePerStudentPerYear,sortOrder,modules[{code,label}]}], discountSlabs[]}`

**Public read** (`PublicPriceListController`): `GET /api/v1/public/price-list`.

- Read-only. It returns `PublicPriceListResponse{listVersion, currency:"INR", gstRatePercent (company profile default_gst_rate), minimumAnnualAmount, setupFee, termsPerYear, quoteTerms, packs[{code,name,description,core,pricePerStudentPerYear,sortOrder,modules[{code,label}]}], discountSlabs[{minStudents,discountPercent}]}`.
- It must **never** include `publishedBy*`, `changeNote`, ids, budgets, costs or margins. It uses its own DTO, never `PriceListResponse`.
- Headers: `Cache-Control: public, max-age=300` and `ETag: "price-list-v{n}"`. A matching `If-None-Match` returns 304.
- It returns 404 if nothing has been published (V8 seeds v1, so this should not happen).
- Allow-list in `JwtAuthenticationInterceptor.isPublic()`, next to the walkthrough rule, with a comment:
  `path.equals("/api/v1/public/price-list") && "GET".equalsIgnoreCase(request.getMethod())`
  Any other method on that path stays authenticated (401).

**Walkthrough extension** (stays backward compatible):

- `SubmitWalkthroughRequest` gets an optional `@Size(max = 10) List<@Pattern(regexp="^[A-Z][A-Z0-9_]{1,29}$") String> packs`. When it is absent, nothing changes.
- The controller passes it on to `LeadService.createInboundWalkthroughRequest(name, mobile, schoolName, studentCount, packs)`.
- That method keeps only the codes present in `PriceListService.current()` and always adds CORE when any pack is given. It stores them comma-separated in `Lead.interestedPacks` (a new nullable field) and appends `"Interested in: Core, Staff (500 students)."` to the lead notes.
- If no price list exists, it stores nothing and does not fail.
- `LeadResponse` gets `interestedPacks: String[]`.

### A. Frontend

- `web/src/pricing/priceQuote.ts` is shared by the platform and marketing pages. It mirrors `PriceCalculator` using integer paise maths (HALF_UP).
  Signature: `quote(list: PublicPriceList, packCodes: string[], students: number, discountOverride?: number): Quote`
- `web/src/platform/api/priceList.ts`: `getCurrentPriceList`, `listPriceLists`, `getPriceList(v)`, `publishPriceList(body)`, `previewQuote(body)`.
- `web/src/platform/pricing/PricingPage.tsx` at route `/platform/pricing`, with three tabs:
  - **Price list**: a read-only view, the same "view first, then Edit" pattern as the billing profile, and an **Edit** button that opens the `PriceListEditor`;
  - **Cost check**;
  - **History**: a list of versions; clicking one shows it read-only.
- `PriceListEditor.tsx`:
  - pack rows with name, description, price, sort order and a core radio button;
  - a module multi-select per pack, showing which modules are still unassigned;
  - minimum, setup fee, terms per year, discount slabs, quote terms and change note.
  - **Publish** asks for confirmation ("Creates version N+1; existing subscriptions keep their prices"). A 409 shows `StaleVersionAlert`.
- `CostCheckPanel.tsx` with `costCheck.ts`, a pure function.
  - Inputs: FY (default: the current FY), expected schools k0 (1 or more), students per school s (1 or more), margin m% (0 to 95).
  - Data comes from the existing `GET` finance summary for that FY:
    - `F` = the sum of SHARED_FIXED budgets;
    - `P` = the sum of PER_SCHOOL budgets divided by k0, because the budget was planned for k0 schools;
    - `V` = the sum of PER_STUDENT budgets divided by (k0 x s).
  - Formulas: `c(k) = (F/k + P)/s + V` and `target(k) = c(k)/(1 - m)`.
  - The "all packs" price per student is `max(Σ agreed rates for all packs at s students, minimum/s)`.
  - The projection table covers k = 1, 2, 3, 5 (and k0 if it is not already one of them). Columns: cost per student, target per student, all-packs price, margin at the all-packs price, and yearly revenue per school.
  - A row is marked amber when the all-packs price is below the target. A banner appears when the row for k0 is amber.
- `App.tsx` adds the route. `PlatformLayout.tsx` adds a "Pricing" item; the old items stay until step E.
- Marketing:
  - `marketing/priceListApi.ts`: `getPublicPriceList()`.
  - `marketing/PricingCard.tsx` replaces the `PRICE_PER_STUDENT` block in `MarketingPage.tsx` with one card, similar to the claude.com/pricing page. It has:
    - a student count input (1 to 100,000);
    - a Core row that is always checked and disabled;
    - a checkbox for each add-on pack, with its module labels;
    - a live yearly total excluding GST (with the minimum applied, and a "Minimum ₹20,000/yr applies" note when it does);
    - the volume discount line when it applies;
    - the setup fee shown separately;
    - the quote terms in small print;
    - a "Get a quote for this plan" button linking to `/contact?students=N&packs=ACADEMICS_PLUS,STAFF`.
  - If the fetch fails, the card shows "Contact us for pricing". No prices are hard-coded.
  - `marketingContent.ts` gets `ALWAYS_INCLUDED` = Members & roles, Settings, Parent portal, Teacher portal, Admissions, Certificates.
  - `ContactPage.tsx` parses `packs` (only `^[A-Z0-9_]+$`, at most 10) and passes them to `WalkthroughForm`. The form shows them as chips and `walkthroughApi.ts` sends `packs`.
  - `crm/LeadDetailPage.tsx` shows the "Interested in" chips. `api/crm.ts` gets the new type field.

### A. Tests

- Backend:
  - `PriceCalculatorTest`:
    - core is added automatically;
    - an unknown pack gives a 400;
    - slab choice at 1999, 2000 and 5000 students;
    - the override beats the slab;
    - rounding: 40 x 0.9 = 36.00, 33.33 x 0.9 = 30.00 (HALF_UP from 29.997), 15 x 0.9 = 13.50;
    - the minimum top-up applies.
  - `PriceListServiceTest`:
    - publish creates v2 and keeps v1;
    - stale `basedOnVersion` gives a 409;
    - zero or two core packs give a 400;
    - a module in two packs gives a 400;
    - an unassigned module gives a 400;
    - a closure that leaves the pack and core gives a 400 (e.g. TRANSPORT without FEES);
    - terms 5 gives a 400;
    - a duplicate slab gives a 400;
    - an audit row is written.
  - `PublicPriceListAccessTest` (MockMvc, same pattern as `ClaimInvitePublicAccessTest`):
    - GET without a token returns 200;
    - POST without a token returns 401;
    - the JSON has no `publishedByEmail`, `changeNote` or `id` keys;
    - the `Cache-Control` and ETag headers are present.
  - `PlatformCrmServicesTest`: packs are filtered and stored with core added; no packs means the old behaviour; unknown codes are dropped.
- Vitest:
  - `priceQuote.test.ts` uses the same cases as the Java test, to keep the two in step.
  - `costCheck.test.ts`: the formula at k = 1, 2, 3, 5, the warning flag, and the margin bounds.
  - `PricingCard.test.tsx`: Core is disabled and checked; ticking a pack updates the total; the minimum note appears; the quote link carries the query string.
  - `WalkthroughForm.test.tsx`: packs are sent.
  - `MarketingPages.test.tsx`: the contact page parses packs and ignores junk.
  - `PriceListEditor.test.tsx`: Publish is disabled when there is no core pack or a module is unassigned.

### A. Implementer parts

| Part | Production files (all under `src/main/java/com/operion/` unless noted) | Done when |
|---|---|---|
| A1 backend price list | `resources/db/migration/platform/V8__price_lists.sql`, `billing/pricing/PriceList.java`, `billing/pricing/PriceListPack.java`, `billing/pricing/PriceListRepository.java`, `billing/pricing/PriceCalculator.java`, `billing/pricing/PriceListService.java`, `billing/pricing/api/PriceListController.java` (nested DTO records), `billing/pricing/api/PublicPriceListController.java`, `identity/auth/JwtAuthenticationInterceptor.java` (9) | `./gradlew test --tests 'com.operion.billing.pricing.*' -q` and `PublicPriceListAccessTest` pass; `compileJava` is clean |
| A2 backend walkthrough packs | `platform/crm/Lead.java`, `platform/crm/LeadService.java`, `platform/crm/api/SubmitWalkthroughRequest.java`, `platform/crm/api/PublicWalkthroughRequestController.java`, `platform/crm/api/LeadResponse.java` (5) | `PlatformCrmServicesTest` passes |
| A3 frontend pricing | `web/src/pricing/priceQuote.ts`, `web/src/platform/api/priceList.ts`, `web/src/platform/pricing/PricingPage.tsx`, `.../PriceListView.tsx`, `.../PriceListEditor.tsx`, `.../CostCheckPanel.tsx`, `.../costCheck.ts`, `web/src/App.tsx`, `web/src/platform/layout/PlatformLayout.tsx` (9) | `cd web && npm test && npm run build && npm run lint` |
| A4 frontend marketing | `web/src/marketing/PricingCard.tsx`, `marketing/priceListApi.ts`, `marketing/MarketingPage.tsx`, `marketing/ContactPage.tsx`, `marketing/WalkthroughForm.tsx`, `marketing/walkthroughApi.ts`, `marketing/marketingContent.ts`, `platform/crm/LeadDetailPage.tsx`, `platform/api/crm.ts` (9) | same as above |

---

## Step B: Schools' billing (pack subscriptions, invoice lines, features follow packs)

### B. Migration `platform/V9__pack_subscriptions.sql`

```sql
INSERT INTO `plans` (`code`, `name`, `price_per_student_per_year`, `status`, `created_at`, `updated_at`)
VALUES ('PACKS', 'Operion modules (packs)', 0.00, 'INACTIVE', CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));

ALTER TABLE `subscriptions`
  ADD COLUMN `price_list_id` bigint DEFAULT NULL,
  ADD COLUMN `agreed_students` int DEFAULT NULL,
  ADD COLUMN `discount_percent` decimal(5,2) DEFAULT NULL,
  ADD COLUMN `minimum_annual_amount` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `setup_fee` decimal(12,2) DEFAULT NULL,
  ADD COLUMN `billing_cycle` varchar(10) DEFAULT NULL,
  ADD COLUMN `terms_per_year` int DEFAULT NULL,
  ADD COLUMN `term_start_date` date DEFAULT NULL,
  ADD COLUMN `renewal_date` date DEFAULT NULL,
  ADD COLUMN `trial_ends_on` date DEFAULT NULL,
  ADD COLUMN `previous_subscription_id` bigint DEFAULT NULL,
  ADD COLUMN `change_reason` varchar(300) DEFAULT NULL,
  ADD COLUMN `version` bigint NOT NULL DEFAULT 0,
  ADD KEY `idx_subscriptions_status_renewal` (`status`, `renewal_date`),
  ADD CONSTRAINT `fk_subscriptions_price_list` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists` (`id`);

CREATE TABLE `subscription_packs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `subscription_id` bigint NOT NULL,
  `pack_code` varchar(30) NOT NULL,
  `pack_name` varchar(100) NOT NULL,
  `core` tinyint(1) NOT NULL DEFAULT 0,
  `list_price_per_student_per_year` decimal(10,2) NOT NULL,
  `agreed_price_per_student_per_year` decimal(10,2) NOT NULL,
  `sort_order` int NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_subscription_packs_sub_code` (`subscription_id`, `pack_code`),
  CONSTRAINT `fk_subscription_packs_subscription` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `organisation_module_settings` ADD COLUMN `source` varchar(10) NOT NULL DEFAULT 'MANUAL';

ALTER TABLE `platform_invoice_lines`
  ADD COLUMN `line_kind` varchar(12) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN `pack_code` varchar(30) DEFAULT NULL;
```

### B. Model

- `SubscriptionStatus` becomes TRIAL, ACTIVE, CANCELLED (stored). The status shown to users is computed: `TRIAL | ACTIVE | RENEWAL_DUE | CANCELLED`. It is RENEWAL_DUE when the row is ACTIVE, has packs, and `today >= renewal_date - 60d` (IST `Clock` from `BillingClockConfig`). A trial past `trial_ends_on` shows "Trial ended" but its stored status does not change.
- "Current subscription" means the row in TRIAL or ACTIVE (at most one; the service enforces this). The legacy code paths (`generateInvoice`, MRR, the finance active-school count) keep querying ACTIVE only, so trials are not invoiced and do not count towards MRR.
- `Subscription` gets the new columns plus `@Version`, a `@OneToMany List<SubscriptionPack> packs`, and a static factory `forPacks(...)` that sets `plan` to the PACKS system plan and `pricePerStudentPerYear` to the sum of the agreed pack rates (so MRR keeps working). The existing constructor is unchanged, for legacy use.
- `BillingCycle` = YEARLY | PER_TERM | MONTHLY. Months per period: 12, 12/terms, 1.
- **Insert-only changes.** Every change (packs, students, discount, cycle, renew, activate) ends the current row with `cancel(effectiveDate)` and inserts a new row with `previous_subscription_id` set. A mid-term change keeps `term_start_date` and `renewal_date`. A renewal sets `term_start = old renewal_date` and `renewal_date = term_start + 1 year`. Ending a row and inserting its successor happen in one `@PlatformTransactional` method.

### B. `BillingPeriods` (a pure static helper, the core of invoicing)

- `nextUnbilled(termStart, renewalDate, cycle, termsPerYear, lastBilledEnd)` returns a `Period(start, end, label, fraction)`.
  - `start = max(termStart, lastBilledEnd + 1)` and `end = min(start + monthsPerPeriod - 1 day, renewalDate - 1)`.
  - `lastBilledEnd` = the largest `period_end` among the org's non-CANCELLED INVOICE documents (DRAFT, ISSUED, PART_PAID, PAID) whose `period_end` is on or after `termStart`. Drafts count, so the same period cannot be drafted twice.
  - When `start >= renewalDate`, it returns empty; the caller turns that into "renew first".
- `fraction` = `months/12` when the period is whole months (start + N months - 1 day = end). Otherwise, for a period cut short at renewal, it is `days(period) / days(termStart..renewalDate-1)`.
- `label`:
  - "Apr 2027" for a single month;
  - "Apr–Jun 2027" for several months in one year;
  - "Dec 2027–Feb 2028" across years;
  - "5 Apr–4 Jul 2027" when the period does not start on the 1st.

### B. Invoice generation (`POST /api/v1/platform/organisations/{id}/invoices/generate`; `amount` is now optional)

1. There is no ACTIVE subscription: the existing behaviour stays (409, as today). The current row is TRIAL: 400 "Activate the trial before invoicing".
2. `amount` is present: the **legacy single-line path**, which behaves as before except that the description is now `"Operion subscription · {label}"` instead of the plan name (this fixes "150 subscription, ...").
3. `amount` is absent:
   - Legacy subscription with no packs: 400 "This subscription has no packs; enter an amount".
   - Pack subscription: the period is `BillingPeriods.nextUnbilled`. If the request also sends a period that differs, it gets a 400 naming the expected period. If no period is left, it gets a 400 "Term ends {date}; renew before invoicing the next period".
4. Lines are created through a new `PlatformInvoiceService.createDraftWithLines(orgId, subscription, period, dueDate, List<DraftLine>, studentCount)`. GST rate and SAC come from the company profile, as `createDraft` does today.
   - One line per pack, in sort order: `PACK`, `pack_code`, description `"{packName} · {students} students × ₹{agreed}/yr · {label}"`, quantity = agreed students, unit price = `r2(agreed x fraction)`.
   - `MINIMUM`: `periodMin = r2(minimumAnnual x fraction)`. If the sum of pack line values is below it, add the line `"Minimum annual charge top-up · {label}"` with quantity 1 and unit price equal to the difference.
   - `SETUP`: if `setup_fee > 0` and no non-CANCELLED INVOICE for the org already has a SETUP line, add `"One-time setup fee"` with quantity 1.
   - Accepted drift: `r2(agreed x fraction) x students` summed over the periods can differ from the yearly value by up to students x ₹0.005 per period. This is documented in the method's Javadoc.
5. `InvoiceLineKind` = PACK | MINIMUM | SETUP | ADJUSTMENT | MANUAL. Lines edited by hand in `saveDraft` become MANUAL. `copyLines` in `correct()` keeps the kind and the `pack_code`.
6. `PlatformInvoiceResponse` gets `organisationName`. `PlatformInvoicePage` shows the school name instead of "School #8".

### B. Prorated adjustment on change

- This applies only when the effective date E is on or before `lastBilledEnd`. The period that contains E is the billed period.
- For each pack: `oldAnnual = oldStudents x oldAgreed` (0 if the pack was absent), `newAnnual = newStudents x newAgreed`, `delta = newAnnual - oldAnnual`.
- For `delta > 0`, add an ADJUSTMENT line `"{pack} · change from {E} · {label}"` with quantity 1 and unit price `r2(delta x days(E..periodEnd) / days(term))`.
- Negative deltas go into `notCredited[]` in the response; no credit note is raised.
- The minimum is not re-checked on adjustments.
- The draft is created only when the request sets `createAdjustmentDraft=true`, with period E..periodEnd.

### B. Features follow packs (precedence)

1. **Enforcement does not change.** The latest `organisation_module_settings` row wins, as `ModuleAccessService.disabledModules` does today. There is no runtime change to the interceptor.
2. **Entitlement** = `AppModule.withDependencies(modules of core + selected packs)` from the subscription's price-list version. It is computed when read and is never stored.
3. **Pack sync** happens on start, change, renew and trial activation, in the same transaction: `ModuleAccessService.applyEntitlement(orgId, Set<AppModule> before /*null on first pack subscription*/, Set<AppModule> after, note)`.
   - First pack subscription (`before == null`): a `PACK` row is written for **every** module, even when it is unchanged. This pins the state and overrides any defaults or Starter Pack rows.
   - Later changes: `PACK` rows are written only for modules whose entitlement flips (`before` contains the module but `after` does not, or the reverse). A manual override on any other module **survives**. A module whose entitlement flips is reset to the pack value.
4. **Manual toggles** (the existing PUT) write `MANUAL` rows at any time, in either direction.
5. **Override** = the current state differs from the entitlement (computed). `GET .../modules` adds `entitledByPack` (pack name or null), `override` (boolean), `lastChangeSource` (`PACK | MANUAL | null`) and `packManaged` (true when there is a current pack subscription). The UI shows a chip next to each switch: "In Staff" or "Not in plan". An override shows an amber chip, "Override: on" or "Override: off", with a tooltip giving the date of the manual change. The card has a "Reset to plan" button.
6. Cancelling, or a trial ending, changes **no** features. The card shows "Features stay as they are; switch off manually if needed".
7. `ModuleAccessService.applyInitialSelection` (Starter Pack) still refuses once any row exists. If packs were synced first, the Starter Pack is refused, and the packs decide.
8. Before confirming, the preview endpoint returns `featureChanges[{code,label,from,to}]`. Example: Core alone switches off EXAMINATIONS, FEES, COMMUNICATION and HR, which are on by default today.

### B. Endpoints (`SchoolBillingController`, request and response records nested in the class)

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| POST | `/api/v1/platform/organisations/{orgId}/billing/subscriptions/preview` | `SubscriptionTerms{mode: START/CHANGE/RENEW, listVersion?, packCodes[], agreedStudents, discountPercent?, billingCycle, startDate/effectiveDate, trial?}` | `{quote (PriceCalculator.Quote), periodAmount, firstPeriod, featureChanges[], adjustment{lines[], total, notCredited[]}?}` | 400, 404 |
| POST | `/api/v1/platform/organisations/{orgId}/billing/subscriptions` | `SubscriptionTerms` + `setupFee?` + `minimumAnnualAmount?` (both default to the price list) | `{subscription: SubscriptionDetail, featureChanges[]}` | 400 if a current pack subscription already exists ("use Change"); a current legacy row is replaced; 404 |
| POST | `.../billing/subscriptions/{id}/change` | `{version, effectiveDate, packCodes[], agreedStudents, discountPercent?, billingCycle, reason?, createAdjustmentDraft}` | `{subscription, featureChanges[], adjustmentInvoiceId?, notCredited[]}` | 400 (not current, E outside [start, renewal)), 404, 409 stale |
| POST | `.../billing/subscriptions/{id}/renew` | `{version, listVersion?, packCodes[], agreedStudents, discountPercent?, billingCycle}` | `{subscription, featureChanges[]}` | 400 with the next unbilled period when the term is not fully invoiced; 409 |
| POST | `.../billing/subscriptions/{id}/activate` | `{version, startDate}` (TRIAL -> ACTIVE: term_start = startDate, renewal = +1y) | `{subscription}` | 400 if not TRIAL; 409 |
| POST | `.../billing/subscriptions/{id}/cancel` | `{version, endDate, reason}` | `{subscription}` | 400, 409 |
| GET | `.../billing/subscriptions` | - | `SubscriptionDetail[]` (history, newest first) | 404 |
| GET | `/api/v1/platform/billing/schools?renewalWithinDays=60` | filter optional | `SchoolBillingRow[]` | - |
| POST | `/api/v1/platform/organisations/{orgId}/modules/reset-to-plan` | - | `OrganisationModuleResponse[]` | 400 if no pack subscription |

- `SubscriptionDetail` = `{id, version, organisationId, organisationName, status, displayStatus, packs[{code,name,core,listPrice,agreedPrice}], agreedStudents, discountPercent, pricePerStudentPerYear, minimumAnnualAmount, setupFee, yearlyValue, billingCycle, termsPerYear, startDate, endDate, termStartDate, renewalDate, trialEndsOn, nextPeriod{start,end,label}?, previousSubscriptionId, legacy (no packs), planName}`.
- `SchoolBillingRow` = one row per organisation: `{organisationId, organisationName, subscriptionId?, displayStatus ("NONE" when there is no subscription), packs[names], agreedStudents, pricePerStudentPerYear, yearlyValue, nextInvoiceDue (= nextPeriod.start), renewalDate}`.
- `yearlyValue = max(minimum, Σ students x agreed)`.
- The existing `POST /organisations/{id}/subscriptions` (plan-based) and `PlanSelection` in provisioning stay for legacy and API use. The UI stops calling them.

Audit: `"Subscription"` CREATE, CHANGE, RENEW, ACTIVATE, CANCEL (before and after as a short summary). `"OrganisationModule"` PACK_SYNC with the list of flipped modules.

### B. Frontend

- `web/src/platform/api/schoolBilling.ts`: preview, start, change, renew, activate, cancel, history, `listSchoolBilling(renewalWithinDays?)`, `resetModulesToPlan`.
- `platform/billing/SchoolsBillingPage.tsx` at `/platform/billing/schools`: a table of school, packs, students, ₹/student, yearly value, next invoice due, renewal date and status chip, plus a "Renewals due in 60 days" toggle that sends `?renewalWithinDays=60`. Clicking a row opens the school.
- `platform/billing/SubscriptionCard.tsx` replaces the plan card on `OrganisationDetailPage`. It shows the same fields as the list, the history, and actions: Start, Change, Renew (enabled when renewal is due), Activate (trial), Cancel, Generate invoice.
- `platform/billing/SubscriptionDialog.tsx` is one form used in start, change and renew modes:
  - pack checkboxes (core locked);
  - students;
  - discount (prefilled from the slab and editable);
  - cycle;
  - date;
  - trial toggle;
  - setup fee and minimum (start only).
  - It calls preview as the form changes (debounced) and shows the yearly value, the per-period amount, the feature changes ("will switch off: Fees, HR") and the adjustment lines with a "Create adjustment draft" checkbox.
- The Generate invoice dialog makes the amount optional. Its help text reads "Leave empty to bill the next period from packs: Apr–Jun 2027".
- The Features card shows the chips, the override state and the "Reset to plan" button. Each switch keeps its aria-label `"{label} enabled"` (`feature-flags.spec.ts` depends on it).
- `PlatformInvoicePage.tsx` links to the school by name.
- `api/platformInvoices.ts` adds `organisationName`, `lineKind` and `packCode`.
- `App.tsx` adds the route, and `PlatformLayout.tsx` adds a "Schools' billing" item.

### B. Tests

- Backend:
  - `BillingPeriodsTest`:
    - yearly, per term (3 terms gives 4 months each), monthly;
    - a period cut short at renewal uses the day fraction;
    - leap year;
    - all four label formats;
    - drafts count as billed;
    - returns empty after renewal.
  - `ModuleAccessServiceTest` (new or extended):
    - the first sync writes every module with source PACK;
    - a delta sync leaves a manual override on an unaffected module alone;
    - a flipped module is reset;
    - override is computed;
    - the dependency closure is respected;
    - the Starter Pack is refused after a sync.
  - `SchoolBillingServiceTest` (fixed `Clock`):
    - start ACTIVE and start TRIAL;
    - start replaces a legacy plan row;
    - start while a pack subscription is current gives a 400;
    - change is insert-only with `previous_subscription_id`, and keeps term and renewal dates;
    - stale version gives a 409;
    - an adjustment draft is created only for increases, with the correct proration, and `notCredited` is filled;
    - renew is refused while periods are unbilled, and allowed once they are billed;
    - activate a trial;
    - cancel leaves features unchanged;
    - the renewal filter at 59, 60 and 61 days;
    - generate gives pack lines plus the minimum top-up plus setup on the first invoice only;
    - generate with an amount uses the legacy line with the new description;
    - generate on a trial gives a 400;
    - a mismatched period gives a 400.
  - `PlatformInvoiceServiceTest`: the description no longer contains the plan name; `correct()` keeps `line_kind` and `pack_code`.
  - `SubscriptionLifecycleTest` and `BillingCrossOrgVisibilityTest` stay green without changes.
- Vitest:
  - `SubscriptionDialog.test.tsx`: core is locked; the preview renders feature changes; the submit body is correct.
  - `SchoolsBillingPage.test.tsx`: the renewal filter sets the query parameter.
  - `PlatformInvoicePage.test.tsx`: the link text is the school name.
- e2e (in B4):
  - `e2e/pages/platform/OrganisationDetailPage.ts`: `startSubscription({packs, students, startDate})` replaces the version that took `planLabel`; `subscriptionRow` matches by the "Core" pack.
  - `e2e/tests/flows/platform-admin-flow.spec.ts`: use packs. The plan-creation step stays until E.
  - `e2e/tests/platform-admin/feature-flags.spec.ts`: re-run it; change only if a chip label collides.

### B. Implementer parts

| Part | Production files | Done when |
|---|---|---|
| B1 model, periods, entitlement | `V9__pack_subscriptions.sql`, `billing/Subscription.java`, `billing/SubscriptionPack.java`, `billing/SubscriptionStatus.java`, `billing/BillingCycle.java`, `billing/SubscriptionRepository.java` (add `findCurrent(orgId)`: TRIAL or ACTIVE), `billing/BillingPeriods.java`, `modules/OrganisationModuleSetting.java`, `modules/ModuleSettingSource.java`, `modules/ModuleAccessService.java` (10) | `BillingPeriodsTest`, `ModuleAccessServiceTest`, `SubscriptionLifecycleTest` pass |
| B2 services and API | `billing/SchoolBillingService.java`, `billing/api/SchoolBillingController.java`, `billing/InvoiceLineKind.java`, `billing/PlatformInvoiceLine.java`, `billing/PlatformInvoiceService.java`, `billing/BillingService.java`, `billing/api/GenerateInvoiceRequest.java`, `billing/api/PlatformInvoiceResponse.java`, `modules/api/OrganisationModuleResponse.java`, `modules/api/PlatformOrganisationModuleController.java` (10) | `./gradlew test --tests 'com.operion.billing.*' -q` passes |
| B3 frontend | `platform/api/schoolBilling.ts`, `platform/api/organisationModules.ts`, `platform/api/platformInvoices.ts`, `platform/billing/SchoolsBillingPage.tsx`, `platform/billing/SubscriptionCard.tsx`, `platform/billing/SubscriptionDialog.tsx`, `platform/OrganisationDetailPage.tsx`, `platform/PlatformInvoicePage.tsx`, `App.tsx`, `platform/layout/PlatformLayout.tsx` (10) | `npm test && npm run build && npm run lint` |
| B4 e2e | `e2e/pages/platform/OrganisationDetailPage.ts`, `e2e/tests/flows/platform-admin-flow.spec.ts` | `cd e2e && npm test -- platform-admin` with the backend on :8080 |

---

## Step C: Quotations

### C. Migration `platform/V10__quotations.sql`

```sql
CREATE TABLE `quotations` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `quotation_number` varchar(20) DEFAULT NULL,
  `financial_year` char(5) DEFAULT NULL,
  `sequence_no` int DEFAULT NULL,
  `lead_id` bigint DEFAULT NULL,
  `organisation_id` bigint DEFAULT NULL,
  `status` varchar(12) NOT NULL,
  `price_list_id` bigint NOT NULL,
  `pack_codes` varchar(300) NOT NULL,
  `students` int NOT NULL,
  `discount_percent` decimal(5,2) NOT NULL,
  `billing_cycle` varchar(10) NOT NULL,
  `terms_per_year` int NOT NULL,
  `minimum_annual_amount` decimal(12,2) NOT NULL,
  `setup_fee` decimal(12,2) NOT NULL,
  `proposed_start_date` date DEFAULT NULL,
  `quote_date` date DEFAULT NULL,
  `valid_until` date DEFAULT NULL,
  `recipient_name` varchar(200) NOT NULL,
  `recipient_state_code` char(2) DEFAULT NULL,
  `recipient_gstin` varchar(15) DEFAULT NULL,
  `recipient_unregistered` tinyint(1) NOT NULL DEFAULT 0,
  `supplier_snapshot` text,
  `recipient_snapshot` text,
  `supply_type` varchar(10) DEFAULT NULL,
  `taxable_total` decimal(12,2) NOT NULL DEFAULT 0.00,
  `cgst_total` decimal(12,2) NOT NULL DEFAULT 0.00,
  `sgst_total` decimal(12,2) NOT NULL DEFAULT 0.00,
  `igst_total` decimal(12,2) NOT NULL DEFAULT 0.00,
  `round_off` decimal(12,2) NOT NULL DEFAULT 0.00,
  `amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `terms` text NOT NULL,
  `notes` varchar(1000) DEFAULT NULL,
  `revised_from_id` bigint DEFAULT NULL,
  `sent_at` datetime(6) DEFAULT NULL,
  `accepted_at` datetime(6) DEFAULT NULL,
  `rejected_at` datetime(6) DEFAULT NULL,
  `reject_reason` varchar(500) DEFAULT NULL,
  `applied_subscription_id` bigint DEFAULT NULL,
  `applied_at` datetime(6) DEFAULT NULL,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_quotations_number` (`quotation_number`),
  KEY `idx_quotations_lead` (`lead_id`),
  KEY `idx_quotations_organisation` (`organisation_id`),
  KEY `idx_quotations_status` (`status`),
  CONSTRAINT `fk_quotations_price_list` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists` (`id`),
  CONSTRAINT `chk_quotations_one_owner` CHECK (((`lead_id` IS NOT NULL) AND (`organisation_id` IS NULL)) OR ((`lead_id` IS NULL) AND (`organisation_id` IS NOT NULL)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `quotation_lines` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `quotation_id` bigint NOT NULL,
  `line_no` int NOT NULL,
  `line_kind` varchar(12) NOT NULL,
  `pack_code` varchar(30) DEFAULT NULL,
  `description` varchar(500) NOT NULL,
  `sac` varchar(10) DEFAULT NULL,
  `quantity` decimal(12,3) NOT NULL,
  `unit_price` decimal(12,2) NOT NULL,
  `discount` decimal(12,2) NOT NULL,
  `gst_rate` decimal(5,2) NOT NULL,
  `taxable_value` decimal(12,2) NOT NULL,
  `cgst` decimal(12,2) NOT NULL,
  `sgst` decimal(12,2) NOT NULL,
  `igst` decimal(12,2) NOT NULL,
  `line_total` decimal(12,2) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_quotation_lines_quotation` (`quotation_id`),
  CONSTRAINT `fk_quotation_lines_quotation` FOREIGN KEY (`quotation_id`) REFERENCES `quotations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `subscriptions` ADD COLUMN `quotation_id` bigint DEFAULT NULL;
```

### C. Behaviour

- **Statuses.** The stored statuses are DRAFT, SENT, ACCEPTED, REJECTED and SUPERSEDED. `EXPIRED` is computed when the quotation is SENT and today is after `valid_until`. Lists show `displayStatus`.
- **Pricing.** The price list version is fixed when the quotation is created; sending `listVersion` re-prices the draft. Lines are worked out with `PriceCalculator` for one year:
  - one PACK line per pack, `"{pack} · {students} students × ₹{agreed}/yr"`, adding `" (list ₹{list}, {d}% volume discount)"` when there is a discount; quantity = students, unit price = agreed;
  - a MINIMUM top-up line when it applies;
  - a SETUP line when the setup fee is above 0.
  - GST is the same as on invoices: `GstCalculator` with the supply type from the company state and the recipient state. A draft without a recipient state is previewed without tax, exactly like `PlatformInvoiceService.preview`.
  - The quotation also shows a computed `perPeriodAmount` (the yearly value divided by the number of periods, excluding GST) for the chosen cycle.
- **Recipient.**
  - For a school, the state and GSTIN come from `OrganisationBillingProfile` and are copied into the snapshot at Send.
  - For a lead, `recipientName` (default: the lead's school name), `recipientStateCode` and `recipientGstin` or `recipientUnregistered` are typed on the quotation. A GSTIN goes through `GstinValidator` and must match the state.
- **Send** (DRAFT -> SENT) checks:
  - the company GSTIN and state are set;
  - the recipient state is set;
  - for a lead, a GSTIN is given or "unregistered" is ticked;
  - there is at least one line.
  - Then it takes a number from `PlatformDocumentNumberService.next(QUOTATION, FY(today), "OP/Q/{FY}/{SEQ:3}")` in the same transaction (gapless), sets `quote_date = today` and `valid_until = today + 30`, freezes the snapshots and the terms (the price list's `quote_terms`), and records `sent_at`.
- **Accept** (SENT, not expired):
  - For a school, it calls `SchoolBillingService.startFromQuotation(q)`. That is a start, or a change effective `proposed_start_date` (default today) if a pack subscription is already current. The quotation's values are used and `subscriptions.quotation_id` is set. Then `applied_subscription_id` and `applied_at` are set, all in one transaction.
  - For a lead, it is stored as ACCEPTED. A lead may have only one ACCEPTED quotation that is not yet applied; a second one gets a 400.
- **Lead conversion.** At the end of `LeadService.convert`, after provisioning, it calls `QuotationService.applyAcceptedForLead(leadId, orgId)` inside try/catch.
  - On success, an Activity note: "Quotation OP/Q/26-27/004 applied".
  - On failure, an Activity note: "Accepted quotation ... could not be applied: {message}; apply it from the school page". The quotation stays unapplied and the conversion is **not** rolled back.
- **Reject** (SENT or expired): requires a reason of 3 to 500 characters.
- **Revise** (SENT, expired or REJECTED): the old quotation becomes SUPERSEDED, and a new DRAFT copy is made with `revised_from_id`, with no number until it is sent.
- **Delete**: DRAFT only.
- **PDF.** `QuotationPdfService` builds `PlatformInvoicePdfService.View` with the title "Quotation", the number, the date and "Valid until" in place of "Due date". The `View` record gets two nullable fields, `terms` and `validUntilLabel`. `platform-tax-invoice.html` gets `th:if` blocks for the terms and for the "Valid until" label. Invoices and credit notes render exactly as before.

### C. Endpoints (`QuotationController`; DTOs nested)

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/v1/platform/quotations?status=&leadId=&organisationId=` | - | `QuotationSummary[]` (`{id, number, displayStatus, forName, leadId, organisationId, packs[], students, amount, validUntil, quoteDate}`) | - |
| POST | `/api/v1/platform/quotations` | `{leadId \| organisationId, listVersion?, packCodes[], students, discountPercent?, billingCycle, proposedStartDate?, recipientName?, recipientStateCode?, recipientGstin?, recipientUnregistered?, notes?}`. Defaults come from the lead's estimated students and interested packs | 201 `QuotationDetail` | 400 (not exactly one of lead or org), 404 |
| GET | `/api/v1/platform/quotations/{id}` | - | `QuotationDetail` (all fields + lines + `perPeriodAmount` + supplier/recipient snapshots) | 404 |
| PUT | `/api/v1/platform/quotations/{id}` | same as POST + `version` | `QuotationDetail` | 400 (not DRAFT), 404, 409 |
| DELETE | `/api/v1/platform/quotations/{id}?version=` | - | 204 | 400, 404, 409 |
| POST | `/{id}/send`, `/{id}/accept`, `/{id}/revise` | `{version}` | `QuotationDetail` (revise returns the new draft) | 400, 404, 409 |
| POST | `/{id}/reject` | `{version, reason}` | `QuotationDetail` | 400, 404, 409 |
| POST | `/{id}/apply` | `{version, organisationId}` (accepted lead quotation, after conversion failed) | `QuotationDetail` | 400 (not ACCEPTED, already applied, or org is not the lead's converted org), 404, 409 |
| GET | `/{id}/pdf` | - | `application/pdf` attachment `Quotation-OP-Q-26-27-001.pdf` | 400 (DRAFT), 404 |

Audit: `"Quotation"` CREATE, UPDATE, DELETE, SEND, ACCEPT, REJECT, REVISE, APPLY. Org-linked quotations borrow TenantContext; lead quotations audit with organisation null.

### C. Frontend

- `platform/api/quotations.ts` has a function for every endpoint, plus a PDF download using the same blob helper as the invoice PDF.
- `platform/quotations/QuotationsPage.tsx` at `/platform/quotations`: a status filter and a table (number or "Draft", for, packs, students, total including GST, valid until, status).
- `platform/quotations/QuotationPage.tsx` at `/platform/quotations/:id` and `/platform/quotations/new?leadId=|organisationId=`:
  - a read view, with an Edit button for drafts;
  - actions Send, Download PDF, Accept, Reject, Revise, Delete, and Apply when relevant;
  - links to the subscription once it is applied.
- `platform/quotations/QuotationForm.tsx`: pack checkboxes, students, discount, cycle, proposed start, recipient block (lead only: state select, GSTIN, unregistered tick), notes, and a live totals preview.
- A "New quotation" button on `crm/LeadDetailPage.tsx` and on `billing/SubscriptionCard.tsx` (school page).
- `App.tsx` adds the routes. `PlatformLayout.tsx` adds a "Quotations" item.

### C. Tests

- Backend:
  - `QuotationServiceTest`:
    - exactly-one-owner check;
    - draft update with a stale version gives a 409;
    - re-pricing on `listVersion`;
    - Send assigns `OP/Q/26-27/001` and then `002` (gapless across a rolled-back send);
    - Send without a state gives a 400;
    - a lead without a GSTIN and without the unregistered tick gives a 400;
    - missing company GSTIN gives a 400;
    - EXPIRED is computed from the fixed `Clock`;
    - accepting an expired or superseded quotation gives a 400;
    - accepting a school quotation creates a subscription with the quotation's rates and `quotation_id`;
    - accepting a school quotation while a subscription is current does a change;
    - a second ACCEPTED quotation for a lead gives a 400;
    - Revise marks SUPERSEDED and copies the lines;
    - Reject without a reason gives a 400;
    - only a draft can be deleted;
    - audit rows.
  - `QuotationPdfServiceTest`: the title is "Quotation", the terms are present, and there is no "Tax Invoice" text.
  - `PlatformInvoicePdfServiceTest` still passes, unchanged.
  - `PlatformCrmServicesTest`: convert applies an accepted quotation; a failure leaves an Activity note and the quotation unapplied.
- Vitest:
  - `QuotationPage.test.tsx`: Send is disabled until the lead's state is chosen; totals render; Revise navigates to the new draft.
  - `QuotationsPage.test.tsx`: the EXPIRED chip.

### C. Implementer parts

| Part | Production files | Done when |
|---|---|---|
| C1 backend core | `V10__quotations.sql`, `billing/quotation/Quotation.java`, `billing/quotation/QuotationLine.java`, `billing/quotation/QuotationStatus.java`, `billing/quotation/QuotationRepository.java`, `billing/quotation/QuotationService.java`, `billing/quotation/api/QuotationController.java`, `billing/PlatformDocumentType.java` (+QUOTATION) (8) | `QuotationServiceTest` passes |
| C2 PDF and integration | `billing/quotation/QuotationPdfService.java`, `billing/PlatformInvoicePdfService.java`, `resources/documents/platform-tax-invoice.html`, `billing/SchoolBillingService.java`, `platform/crm/LeadService.java`, `billing/quotation/api/QuotationController.java` (6) | `QuotationPdfServiceTest`, `PlatformInvoicePdfServiceTest`, `PlatformCrmServicesTest` pass |
| C3 frontend | `platform/api/quotations.ts`, `platform/quotations/QuotationsPage.tsx`, `.../QuotationPage.tsx`, `.../QuotationForm.tsx`, `platform/crm/LeadDetailPage.tsx`, `platform/billing/SubscriptionCard.tsx`, `App.tsx`, `platform/layout/PlatformLayout.tsx` (8) | `npm test && npm run build && npm run lint` |

---

## Step D: Payments

### D. Migration `platform/V11__platform_payments.sql`

```sql
CREATE TABLE `platform_payments` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `invoice_id` bigint NOT NULL,
  `organisation_id` bigint NOT NULL,
  `payment_date` date NOT NULL,
  `amount_received` decimal(12,2) NOT NULL,
  `tds_deducted` tinyint(1) NOT NULL DEFAULT 0,
  `tds_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `mode` varchar(10) NOT NULL,
  `reference` varchar(100) DEFAULT NULL,
  `note` varchar(500) DEFAULT NULL,
  `backfilled` tinyint(1) NOT NULL DEFAULT 0,
  `version` bigint NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_platform_payments_invoice` (`invoice_id`),
  KEY `idx_platform_payments_org_date` (`organisation_id`, `payment_date`),
  KEY `idx_platform_payments_date` (`payment_date`),
  CONSTRAINT `fk_platform_payments_invoice` FOREIGN KEY (`invoice_id`) REFERENCES `platform_invoices` (`id`),
  CONSTRAINT `chk_platform_payments_amounts` CHECK (`amount_received` >= 0 AND `tds_amount` >= 0 AND (`amount_received` + `tds_amount`) > 0),
  CONSTRAINT `chk_platform_payments_tds` CHECK ((`tds_deducted` = 1 AND `tds_amount` > 0) OR (`tds_deducted` = 0 AND `tds_amount` = 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `platform_invoices` ADD COLUMN `amount_settled` decimal(12,2) NOT NULL DEFAULT 0.00;

-- Backfill: every invoice already marked PAID gets one payment row for its full amount.
INSERT INTO `platform_payments` (`invoice_id`, `organisation_id`, `payment_date`, `amount_received`, `tds_deducted`, `tds_amount`, `mode`, `reference`, `note`, `backfilled`, `version`, `created_at`, `updated_at`)
SELECT i.`id`, i.`organisation_id`, DATE(COALESCE(i.`paid_at`, i.`updated_at`)), i.`amount`, 0, 0.00, 'OTHER', NULL,
       'Recorded from "Mark paid" before the payments ledger', 1, 0, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)
FROM `platform_invoices` i
WHERE i.`status` = 'PAID' AND i.`document_type` = 'INVOICE' AND i.`amount` > 0;

UPDATE `platform_invoices` SET `amount_settled` = `amount` WHERE `status` = 'PAID' AND `document_type` = 'INVOICE';
```

### D. Behaviour

- `PlatformInvoiceStatus` becomes DRAFT, ISSUED, PART_PAID, PAID, CANCELLED. The status is **derived** from the payments and stored, so the existing filters and queries still work. Every payment write recomputes it:
  - `settled = Σ(amount_received + tds_amount)`;
  - status is `ISSUED` when settled is 0, `PART_PAID` when it is above 0 and below the amount, and `PAID` when it equals the amount;
  - `paid_at = max(payment_date).atStartOfDay(IST)` when PAID, otherwise null.
- `amount_settled` is stored on the invoice. `balanceDue = amount - amount_settled`. `overdue` (computed) = ISSUED or PART_PAID with today after `due_date`.
- **Concurrency.** Each write locks the invoice with `findForUpdate` (pessimistic), checks `@Version` on the payment for edit and delete, and saves the invoice (whose `@Version` goes up).
- **Validation (400):**
  - the document must be an INVOICE (a credit note gives "Credit notes cannot take payments");
  - the status must be ISSUED or PART_PAID for create (and the invoice must not be CANCELLED or DRAFT for edit or delete);
  - `payment_date` is no later than today (IST) and no earlier than the invoice date (for legacy invoices, `issued_at`);
  - `amount_received` is 0 or more with at most 2 decimals;
  - when `tdsDeducted` is true, `0 < tdsAmount <= taxable_total` (or the amount, for legacy invoices); when false, `tdsAmount` must be null or 0;
  - received + TDS is above 0;
  - the new settled total may not exceed the amount ("Exceeds balance due ₹X");
  - `mode` is one of UPI, NEFT, RTGS, IMPS, CHEQUE, CASH, CARD, OTHER;
  - reference up to 100 characters and note up to 500.
- **Mark paid** (`POST /invoices/{id}/mark-paid`, same request and response as today) now records one payment for the remaining balance: today, mode OTHER, note "Marked paid", no TDS. It works for legacy invoices too.
- **Correct** refuses PART_PAID and PAID: 400 "This invoice has payments recorded; refunds are not supported yet". Refunds are deferred.
- **Income** (`FinanceService.summary`): `income = Σ over payments with payment_date in FY of incomeExclGst(p)`. The legacy `paid_at` query is removed, because the backfill now covers it.
  - `incomeExclGst(p) = r2((received + tds) x taxable_total / amount)` for GST invoices. Legacy invoices (`taxable_total` null) count in full.
  - `FinanceSummary` gets `tdsDeducted` (Σ TDS in the FY) and the income label changes to "Received (excl. GST)".
  - Example: an invoice with taxable ₹10,000 and total ₹11,800 is paid ₹5,900, giving income ₹5,000.00.

### D. Endpoints (`PlatformPaymentController`)

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/v1/platform/invoices/{invoiceId}/payments` | - | `PaymentResponse[]` | 404 |
| POST | `/api/v1/platform/invoices/{invoiceId}/payments` | `{paymentDate, amountReceived, tdsDeducted, tdsAmount?, mode, reference?, note?}` | 201 `{payment: PaymentResponse, invoice: {id, status, amountSettled, balanceDue, version}}` | 400, 404 |
| PUT | `/api/v1/platform/payments/{id}` | the same fields + `version` | the same shape | 400, 404, 409 |
| DELETE | `/api/v1/platform/payments/{id}?version=` | - | `{invoice: {...}}` | 400, 404, 409 |
| GET | `/api/v1/platform/payments?fy=26-27&organisationId=` | `fy` required (`^\d{2}-\d{2}$`) | `PaymentResponse[]`, newest first | 400 |

- `PaymentResponse` = `{id, version, invoiceId, invoiceNumber, organisationId, organisationName, paymentDate, amountReceived, tdsDeducted, tdsAmount, settledAmount, incomeExclGst, gstPortion, mode, reference, note, backfilled}`.
- `PlatformInvoiceResponse` adds `amountSettled`, `balanceDue` and `overdue`.
- Repository methods: `findByInvoiceIdOrderByPaymentDateAscIdAsc(invoiceId)`, `findByOrganisationIdAndPaymentDateBetween(orgId, from, to)` (org-scoped, takes organisationId), and the cross-org `findByPaymentDateBetweenOrderByPaymentDateDesc(from, to)` (the platform plane only, documented like `search`).
- Audit: `"PlatformPayment"` CREATE, UPDATE, DELETE, and `"PlatformInvoice"` STATUS_CHANGE when the derived status changes.

### D. Frontend

- `platform/api/platformPayments.ts`: list for an invoice, list by FY, create, update, delete.
- `api/platformInvoices.ts` adds the new fields and the `PART_PAID` status.
- `InvoicesPage.tsx` gets tabs **Invoices | Payments**, selected by `?tab=payments`. The invoice tab adds a "Part paid" status, an "Overdue" quick filter (client-side, from `overdue`) and a "Balance" column.
- `platform/invoices/PaymentsTab.tsx`: an FY select (default: the current FY), a table (date, school, invoice, received, TDS, settled, mode, reference), totals, and "Export CSV" using `utils/csv.ts` `toCsv`/`downloadCsvFile` (it already prevents CSV injection).
- `platform/invoices/RecordPaymentDialog.tsx`:
  - date, amount received (prefilled with the balance), mode, reference;
  - a "TDS deducted?" switch that reveals the TDS amount, with a hint "2% of taxable = ₹X";
  - note;
  - a live line "Settles ₹Y of ₹Z balance".
- `PlatformInvoicePage.tsx` gets a Payments section (list, edit and delete with version, "Record payment"), a balance due and an overdue chip. "Mark paid" stays, labelled "Mark paid (full)", with the same button name pattern the e2e test uses.
- `DashboardPage.tsx` gets two KPI tiles, Outstanding and Overdue. Each is the Σ `balanceDue` from `listAllInvoices` (a pure helper `receivables(invoices, today)`), and each links to `/platform/invoices?status=overdue`.
- `finance/ExpensesPage.tsx` changes the income label and shows the TDS total.

### D. Tests

- Backend:
  - `PlatformPaymentServiceTest`:
    - a part payment gives PART_PAID; a full payment gives PAID with `paid_at`;
    - TDS counts towards settlement;
    - overpayment gives a 400;
    - TDS flag without an amount gives a 400; TDS above taxable gives a 400;
    - draft, cancelled and credit note give a 400;
    - a future date gives a 400;
    - editing with a stale version gives a 409;
    - deleting puts the status back;
    - mark-paid records the balance and works on a legacy invoice;
    - audit rows.
  - `PlatformInvoiceServiceTest`: `correct()` on PART_PAID gives a 400.
  - `FinanceServiceTest`:
    - income comes from payments by date;
    - the apportionment example;
    - TDS is included;
    - legacy invoices count in full;
    - payments on 31 Mar and 1 Apr fall in different FYs.
  - **The backfill SQL cannot run under H2.** Verify it by hand on the dev MySQL. Steps: run `bootRun`, then `SELECT COUNT(*) FROM platform_invoices WHERE status='PAID'` should equal `SELECT COUNT(*) FROM platform_payments WHERE backfilled=1`.
- Vitest:
  - `RecordPaymentDialog.test.tsx`: the TDS toggle shows the amount field; an amount above the balance blocks Save.
  - `PaymentsTab.test.tsx`: the FY filter calls the API with `fy`; the CSV headers.
  - `InvoicesPage.test.tsx`: `?tab=payments` opens the tab.
  - `receivables.test.ts`.

### D. Implementer parts

| Part | Production files | Done when |
|---|---|---|
| D1 backend ledger | `V11__platform_payments.sql`, `billing/payment/PlatformPayment.java`, `billing/payment/PlatformPaymentMode.java`, `billing/payment/PlatformPaymentRepository.java`, `billing/payment/PlatformPaymentService.java`, `billing/payment/api/PlatformPaymentController.java`, `billing/PlatformInvoice.java`, `billing/PlatformInvoiceStatus.java`, `billing/PlatformInvoiceService.java` (markPaid delegates, correct refuses), `billing/api/PlatformInvoiceResponse.java` (10) | `PlatformPaymentServiceTest`, `PlatformInvoiceServiceTest` pass |
| D2 finance income | `billing/expense/FinanceService.java`, `billing/expense/api/FinanceDtos.java`, `billing/PlatformInvoiceRepository.java` (drop the unused paid_at finder) (3) | `FinanceServiceTest` passes |
| D3 frontend | `platform/api/platformPayments.ts`, `platform/api/platformInvoices.ts`, `platform/invoices/PaymentsTab.tsx`, `platform/invoices/RecordPaymentDialog.tsx`, `platform/InvoicesPage.tsx`, `platform/PlatformInvoicePage.tsx`, `platform/DashboardPage.tsx`, `platform/finance/ExpensesPage.tsx` (8) | `npm test && npm run build && npm run lint` |

---

## Step E: Menu and cleanup

- The Billing menu in `PlatformLayout.tsx`, in order: Expenses `/platform/finance/expenses`, Pricing `/platform/pricing`, Quotations `/platform/quotations`, Schools' billing `/platform/billing/schools`, Invoices `/platform/invoices`.
- Redirects in `App.tsx`, using `<Navigate replace>`:

| Old route | New route |
|---|---|
| `/platform/plans` | `/platform/pricing` |
| `/platform/pricing-model` | `/platform/pricing` |
| `/platform/subscriptions` | `/platform/billing/schools` |
| `/platform/payments` | `/platform/invoices?tab=payments` |

- `OrganisationsPage.tsx` drops the plan picker (`planId`/`planStartDate`) from the create dialog. The backend still accepts `planId`, for API and legacy use.
- Delete the frontend files that are no longer used: `PlansPage.tsx`, `PricingModelPage.tsx`, `SubscriptionsPage.tsx`, `PaymentsPage.tsx`, `pricing/PricingModelEditor.tsx`, `pricing/pricingModel.ts` and `pricing/pricingModel.test.ts`, `api/pricingModel.ts`, and `api/plans.ts` (if nothing imports it after the OrganisationsPage change). `api/subscriptions.ts` stays because the dashboard uses it for MRR.
- **Backend is unchanged in E.** The `/plans` and `/pricing-model` APIs stay: `open-security.spec.ts` uses `GET /plans`.
- e2e:
  - delete `e2e/tests/platform-admin/plans.spec.ts` and `e2e/pages/platform/PlansPage.ts`;
  - remove the "Create a billing plan" step and the import from `platform-admin-flow.spec.ts`, and update its header comment;
  - add `e2e/tests/platform-admin/pricing.spec.ts`:
    - the public GET works with no token, and its body has no `changeNote`;
    - publishing a new version through the UI shows v+1 in History;
    - the old routes redirect.
- Tests: `PlatformLayout.test.tsx` (the five Billing items in order) and `routes.test.tsx` (each old path lands on its new page).

| Part | Production files | Done when |
|---|---|---|
| E1 menu and routes | `platform/layout/PlatformLayout.tsx`, `App.tsx`, `platform/OrganisationsPage.tsx` (3) | `npm test && npm run build && npm run lint` |
| E2 deletions and e2e | the deletions above (up to 9 files), plus the e2e changes | `npm run build` (no dangling imports) and `cd e2e && npm test` |

---

## Risks and deferred items

- **Features switching off on the first pack subscription.** EXAMINATIONS, FEES, COMMUNICATION and HR are on by default today. A school that buys only Core loses them on its first pack sync. Mitigation: the preview lists every module that will switch off, and the operator must confirm.
- **Stored status is now derived.** PART_PAID is new. Any code that compares `== PAID` or lists ISSUED invoices must be checked: `FinanceService` (rewritten in D2), `InvoicesPage` filters, `PlatformInvoicePage` actions, `DashboardPage`, and `correct()`.
- **Backfill timezone.** `paid_at` is a `datetime` with no JDBC time zone configured. `DATE(paid_at)` can put a payment marked between 00:00 and 05:30 IST on the previous day, which can move income across a FY boundary only for invoices marked paid on 1 April. This is accepted. It must be checked by hand on dev MySQL because H2 does not run Flyway.
- **Rounding drift.** Rounding per-period unit prices to the paise means the sum of periods can differ from the yearly value by up to students x ₹0.005 per period. Per-payment GST apportionment can likewise differ from `taxable_total` by about a paisa per payment. Both are documented and covered by tests; neither is corrected.
- **Deferred (not built):**
  - refunds and partial credit notes, including credit for pack decreases;
  - deleting `plans`, `pricing_models` and their APIs (cost: one later migration plus the entity, controller and test removals, and editing `open-security.spec.ts`);
  - sending quotations by email;
  - automatic stage moves for leads;
  - rate limiting on the public price list;
  - turning features off automatically when a trial ends or a subscription is cancelled.
