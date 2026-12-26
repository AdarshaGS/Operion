package com.operion.finance.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.finance.FeeCategory;
import com.operion.finance.FeeCategoryRepository;
import com.operion.finance.FeeCategoryStatus;
import com.operion.finance.FeeService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/fees/categories")
@RequirePermission("FEE_VIEW")
public class FeeCategoryController {

	private final FeeService feeService;
	private final FeeCategoryRepository feeCategoryRepository;

	public FeeCategoryController(FeeService feeService, FeeCategoryRepository feeCategoryRepository) {
		this.feeService = feeService;
		this.feeCategoryRepository = feeCategoryRepository;
	}

	@PostMapping
	@RequirePermission("FEE_CATEGORY_MANAGE")
	public FeeCategoryResponse create(@Valid @RequestBody CreateFeeCategoryRequest request) {
		FeeCategory category = feeService.createCategory(request.code(), request.name(), request.description(), request.categoryType(),
				Boolean.TRUE.equals(request.requiredAtAdmission()));
		return FeeCategoryResponse.from(category);
	}

	@PutMapping("/{id}")
	@RequirePermission("FEE_CATEGORY_MANAGE")
	public FeeCategoryResponse update(@PathVariable Long id, @Valid @RequestBody UpdateFeeCategoryRequest request) {
		return FeeCategoryResponse.from(
				feeService.updateCategory(findCategory(id), request.name(), request.description(), request.requiredAtAdmission()));
	}

	/** Refused (409) while any class has a fee in this category. */
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@RequirePermission("FEE_CATEGORY_MANAGE")
	public void delete(@PathVariable Long id) {
		feeService.deleteCategory(findCategory(id));
	}

	/** Narrow update: flips whether the category's first instalment is charged at enrolment. */
	@PutMapping("/{id}/admission")
	@RequirePermission("FEE_CATEGORY_MANAGE")
	public FeeCategoryResponse updateAdmission(@PathVariable Long id, @Valid @RequestBody UpdateFeeCategoryAdmissionRequest request) {
		return FeeCategoryResponse.from(feeService.setCategoryRequiredAtAdmission(findCategory(id), request.requiredAtAdmission()));
	}

	private FeeCategory findCategory(Long id) {
		return feeCategoryRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No fee category with id " + id));
	}

	@GetMapping
	public List<FeeCategoryResponse> list() {
		return feeCategoryRepository.findByStatus(FeeCategoryStatus.ACTIVE).stream().map(FeeCategoryResponse::from).toList();
	}
}
