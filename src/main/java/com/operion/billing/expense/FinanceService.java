package com.operion.billing.expense;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import com.operion.audit.AuditLogService;
import com.operion.billing.BillingService;
import com.operion.billing.PlatformDocumentType;
import com.operion.billing.PlatformInvoice;
import com.operion.billing.PlatformInvoiceRepository;
import com.operion.billing.PlatformInvoiceStatus;
import com.operion.billing.SubscriptionRepository;
import com.operion.billing.SubscriptionStatus;
import com.operion.common.InvalidRequestException;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.common.persistence.PlatformTransactional;
import org.springframework.stereotype.Service;

/**
 * The operator's own finances: expense categories, expenses (ex-GST, with GST paid held separately), the yearly budget and the
 * budget-vs-actual summary. Everything here is operator-owned and platform-wide (no organisation). Budgets and "spent" exclude GST.
 */
@Service
public class FinanceService {

	static final String ENTITY_CATEGORY = "ExpenseCategory";
	static final String ENTITY_EXPENSE = "Expense";
	static final String ENTITY_BUDGET_LINE = "BudgetLine";

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final Pattern FY = Pattern.compile("^\\d{2}-\\d{2}$");
	private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000");
	private static final int MAX_FUTURE_DAYS = 31;

	/** Input for creating or editing an expense. {@code seriesId} is only used on create (recording a due recurring expense). */
	public record ExpenseCommand(LocalDate expenseDate, Long categoryId, String vendor, BigDecimal amountExclGst, BigDecimal gstPaid,
			PaymentMode paymentMode, String reference, String note, boolean repeatsMonthly, Long seriesId) {
	}

	/** A prefilled draft for the next occurrence of a monthly series; nothing is created until the admin records it. */
	public record DueRecurringExpense(Long seriesId, Long lastExpenseId, Long lastExpenseVersion, LocalDate expenseDate, Long categoryId,
			String categoryName, String vendor, BigDecimal amountExclGst, BigDecimal gstPaid, PaymentMode paymentMode, String reference,
			String note) {
	}

	public record CategorySummary(Long categoryId, String name, CostType costType, boolean active, BigDecimal budget, BigDecimal spent,
			BigDecimal remaining, BigDecimal gstPaid) {
	}

	public record FinanceSummary(String financialYear, LocalDate fromDate, LocalDate toDate, List<CategorySummary> categories,
			BigDecimal totalBudget, BigDecimal totalSpent, BigDecimal totalGstPaid, BigDecimal income, BigDecimal profit, int activeSchools,
			int activeStudents, BigDecimal costPerStudent) {
	}

	private final ExpenseCategoryRepository categoryRepository;
	private final ExpenseRepository expenseRepository;
	private final BudgetLineRepository budgetLineRepository;
	private final PlatformInvoiceRepository invoiceRepository;
	private final SubscriptionRepository subscriptionRepository;
	private final BillingService billingService;
	private final AuditLogService auditLogService;
	private final Clock clock;

	public FinanceService(ExpenseCategoryRepository categoryRepository, ExpenseRepository expenseRepository,
			BudgetLineRepository budgetLineRepository, PlatformInvoiceRepository invoiceRepository,
			SubscriptionRepository subscriptionRepository, BillingService billingService, AuditLogService auditLogService, Clock clock) {
		this.categoryRepository = categoryRepository;
		this.expenseRepository = expenseRepository;
		this.budgetLineRepository = budgetLineRepository;
		this.invoiceRepository = invoiceRepository;
		this.subscriptionRepository = subscriptionRepository;
		this.billingService = billingService;
		this.auditLogService = auditLogService;
		this.clock = clock;
	}

	// ---- categories -------------------------------------------------------------------------------------------------

	@PlatformTransactional(readOnly = true)
	public List<ExpenseCategory> listCategories() {
		return categoryRepository.findAllByOrderBySortOrderAscIdAsc();
	}

