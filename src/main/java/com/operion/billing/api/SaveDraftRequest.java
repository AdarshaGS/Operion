package com.operion.billing.api;

import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Full replacement of a draft: header fields and every line. version is the draft's version as last read; a mismatch is a 409. */
public record SaveDraftRequest(
		@NotNull LocalDate periodStart,
		@NotNull LocalDate periodEnd,
		LocalDate dueDate,
		@Size(max = 100) String poNumber,
		@Size(max = 1000) String notes,
		@NotNull @Valid List<InvoiceLineRequest> lines,
		Long version) {
}
