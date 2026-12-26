package com.operion.billing.expense;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.billing.BillingService;
import com.operion.billing.BillingService.OrganisationUsage;
import com.operion.billing.BillingTestConfig;
import com.operion.billing.BillingTestConfig.MutableClock;
import com.operion.billing.Plan;
import com.operion.billing.PlanRepository;
import com.operion.billing.PlatformDocumentType;
import com.operion.billing.PlatformInvoice;
import com.operion.billing.PlatformInvoiceRepository;
import com.operion.billing.PlatformInvoiceStatus;
import com.operion.billing.Subscription;
import com.operion.billing.SubscriptionRepository;
import com.operion.billing.expense.FinanceService.ExpenseCommand;
import com.operion.billing.expense.FinanceService.FinanceSummary;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Expenses, budget and the budget-vs-actual summary; the real services and platform transactions are wired in (BillingTestConfig). */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, BillingTestConfig.class, FinanceService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class FinanceServiceTest {

	@Autowired
	private FinanceService finance;
	@Autowired
	private ExpenseCategoryRepository categoryRepository;
	@Autowired
	private ExpenseRepository expenseRepository;
	@Autowired
	private BudgetLineRepository budgetLineRepository;
	@Autowired
	private PlatformInvoiceRepository invoiceRepository;
	@Autowired
	private SubscriptionRepository subscriptionRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private PlanRepository planRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;
	@Autowired
	private MutableClock clock;
	@MockitoBean
	private BillingService billingService;

	private ExpenseCategory aws;
	private ExpenseCategory travel;

	@BeforeEach
	void setUp() {
		invoiceRepository.deleteAll();
		subscriptionRepository.deleteAll();
		expenseRepository.deleteAll();
		budgetLineRepository.deleteAll();
		categoryRepository.deleteAll();
		auditLogRepository.deleteAll();
		clock.set(Instant.parse("2026-04-10T04:30:00Z")); // 10 Apr 2026, 10:00 IST -> FY 26-27
		aws = finance.createCategory("AWS base", CostType.SHARED_FIXED, 1);
		travel = finance.createCategory("Travel", CostType.PER_SCHOOL, 2);
		when(billingService.usageByOrganisation()).thenReturn(List.of());
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private ExpenseCommand command(ExpenseCategory category, String date, String amount, boolean repeats, Long seriesId) {
		return new ExpenseCommand(LocalDate.parse(date), category.getId(), "Vendor", new BigDecimal(amount), new BigDecimal("18"),
				PaymentMode.UPI, "REF-1", null, repeats, seriesId);
	}

	private List<AuditLog> auditsFor(String entityType, String action) {
		return auditLogRepository.findAll().stream().filter(a -> a.getEntityType().equals(entityType) && a.getAction().equals(action)).toList();
	}

	@Test
	void expenseCrudAuditsTheFieldDiffOnlyWithNoOrganisation() {
		TenantContext.set(77L, 5L); // a stray tenant on the thread must not leak into the operator-owned audit row
		Expense created = finance.createExpense(command(aws, "2026-04-05", "1000", false, null));
		assertThat(created.getAmountExclGst()).isEqualByComparingTo("1000.00");
		assertThat(created.getGstPaid()).isEqualByComparingTo("18.00");
		assertThat(auditsFor("Expense", "CREATE")).hasSize(1);

		Expense updated = finance.updateExpense(created.getId(), command(aws, "2026-04-05", "1500.456", false, null), created.getVersion());
		assertThat(updated.getAmountExclGst()).isEqualByComparingTo("1500.46");

		AuditLog update = auditsFor("Expense", "UPDATE").get(0);
		assertThat(update.getOrganisationId()).isNull();
		assertThat(update.getBeforeValue()).contains("amountExclGst").contains("1000").doesNotContain("vendor");
		assertThat(update.getAfterValue()).contains("amountExclGst").contains("1500.46").doesNotContain("vendor");
		assertThat(TenantContext.getOrganisationId()).isEqualTo(77L);

		finance.deleteExpense(created.getId(), updated.getVersion());
		assertThat(expenseRepository.findById(created.getId())).isEmpty();
		AuditLog delete = auditsFor("Expense", "DELETE").get(0);
		assertThat(delete.getBeforeValue()).contains("Vendor").contains("1500.46");
		assertThat(delete.getAfterValue()).isNull();
	}

	@Test
	void staleVersionIsRejectedOnUpdateAndDelete() {
		Expense created = finance.createExpense(command(aws, "2026-04-05", "1000", false, null));
		long stale = created.getVersion() + 1;

		assertThatThrownBy(() -> finance.updateExpense(created.getId(), command(aws, "2026-04-05", "2000", false, null), stale))
				.isInstanceOf(StaleUpdateException.class);
		assertThatThrownBy(() -> finance.deleteExpense(created.getId(), stale)).isInstanceOf(StaleUpdateException.class);
		assertThat(expenseRepository.findById(created.getId())).isPresent();
	}

	@Test
	void validationAndNotFoundUseTheRightExceptions() {
		assertThatThrownBy(() -> finance.createExpense(command(aws, "2026-04-05", "0", false, null))).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> finance.createExpense(command(aws, "2026-06-01", "10", false, null))).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> finance.summary("26-28")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> finance.deleteExpense(999999L, null)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void pastDatedSeriesAppearsOnceInDueRecurringAndDisappearsAfterRecord() {
		Expense first = finance.createExpense(command(aws, "2026-03-05", "1000", true, null));
		assertThat(first.getSeriesId()).isEqualTo(first.getId());

		List<FinanceService.DueRecurringExpense> due = finance.dueRecurring();
		assertThat(due).hasSize(1);
		assertThat(due.get(0).seriesId()).isEqualTo(first.getId());
		assertThat(due.get(0).expenseDate()).isEqualTo(LocalDate.of(2026, 4, 1));
		assertThat(due.get(0).amountExclGst()).isEqualByComparingTo("1000.00");

		finance.createExpense(command(aws, "2026-04-01", "1000", true, first.getSeriesId()));
		assertThat(finance.dueRecurring()).isEmpty();
	}

	@Test
	void stopRepeatingRemovesTheSeriesFromDueRecurring() {
		Expense first = finance.createExpense(command(aws, "2026-03-05", "1000", true, null));
		assertThat(finance.dueRecurring()).hasSize(1);

		finance.updateExpense(first.getId(), command(aws, "2026-03-05", "1000", false, null), first.getVersion());

		assertThat(finance.dueRecurring()).isEmpty();
	}

	@Test
	void stopRepeatingChangesOnlyTheFlagChecksTheVersionAndAudits() {
		Expense first = finance.createExpense(command(aws, "2026-03-05", "1000", true, null));

		assertThatThrownBy(() -> finance.stopRepeating(first.getId(), first.getVersion() + 5)).isInstanceOf(StaleUpdateException.class);

		Expense stopped = finance.stopRepeating(first.getId(), first.getVersion());

		assertThat(stopped.isRepeatsMonthly()).isFalse();
		assertThat(stopped.getExpenseDate()).isEqualTo(LocalDate.parse("2026-03-05"));
		assertThat(stopped.getAmountExclGst()).isEqualByComparingTo("1000");
		assertThat(finance.dueRecurring()).isEmpty();
		assertThat(auditsFor("Expense", "UPDATE")).hasSize(1);
	}

	@Test
	void summaryCountsOnlyPaidInvoicesUsesTaxableTotalAndSplitsFinancialYearsInKolkataTime() {
		Organisation org = organisationRepository.save(new Organisation("fin-" + UUID.randomUUID().toString().substring(0, 8), "Fin Trust", "fin"));
		Plan plan = planRepository.save(new Plan("P-" + UUID.randomUUID().toString().substring(0, 8), "Standard", new BigDecimal("100.00")));
		Subscription subscription = subscriptionRepository.save(new Subscription(org, plan, LocalDate.of(2026, 4, 1)));

		paidInvoice(org, subscription, PlatformInvoiceStatus.PAID, PlatformDocumentType.INVOICE, "1180.00", "1000.00", "2026-06-01T05:00:00Z");
		paidInvoice(org, subscription, PlatformInvoiceStatus.PAID, PlatformDocumentType.INVOICE, "500.00", null, "2026-07-01T05:00:00Z"); // legacy
		paidInvoice(org, subscription, PlatformInvoiceStatus.DRAFT, PlatformDocumentType.INVOICE, "9999.00", "9999.00", "2026-06-02T05:00:00Z");
		paidInvoice(org, subscription, PlatformInvoiceStatus.ISSUED, PlatformDocumentType.INVOICE, "9999.00", "9999.00", "2026-06-02T05:00:00Z");
		paidInvoice(org, subscription, PlatformInvoiceStatus.CANCELLED, PlatformDocumentType.INVOICE, "9999.00", "9999.00", "2026-06-02T05:00:00Z");
		paidInvoice(org, subscription, PlatformInvoiceStatus.PAID, PlatformDocumentType.CREDIT_NOTE, "300.00", "300.00", "2026-06-03T05:00:00Z");
		paidInvoice(org, subscription, PlatformInvoiceStatus.PAID, PlatformDocumentType.INVOICE, "236.00", "200.00", "2026-03-31T18:00:00Z"); // 23:30 IST, 31 Mar
		paidInvoice(org, subscription, PlatformInvoiceStatus.PAID, PlatformDocumentType.INVOICE, "59.00", "50.00", "2026-03-31T19:00:00Z"); // 00:30 IST, 1 Apr

		finance.createExpense(command(aws, "2026-04-05", "400", false, null));
		when(billingService.usageByOrganisation()).thenReturn(List.of(new OrganisationUsage(1L, 10, null), new OrganisationUsage(2L, 5, null)));

		FinanceSummary current = finance.summary("26-27");
		assertThat(current.income()).isEqualByComparingTo("1550.00"); // 1000 + legacy 500 + 50 (1 Apr IST)
		assertThat(current.totalSpent()).isEqualByComparingTo("400.00");
		assertThat(current.totalGstPaid()).isEqualByComparingTo("18.00");
		assertThat(current.profit()).isEqualByComparingTo("1150.00");
		assertThat(current.activeSchools()).isEqualTo(1);
		assertThat(current.activeStudents()).isEqualTo(15);
		assertThat(current.costPerStudent()).isEqualByComparingTo("26.67");

		FinanceSummary previous = finance.summary("25-26");
		assertThat(previous.income()).isEqualByComparingTo("200.00");
		assertThat(previous.costPerStudent()).isNotNull();
	}

	@Test
	void costPerStudentIsNullWithNoStudents() {
		finance.createExpense(command(aws, "2026-04-05", "400", false, null));
		assertThat(finance.summary("26-27").costPerStudent()).isNull();
	}

	@Test
	void summaryShowsBudgetSpentAndRemainingPerCategory() {
		finance.upsertBudgetLine("26-27", aws.getId(), new BigDecimal("1000"), null, null);
		finance.createExpense(command(aws, "2026-04-05", "400", false, null));

		FinanceService.CategorySummary row = finance.summary("26-27").categories().stream()
				.filter(c -> c.categoryId().equals(aws.getId())).findFirst().orElseThrow();
		assertThat(row.budget()).isEqualByComparingTo("1000.00");
		assertThat(row.spent()).isEqualByComparingTo("400.00");
		assertThat(row.remaining()).isEqualByComparingTo("600.00");
	}

	@Test
	void copyFromPreviousFyRefusesWhenTargetIsNotEmptyAndCopiesWhenEmpty() {
		finance.upsertBudgetLine("25-26", aws.getId(), new BigDecimal("100"), "n", null);
		finance.upsertBudgetLine("26-27", travel.getId(), new BigDecimal("50"), null, null);

		assertThatThrownBy(() -> finance.copyBudgetFromPreviousFy("26-27")).isInstanceOf(InvalidRequestException.class);
		assertThat(budgetLineRepository.findByFinancialYear("26-27")).hasSize(1);

		List<BudgetLine> copied = finance.copyBudgetFromPreviousFy("27-28");
		assertThat(copied).hasSize(1);
		assertThat(copied.get(0).getAmount()).isEqualByComparingTo("50.00");
		assertThat(copied.get(0).getFinancialYear()).isEqualTo("27-28");
	}

	@Test
	void budgetLineUpsertUpdatesInPlaceAndChecksVersion() {
		BudgetLine line = finance.upsertBudgetLine("26-27", aws.getId(), new BigDecimal("100"), null, null);
		BudgetLine again = finance.upsertBudgetLine("26-27", aws.getId(), new BigDecimal("150"), "up", line.getVersion());

		assertThat(again.getId()).isEqualTo(line.getId());
		assertThat(budgetLineRepository.findByFinancialYear("26-27")).hasSize(1);
		assertThatThrownBy(() -> finance.upsertBudgetLine("26-27", aws.getId(), new BigDecimal("200"), null, line.getVersion()))
				.isInstanceOf(StaleUpdateException.class);
	}

	@Test
	void deactivatedCategoryIsRejectedForNewExpensesButAllowedForExistingOnes() {
		Expense existing = finance.createExpense(command(aws, "2026-04-05", "100", false, null));
		ExpenseCategory deactivated = finance.deactivateCategory(aws.getId(), aws.getVersion());
		assertThat(deactivated.isActive()).isFalse();

		assertThatThrownBy(() -> finance.createExpense(command(aws, "2026-04-06", "100", false, null))).isInstanceOf(InvalidRequestException.class);
		finance.updateExpense(existing.getId(), command(travel, "2026-04-05", "100", false, null), existing.getVersion());
		Expense moved = expenseRepository.findById(existing.getId()).orElseThrow();
		assertThat(moved.getCategory().getId()).isEqualTo(travel.getId());

		// editing an expense that still uses the inactive category is fine
		Expense other = expenseRepository.save(new Expense(LocalDate.of(2026, 4, 7), deactivated, "V", new BigDecimal("5.00"), BigDecimal.ZERO.setScale(2),
				PaymentMode.CASH, null, null, false, null));
		assertThat(finance.updateExpense(other.getId(), command(deactivated, "2026-04-07", "6", false, null), other.getVersion()).getAmountExclGst())
				.isEqualByComparingTo("6.00");
	}

	private void paidInvoice(Organisation org, Subscription subscription, PlatformInvoiceStatus status, PlatformDocumentType type, String amount,
			String taxable, String paidAtIso) {
		PlatformInvoice invoice = PlatformInvoice.newDraft(org, subscription, LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31), 0,
				LocalDate.of(2026, 4, 25));
		ReflectionTestUtils.setField(invoice, "amount", new BigDecimal(amount));
		ReflectionTestUtils.setField(invoice, "taxableTotal", taxable == null ? null : new BigDecimal(taxable));
		ReflectionTestUtils.setField(invoice, "status", status);
		ReflectionTestUtils.setField(invoice, "documentType", type);
		ReflectionTestUtils.setField(invoice, "paidAt", Instant.parse(paidAtIso));
		invoiceRepository.save(invoice);
	}
}