	@PlatformTransactional
	public ExpenseCategory createCategory(String name, CostType costType, int sortOrder) {
		String cleanName = requireName(name);
		if (costType == null) {
			throw new InvalidRequestException("Cost type is required");
		}
		if (categoryRepository.existsByNameIgnoreCase(cleanName)) {
			throw new InvalidRequestException("A category named '" + cleanName + "' already exists");
		}
		ExpenseCategory saved = categoryRepository.save(new ExpenseCategory(cleanName, costType, sortOrder));
		audit(ENTITY_CATEGORY, saved.getId(), "CREATE", null, snapshot(saved));
		return saved;
	}

	@PlatformTransactional
	public ExpenseCategory updateCategory(Long id, String name, CostType costType, int sortOrder, boolean active, Long version) {
		ExpenseCategory category = requireCategory(id);
		checkVersion(version, category.getVersion(), "category");
		String cleanName = requireName(name);
		if (costType == null) {
			throw new InvalidRequestException("Cost type is required");
		}
		if (categoryRepository.existsByNameIgnoreCaseAndIdNot(cleanName, id)) {
			throw new InvalidRequestException("A category named '" + cleanName + "' already exists");
		}
		Map<String, Object> before = snapshot(category);
		category.update(cleanName, costType, sortOrder, active);
		ExpenseCategory saved = categoryRepository.saveAndFlush(category);
		auditDiff(ENTITY_CATEGORY, saved.getId(), "UPDATE", before, snapshot(saved));
		return saved;
	}

	/** "Delete" a category: a hard delete would break the expense and budget foreign keys, so it is deactivated. */
	@PlatformTransactional
	public ExpenseCategory deactivateCategory(Long id, Long version) {
		ExpenseCategory category = requireCategory(id);
		return updateCategory(id, category.getName(), category.getCostType(), category.getSortOrder(), false, version);
	}

	// ---- expenses ---------------------------------------------------------------------------------------------------

	@PlatformTransactional(readOnly = true)
	public List<Expense> listExpenses(String fy, Long categoryId) {
		LocalDate[] range = fyRange(fy);
		List<Expense> expenses = expenseRepository.findByExpenseDateBetweenOrderByExpenseDateDesc(range[0], range[1]);
		if (categoryId == null) {
			return expenses;
		}
		return expenses.stream().filter(e -> e.getCategory().getId().equals(categoryId)).toList();
	}

	@PlatformTransactional
	public Expense createExpense(ExpenseCommand command) {
		ExpenseCategory category = requireCategory(command.categoryId());
		if (!category.isActive()) {
			throw new InvalidRequestException("Category '" + category.getName() + "' is inactive; pick an active category");
		}
		Validated v = validateExpense(command);
		Long seriesId = command.seriesId();
		if (seriesId != null && !expenseRepository.existsBySeriesId(seriesId)) {
			throw new InvalidRequestException("Unknown recurring series " + seriesId);
		}
		Expense expense = new Expense(command.expenseDate(), category, v.vendor, v.amount, v.gst, command.paymentMode(), v.reference, v.note,
				command.repeatsMonthly(), seriesId);
		Expense saved = expenseRepository.saveAndFlush(expense);
		if (saved.isRepeatsMonthly() && saved.getSeriesId() == null) {
			saved.assignSeries(saved.getId());
			saved = expenseRepository.saveAndFlush(saved);
		}
		audit(ENTITY_EXPENSE, saved.getId(), "CREATE", null, snapshot(saved));
		return saved;
	}

	@PlatformTransactional
	public Expense updateExpense(Long id, ExpenseCommand command, Long version) {
		Expense expense = requireExpense(id);
		checkVersion(version, expense.getVersion(), "expense");
		ExpenseCategory category = requireCategory(command.categoryId());
		if (!category.isActive() && !category.getId().equals(expense.getCategory().getId())) {
			throw new InvalidRequestException("Category '" + category.getName() + "' is inactive; pick an active category");
		}
		Validated v = validateExpense(command);
		Map<String, Object> before = snapshot(expense);
		expense.update(command.expenseDate(), category, v.vendor, v.amount, v.gst, command.paymentMode(), v.reference, v.note,
				command.repeatsMonthly());
		if (expense.isRepeatsMonthly() && expense.getSeriesId() == null) {
			expense.assignSeries(expense.getId());
		}
		Expense saved = expenseRepository.saveAndFlush(expense);
		auditDiff(ENTITY_EXPENSE, saved.getId(), "UPDATE", before, snapshot(saved));
		return saved;
	}

