package com.operion.billing.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CorrectInvoiceRequest(@NotBlank @Size(min = 3, max = 500) String reason) {
}
