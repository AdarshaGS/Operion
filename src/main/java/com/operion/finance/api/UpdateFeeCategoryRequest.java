package com.operion.finance.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The editable parts of a fee category. Its code and type are fixed once created: imports and transport rely on them. */
public record UpdateFeeCategoryRequest(@NotBlank @Size(max = 100) String name, @Size(max = 500) String description,
		@NotNull Boolean requiredAtAdmission) {
}