	/** Ends a monthly series: only repeats_monthly changes (date, amount and the rest stay as they are). */
	@PlatformTransactional
	public Expense stopRepeating(Long id, Long version) {
		Expense expense = requireExpense(id);
		checkVersion(version, expense.getVersion(), "expense");
		Map<String, Object> before = snapshot(expense);
		expense.update(expense.getExpenseDate(), expense.getCategory(), expense.getVendor(), expense.getAmountExclGst(), expense.getGstPaid(),
				expense.getPaymentMode(), expense.getReference(), expense.getNote(), false);
		Expense saved = expenseRepository.saveAndFlush(expense);
		auditDiff(ENTITY_EXPENSE, saved.getId(), "UPDATE", before, snapshot(saved));
		return saved;
	}

	/** Hard delete; the audit row keeps the before-value. */
	@PlatformTransactional
	public void deleteExpense(Long id, Long version) {
		Expense expense = requireExpense(id);
		checkVersion(version, expense.getVersion(), "expense");
		Map<String, Object> before = snapshot(expense);
		expenseRepository.delete(expense);
		expenseRepository.flush();
		audit(ENTITY_EXPENSE, id, "DELETE", before, null);
	}

	/**
	 * For each monthly series whose latest expense still repeats and is dated before the current (Kolkata) month, a draft for the 1st
	 * of the current month. Only the current month is offered (no back-fill); nothing is created here.
	 */
	@PlatformTransactional(readOnly = true)
	public List<DueRecurringExpense> dueRecurring() {
		LocalDate firstOfThisMonth = today().withDayOfMonth(1);
		List<DueRecurringExpense> due = new ArrayList<>();
		for (Expense latest : expenseRepository.findLatestPerSeries()) {
			if (latest.isRepeatsMonthly() && latest.getExpenseDate().withDayOfMonth(1).isBefore(firstOfThisMonth)) {
				due.add(new DueRecurringExpense(latest.getSeriesId(), latest.getId(), latest.getVersion(), firstOfThisMonth,
						latest.getCategory().getId(), latest.getCategory().getName(), latest.getVendor(), latest.getAmountExclGst(),
						latest.getGstPaid(), latest.getPaymentMode(), latest.getReference(), latest.getNote()));
			}
		}
		return due;
	}

	// ---- budget -----------------------------------------------------------------------------------------------------

	@PlatformTransactional(readOnly = true)
	public List<BudgetLine> listBudget(String fy) {
		requireFy(fy);
		return budgetLineRepository.findByFinancialYear(fy).stream()
				.sorted((a, b) -> {
					int bySort = Integer.compare(a.getCategory().getSortOrder(), b.getCategory().getSortOrder());
					return bySort != 0 ? bySort : Long.compare(a.getCategory().getId(), b.getCategory().getId());
				}).toList();
	}

	/** Creates the line for (fy, category) or updates it. {@code version} is checked when updating an existing line. */
	@PlatformTransactional
	public BudgetLine upsertBudgetLine(String fy, Long categoryId, BigDecimal amount, String notes, Long version) {
		requireFy(fy);
		BigDecimal money = requireBudgetAmount(amount);
		String cleanNotes = clean(notes, 500, "Notes");
		ExpenseCategory category = requireCategory(categoryId);
		BudgetLine existing = budgetLineRepository.findByFinancialYearAndCategoryId(fy, categoryId).orElse(null);
		if (existing == null) {
			if (!category.isActive()) {
				throw new InvalidRequestException("Category '" + category.getName() + "' is inactive; pick an active category");
			}
			BudgetLine saved = budgetLineRepository.saveAndFlush(new BudgetLine(fy, category, money, cleanNotes));
			audit(ENTITY_BUDGET_LINE, saved.getId(), "CREATE", null, snapshot(saved));
			return saved;
		}
		checkVersion(version, existing.getVersion(), "budget line");
		Map<String, Object> before = snapshot(existing);
		existing.update(money, cleanNotes);
		BudgetLine saved = budgetLineRepository.saveAndFlush(existing);
		auditDiff(ENTITY_BUDGET_LINE, saved.getId(), "UPDATE", before, snapshot(saved));
		return saved;
	}

