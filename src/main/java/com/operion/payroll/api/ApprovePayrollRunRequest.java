package com.operion.payroll.api;

import jakarta.validation.constraints.Size;

/** reason is optional; it is recorded only when the approver is the one who submitted the run (self-approval). */
public record ApprovePayrollRunRequest(@Size(max = 500) String reason) {
}
