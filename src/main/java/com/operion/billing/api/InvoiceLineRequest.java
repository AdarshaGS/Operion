package com.operion.billing.api;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** One editable line of a draft invoice. SAC may be blank on a draft (it is required at Issue). Discount is an amount, not a percentage. */
public record InvoiceLineRequest(
		@NotBlank @Size(max = 300) String description,
		@Pattern(regexp = "^$|^[0-9]{4,8}$", message = "SAC must be 4 to 8 digits") String sac,
		@NotNull @DecimalMin(value = "0", inclusive = false) @DecimalMax("1000000") BigDecimal quantity,
		@NotNull @DecimalMin("0") BigDecimal unitPrice,
		@DecimalMin("0") BigDecimal discount,
		@NotNull @DecimalMin("0") @DecimalMax("28") BigDecimal gstRate) {
}