	@PlatformTransactional
	public void deleteBudgetLine(Long id, Long version) {
		BudgetLine line = budgetLineRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No budget line with id " + id));
		checkVersion(version, line.getVersion(), "budget line");
		Map<String, Object> before = snapshot(line);
		budgetLineRepository.delete(line);
		budgetLineRepository.flush();
		audit(ENTITY_BUDGET_LINE, id, "DELETE", before, null);
	}

	/** Deletes the line for (fy, category); 404 when there is none. */
	@PlatformTransactional
	public void deleteBudgetLine(String fy, Long categoryId, Long version) {
		requireFy(fy);
		BudgetLine line = budgetLineRepository.findByFinancialYearAndCategoryId(fy, categoryId)
				.orElseThrow(() -> new IllegalArgumentException("No budget line for " + fy + " and category " + categoryId));
		deleteBudgetLine(line.getId(), version);
	}

	/** Copies last year's lines into an empty target year. Refuses if the target already has lines. */
	@PlatformTransactional
	public List<BudgetLine> copyBudgetFromPreviousFy(String fy) {
		requireFy(fy);
		if (budgetLineRepository.existsByFinancialYear(fy)) {
			throw new InvalidRequestException("Budget for " + fy + " already has lines; edit them instead of copying");
		}
		int startYear = Integer.parseInt(fy.substring(0, 2));
		String previous = String.format("%02d-%02d", Math.floorMod(startYear - 1, 100), startYear);
		List<BudgetLine> source = budgetLineRepository.findByFinancialYear(previous);
		if (source.isEmpty()) {
			throw new InvalidRequestException("Budget for " + previous + " has no lines to copy");
		}
		List<BudgetLine> copies = new ArrayList<>();
		for (BudgetLine line : source) {
			BudgetLine saved = budgetLineRepository.save(new BudgetLine(fy, line.getCategory(), line.getAmount(), line.getNotes()));
			copies.add(saved);
		}
		budgetLineRepository.flush();
		for (BudgetLine saved : copies) {
			audit(ENTITY_BUDGET_LINE, saved.getId(), "CREATE", null, snapshot(saved));
		}
		return copies;
	}

	// ---- summary ----------------------------------------------------------------------------------------------------

