package com.operion.payroll.api;

import java.math.BigDecimal;

/** The note length matches payslips.unpaid_days_note (255). Range, step and the mandatory note are checked in PayrollService. */
public record SetUnpaidDaysRequest(BigDecimal unpaidDays, String note) {
}
