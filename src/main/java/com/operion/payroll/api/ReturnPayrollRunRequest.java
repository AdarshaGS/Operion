package com.operion.payroll.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ReturnPayrollRunRequest(@NotBlank @Size(max = 500) String note) {
}