	@PlatformTransactional(readOnly = true)
	public FinanceSummary summary(String fy) {
		LocalDate[] range = fyRange(fy);
		List<Expense> expenses = expenseRepository.findByExpenseDateBetweenOrderByExpenseDateDesc(range[0], range[1]);
		Map<Long, BigDecimal> spentBy = new LinkedHashMap<>();
		Map<Long, BigDecimal> gstBy = new LinkedHashMap<>();
		for (Expense e : expenses) {
			spentBy.merge(e.getCategory().getId(), e.getAmountExclGst(), BigDecimal::add);
			gstBy.merge(e.getCategory().getId(), e.getGstPaid(), BigDecimal::add);
		}
		Map<Long, BigDecimal> budgetBy = budgetLineRepository.findByFinancialYear(fy).stream()
				.collect(Collectors.toMap(l -> l.getCategory().getId(), BudgetLine::getAmount));

		List<CategorySummary> rows = new ArrayList<>();
		for (ExpenseCategory c : categoryRepository.findAllByOrderBySortOrderAscIdAsc()) {
			BigDecimal budget = budgetBy.getOrDefault(c.getId(), money(BigDecimal.ZERO));
			BigDecimal spent = spentBy.getOrDefault(c.getId(), money(BigDecimal.ZERO));
			boolean used = budgetBy.containsKey(c.getId()) || spentBy.containsKey(c.getId());
			if (c.isActive() || used) {
				rows.add(new CategorySummary(c.getId(), c.getName(), c.getCostType(), c.isActive(), budget, spent, budget.subtract(spent),
						gstBy.getOrDefault(c.getId(), money(BigDecimal.ZERO))));
			}
		}
		BigDecimal totalBudget = sum(rows, CategorySummary::budget);
		BigDecimal totalSpent = sum(rows, CategorySummary::spent);
		BigDecimal totalGst = sum(rows, CategorySummary::gstPaid);

		Instant from = range[0].atStartOfDay(IST).toInstant();
		Instant to = range[1].plusDays(1).atStartOfDay(IST).toInstant();
		BigDecimal income = money(BigDecimal.ZERO);
		for (PlatformInvoice invoice : invoiceRepository.findByDocumentTypeAndStatusAndPaidAtGreaterThanEqualAndPaidAtLessThan(
				PlatformDocumentType.INVOICE, PlatformInvoiceStatus.PAID, from, to)) {
			income = income.add(invoice.getTaxableTotal() != null ? invoice.getTaxableTotal() : invoice.getAmount());
		}
		income = money(income);

		int activeSchools = subscriptionRepository.findByStatus(SubscriptionStatus.ACTIVE).size();
		int activeStudents = billingService.usageByOrganisation().stream().mapToInt(BillingService.OrganisationUsage::activeStudentCount).sum();
		BigDecimal costPerStudent = activeStudents == 0 ? null : totalSpent.divide(BigDecimal.valueOf(activeStudents), 2, RoundingMode.HALF_UP);
		return new FinanceSummary(fy, range[0], range[1], rows, totalBudget, totalSpent, totalGst, income, money(income.subtract(totalSpent)),
				activeSchools, activeStudents, costPerStudent);
	}

	// ---- validation and helpers -------------------------------------------------------------------------------------

	private record Validated(String vendor, BigDecimal amount, BigDecimal gst, String reference, String note) {
	}

	private Validated validateExpense(ExpenseCommand c) {
		if (c.expenseDate() == null) {
			throw new InvalidRequestException("Expense date is required");
		}
		if (c.expenseDate().isAfter(today().plusDays(MAX_FUTURE_DAYS))) {
			throw new InvalidRequestException("Expense date cannot be more than " + MAX_FUTURE_DAYS + " days in the future");
		}
		if (c.vendor() == null || c.vendor().isBlank()) {
			throw new InvalidRequestException("Vendor is required");
		}
		if (c.paymentMode() == null) {
			throw new InvalidRequestException("Payment mode is required");
		}
		if (c.amountExclGst() == null) {
			throw new InvalidRequestException("Amount is required");
		}
		BigDecimal amount = money(c.amountExclGst());
		if (amount.signum() <= 0 || amount.compareTo(MAX_AMOUNT) > 0) {
			throw new InvalidRequestException("Amount must be greater than 0 and at most 1,00,00,000");
		}
		BigDecimal gst = money(c.gstPaid() == null ? BigDecimal.ZERO : c.gstPaid());
		if (gst.signum() < 0 || gst.compareTo(MAX_AMOUNT) > 0) {
			throw new InvalidRequestException("GST paid cannot be negative or above 1,00,00,000");
		}
		return new Validated(clean(c.vendor(), 150, "Vendor"), amount, gst, clean(c.reference(), 100, "Reference"), clean(c.note(), 1000, "Note"));
	}

	private BigDecimal requireBudgetAmount(BigDecimal amount) {
		if (amount == null) {
			throw new InvalidRequestException("Amount is required");
		}
		BigDecimal money = money(amount);
		if (money.signum() < 0 || money.compareTo(MAX_AMOUNT) > 0) {
			throw new InvalidRequestException("Budget amount must be between 0 and 1,00,00,000");
		}
		return money;
	}

	private static String requireName(String name) {
		if (name == null || name.isBlank()) {
			throw new InvalidRequestException("Name is required");
		}
		return clean(name, 100, "Name");
	}

