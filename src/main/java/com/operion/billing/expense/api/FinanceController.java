package com.operion.billing.expense.api;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.billing.expense.ExpenseCategory;
import com.operion.billing.expense.FinanceService;
import com.operion.billing.expense.api.FinanceDtos.BudgetLineRequest;
import com.operion.billing.expense.api.FinanceDtos.BudgetLineResponse;
import com.operion.billing.expense.api.FinanceDtos.CategoryCreateRequest;
import com.operion.billing.expense.api.FinanceDtos.CategoryResponse;
import com.operion.billing.expense.api.FinanceDtos.CategoryUpdateRequest;
import com.operion.billing.expense.api.FinanceDtos.ExpenseRequest;
import com.operion.billing.expense.api.FinanceDtos.ExpenseResponse;
import com.operion.billing.expense.api.FinanceDtos.ExpenseUpdateRequest;
import com.operion.billing.expense.api.FinanceDtos.FinanceSummaryResponse;
import com.operion.billing.expense.api.FinanceDtos.StopRepeatingRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The operator's expenses, yearly budget and budget-vs-actual summary. Auth is the platform JWT interceptor on /api/v1/platform/**. */
@RestController
@RequestMapping("/api/v1/platform/finance")
public class FinanceController {

	private final FinanceService finance;

	public FinanceController(FinanceService finance) {
		this.finance = finance;
	}

	// ---- categories ----

	@GetMapping("/categories")
	public List<CategoryResponse> categories() {
		return finance.listCategories().stream().map(CategoryResponse::from).toList();
	}

	@PostMapping("/categories")
	public CategoryResponse createCategory(@Valid @RequestBody CategoryCreateRequest request) {
		return CategoryResponse.from(finance.createCategory(request.name(), request.costType(), request.sortOrder()));
	}

	@PutMapping("/categories/{id}")
	public CategoryResponse updateCategory(@PathVariable Long id, @Valid @RequestBody CategoryUpdateRequest request) {
		return CategoryResponse.from(
				finance.updateCategory(id, request.name(), request.costType(), request.sortOrder(), request.active(), request.version()));
	}

	// ---- expenses ----

	@GetMapping("/expenses")
	public List<ExpenseResponse> expenses(@RequestParam String fy, @RequestParam(required = false) Long categoryId) {
		return finance.listExpenses(fy, categoryId).stream().map(ExpenseResponse::from).toList();
	}

	@PostMapping("/expenses")
	public ExpenseResponse createExpense(@Valid @RequestBody ExpenseRequest request) {
		return ExpenseResponse.from(finance.createExpense(request.toCommand()));
	}

	@PutMapping("/expenses/{id}")
	public ExpenseResponse updateExpense(@PathVariable Long id, @Valid @RequestBody ExpenseUpdateRequest request) {
		return ExpenseResponse.from(finance.updateExpense(id, request.toCommand(), request.version()));
	}

	/** Ends a monthly series without touching the expense's date or amount. */
	@PostMapping("/expenses/{id}/stop-repeating")
	public ExpenseResponse stopRepeating(@PathVariable Long id, @Valid @RequestBody StopRepeatingRequest request) {
		return ExpenseResponse.from(finance.stopRepeating(id, request.version()));
	}

	@DeleteMapping("/expenses/{id}")
	public void deleteExpense(@PathVariable Long id, @RequestParam Long version) {
		finance.deleteExpense(id, version);
	}

	@GetMapping("/expenses/due-recurring")
	public List<ExpenseResponse> dueRecurring() {
		Map<Long, ExpenseCategory> categories = finance.listCategories().stream().collect(Collectors.toMap(ExpenseCategory::getId, Function.identity()));
		return finance.dueRecurring().stream().map(d -> ExpenseResponse.from(d, categories.get(d.categoryId()))).toList();
	}

	// ---- budget ----

	@GetMapping("/budget")
	public List<BudgetLineResponse> budget(@RequestParam String fy) {
		return finance.listBudget(fy).stream().map(BudgetLineResponse::from).toList();
	}

	@PutMapping("/budget/{fy}/lines/{categoryId}")
	public BudgetLineResponse upsertBudgetLine(@PathVariable String fy, @PathVariable Long categoryId, @Valid @RequestBody BudgetLineRequest request) {
		return BudgetLineResponse.from(finance.upsertBudgetLine(fy, categoryId, request.amount(), request.notes(), request.version()));
	}

	@DeleteMapping("/budget/{fy}/lines/{categoryId}")
	public void deleteBudgetLine(@PathVariable String fy, @PathVariable Long categoryId, @RequestParam Long version) {
		finance.deleteBudgetLine(fy, categoryId, version);
	}

	@PostMapping("/budget/{fy}/copy-from-previous")
	public List<BudgetLineResponse> copyFromPrevious(@PathVariable String fy) {
		return finance.copyBudgetFromPreviousFy(fy).stream().map(BudgetLineResponse::from).toList();
	}

	// ---- summary ----

	@GetMapping("/summary")
	public FinanceSummaryResponse summary(@RequestParam String fy) {
		return FinanceSummaryResponse.from(finance.summary(fy));
	}
}
