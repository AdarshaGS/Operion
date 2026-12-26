package com.operion.payroll.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CloseStaffLoanRequest(@NotBlank @Size(max = 255) String note) {
}