	/** Trims; blank becomes null; rejects values longer than the column. */
	private static String clean(String value, int max, String label) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String trimmed = value.trim();
		if (trimmed.length() > max) {
			throw new InvalidRequestException(label + " must be at most " + max + " characters");
		}
		return trimmed;
	}

	private static void requireFy(String fy) {
		if (fy == null || !FY.matcher(fy).matches()) {
			throw new InvalidRequestException("Financial year must look like 26-27");
		}
		int start = Integer.parseInt(fy.substring(0, 2));
		int end = Integer.parseInt(fy.substring(3, 5));
		if (end != (start + 1) % 100) {
			throw new InvalidRequestException("Financial year must look like 26-27 (second part is the first plus one)");
		}
	}

	/** [1 April, 31 March] of the financial year. */
	private static LocalDate[] fyRange(String fy) {
		requireFy(fy);
		int startYear = 2000 + Integer.parseInt(fy.substring(0, 2));
		return new LocalDate[] { LocalDate.of(startYear, 4, 1), LocalDate.of(startYear + 1, 3, 31) };
	}

	private static void checkVersion(Long requested, Long current, String what) {
		if (requested != null && !requested.equals(current)) {
			throw new StaleUpdateException("The " + what + " was changed by someone else - reload and try again");
		}
	}

	private ExpenseCategory requireCategory(Long id) {
		if (id == null) {
			throw new InvalidRequestException("Category is required");
		}
		return categoryRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No category with id " + id));
	}

	private Expense requireExpense(Long id) {
		return expenseRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No expense with id " + id));
	}

	private LocalDate today() {
		return LocalDate.now(clock);
	}

	private static BigDecimal money(BigDecimal value) {
		return value.setScale(2, RoundingMode.HALF_UP);
	}

	private static BigDecimal sum(List<CategorySummary> rows, Function<CategorySummary, BigDecimal> f) {
		return money(rows.stream().map(f).reduce(BigDecimal.ZERO, BigDecimal::add));
	}

	private static Map<String, Object> snapshot(ExpenseCategory c) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("name", c.getName());
		m.put("costType", c.getCostType());
		m.put("sortOrder", c.getSortOrder());
		m.put("active", c.isActive());
		return m;
	}

	private static Map<String, Object> snapshot(Expense e) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("expenseDate", e.getExpenseDate());
		m.put("categoryId", e.getCategory().getId());
		m.put("vendor", e.getVendor());
		m.put("amountExclGst", e.getAmountExclGst());
		m.put("gstPaid", e.getGstPaid());
		m.put("paymentMode", e.getPaymentMode());
		m.put("reference", e.getReference());
		m.put("note", e.getNote());
		m.put("repeatsMonthly", e.isRepeatsMonthly());
		m.put("seriesId", e.getSeriesId());
		return m;
	}

	private static Map<String, Object> snapshot(BudgetLine l) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("financialYear", l.getFinancialYear());
		m.put("categoryId", l.getCategory().getId());
		m.put("amount", l.getAmount());
		m.put("notes", l.getNotes());
		return m;
	}

	/** Audits only the fields that changed (before and after hold the same keys). */
	private void auditDiff(String entityType, Long id, String action, Map<String, Object> before, Map<String, Object> after) {
		Map<String, Object> changedBefore = new LinkedHashMap<>();
		Map<String, Object> changedAfter = new LinkedHashMap<>();
		after.forEach((key, value) -> {
			Object old = before.get(key);
			if (!Objects.equals(old, value)) {
				changedBefore.put(key, old);
				changedAfter.put(key, value);
			}
		});
		audit(entityType, id, action, changedBefore, changedAfter);
	}

	/** Operator-owned rows audit with organisation null, whatever tenant the thread last carried. */
	private void audit(String entityType, Long id, String action, Object before, Object after) {
		Long previousOrganisationId = TenantContext.getOrganisationId();
		Long previousActorId = TenantContext.getActorId();
		try {
			TenantContext.set(null, previousActorId);
			auditLogService.record(entityType, id, action, before, after);
		} finally {
			TenantContext.set(previousOrganisationId, previousActorId);
		}
	}
}
