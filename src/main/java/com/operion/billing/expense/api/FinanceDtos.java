package com.operion.billing.expense.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.billing.expense.BudgetLine;
import com.operion.billing.expense.CostType;
import com.operion.billing.expense.Expense;
import com.operion.billing.expense.ExpenseCategory;
import com.operion.billing.expense.FinanceService.DueRecurringExpense;
import com.operion.billing.expense.FinanceService.ExpenseCommand;
import com.operion.billing.expense.FinanceService.FinanceSummary;
import com.operion.billing.expense.PaymentMode;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/** Request and response records of {@link FinanceController}. Field names match web/src/platform/api/finance.ts. */
public final class FinanceDtos {

	private FinanceDtos() {
	}

	private static final String MAX = "10000000";

	// ---- categories ----

	public record CategoryCreateRequest(@NotBlank @Size(max = 100) String name, @NotNull CostType costType, @NotNull Integer sortOrder) {
	}

	public record CategoryUpdateRequest(@NotBlank @Size(max = 100) String name, @NotNull CostType costType, @NotNull Integer sortOrder,
			@NotNull Boolean active, @NotNull Long version) {
	}

	public record CategoryResponse(Long id, String name, CostType costType, int sortOrder, boolean active, Long version) {
		static CategoryResponse from(ExpenseCategory c) {
			return new CategoryResponse(c.getId(), c.getName(), c.getCostType(), c.getSortOrder(), c.isActive(), c.getVersion());
		}
	}

	// ---- expenses ----

	public record ExpenseRequest(@NotNull LocalDate expenseDate, @NotNull Long categoryId, @NotBlank @Size(max = 150) String vendor,
			@NotNull @Positive @DecimalMax(MAX) BigDecimal amountExclGst, @NotNull @PositiveOrZero @DecimalMax(MAX) BigDecimal gstPaid,
			@NotNull PaymentMode paymentMode, @Size(max = 100) String reference, @Size(max = 1000) String note, boolean repeatsMonthly,
			Long seriesId) {
		ExpenseCommand toCommand() {
			return new ExpenseCommand(expenseDate, categoryId, vendor, amountExclGst, gstPaid, paymentMode, reference, note, repeatsMonthly,
					seriesId);
		}
	}

	public record ExpenseUpdateRequest(@NotNull LocalDate expenseDate, @NotNull Long categoryId, @NotBlank @Size(max = 150) String vendor,
			@NotNull @Positive @DecimalMax(MAX) BigDecimal amountExclGst, @NotNull @PositiveOrZero @DecimalMax(MAX) BigDecimal gstPaid,
			@NotNull PaymentMode paymentMode, @Size(max = 100) String reference, @Size(max = 1000) String note, boolean repeatsMonthly,
			@NotNull Long version) {
		ExpenseCommand toCommand() {
			return new ExpenseCommand(expenseDate, categoryId, vendor, amountExclGst, gstPaid, paymentMode, reference, note, repeatsMonthly, null);
		}
	}

	public record StopRepeatingRequest(@NotNull Long version) {
	}

	public record ExpenseResponse(Long id, LocalDate expenseDate, Long categoryId, String categoryName, CostType costType, String vendor,
			BigDecimal amountExclGst, BigDecimal gstPaid, PaymentMode paymentMode, String reference, String note, boolean repeatsMonthly,
			Long seriesId, Long version) {
		static ExpenseResponse from(Expense e) {
			ExpenseCategory c = e.getCategory();
			return new ExpenseResponse(e.getId(), e.getExpenseDate(), c.getId(), c.getName(), c.getCostType(), e.getVendor(), e.getAmountExclGst(),
					e.getGstPaid(), e.getPaymentMode(), e.getReference(), e.getNote(), e.isRepeatsMonthly(), e.getSeriesId(), e.getVersion());
		}

		/** id and version are the series' latest expense (used to stop the series); the date is the 1st of the current month. */
		static ExpenseResponse from(DueRecurringExpense d, ExpenseCategory category) {
			return new ExpenseResponse(d.lastExpenseId(), d.expenseDate(), d.categoryId(), d.categoryName(), category.getCostType(), d.vendor(),
					d.amountExclGst(), d.gstPaid(), d.paymentMode(), d.reference(), d.note(), true, d.seriesId(), d.lastExpenseVersion());
		}
	}

	// ---- budget ----

	public record BudgetLineRequest(@NotNull @PositiveOrZero @DecimalMax(MAX) BigDecimal amount, @Size(max = 500) String notes, Long version) {
	}

	public record BudgetLineResponse(Long categoryId, String name, CostType costType, BigDecimal amount, String notes, Long version) {
		static BudgetLineResponse from(BudgetLine l) {
			ExpenseCategory c = l.getCategory();
			return new BudgetLineResponse(c.getId(), c.getName(), c.getCostType(), l.getAmount(), l.getNotes(), l.getVersion());
		}
	}

	// ---- summary ----

	public record SummaryCategory(Long categoryId, String name, CostType costType, BigDecimal budget, BigDecimal spent, BigDecimal remaining) {
	}

	public record FinanceSummaryResponse(String financialYear, List<SummaryCategory> categories, BigDecimal totalBudget, BigDecimal totalSpent,
			BigDecimal gstPaid, BigDecimal income, BigDecimal profit, int activeSchools, int activeStudents, BigDecimal costPerStudent) {
		static FinanceSummaryResponse from(FinanceSummary s) {
			List<SummaryCategory> rows = s.categories().stream()
					.map(c -> new SummaryCategory(c.categoryId(), c.name(), c.costType(), c.budget(), c.spent(), c.remaining())).toList();
			return new FinanceSummaryResponse(s.financialYear(), rows, s.totalBudget(), s.totalSpent(), s.totalGstPaid(), s.income(), s.profit(),
					s.activeSchools(), s.activeStudents(), s.costPerStudent());
		}
	}
}
