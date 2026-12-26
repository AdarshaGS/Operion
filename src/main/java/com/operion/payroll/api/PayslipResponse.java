package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.ComponentType;
import com.operion.payroll.PaymentMode;
import com.operion.payroll.PaymentStatus;
import com.operion.payroll.Payslip;
import com.operion.payroll.PayslipLine;
import com.operion.payroll.PayslipLineSource;

/** employerPf/employerEsi: information only, never part of net pay (null when not applicable). previouslyPaid*: correction runs only (what was paid on the replaced payslip); outstandingAmount is 0 once paid; recoverAmount is the overpayment, if any. tdsProjectedAnnualTax/tdsYtdBefore: the TDS working summary, null when TDS did not apply. lines is empty on list views and populated on the single-payslip view. */
public record PayslipResponse(Long id, Long payrollRunId, int payYear, int payMonth, String runStatus,
		Long staffProfileId, String employeeCode, String staffName, String designationName, String departmentName,
		boolean teacher, BigDecimal basicAmount, BigDecimal grossEarnings, BigDecimal totalDeductions,
		BigDecimal netPay, PaymentStatus paymentStatus, LocalDate paidOn, PaymentMode paymentMode, String paymentReference,
		BigDecimal previouslyPaidAmount, LocalDate previouslyPaidOn, String previouslyPaidReference,
		BigDecimal outstandingAmount, BigDecimal recoverAmount, Integer calendarDays, BigDecimal payableDays,
		BigDecimal unpaidDays, String unpaidDaysSource, String unpaidDaysNote, BigDecimal arrearsAmount, String arrearsWarning,
		BigDecimal employerPf, BigDecimal employerEsi, BigDecimal pfWage, BigDecimal esiWage,
		BigDecimal tdsProjectedAnnualTax, BigDecimal tdsYtdBefore, List<LineResponse> lines) {

	public record LineResponse(Long id, String label, ComponentType type, PayslipLineSource source, BigDecimal amount, String note) {
	}

	public static PayslipResponse from(Payslip slip, List<PayslipLine> lines) {
		return new PayslipResponse(slip.getId(), slip.getPayrollRun().getId(), slip.getPayrollRun().getPayYear(),
				slip.getPayrollRun().getPayMonth(), slip.getPayrollRun().getStatus().name(),
				slip.getStaffProfile().getId(), slip.getEmployeeCode(), slip.getStaffName(), slip.getDesignationName(),
				slip.getDepartmentName(), slip.isTeacher(), slip.getBasicAmount(), slip.getGrossEarnings(),
				slip.getTotalDeductions(), slip.getNetPay(), slip.getPaymentStatus(), slip.getPaidOn(), slip.getPaymentMode(),
				slip.getPaymentReference(), slip.getPreviouslyPaidAmount(), slip.getPreviouslyPaidOn(),
				slip.getPreviouslyPaidReference(), slip.outstandingAmount(), slip.recoverAmount(), slip.getCalendarDays(), slip.getPayableDays(),
				slip.getUnpaidDays(), slip.getUnpaidDaysSource() == null ? null : slip.getUnpaidDaysSource().name(), slip.getUnpaidDaysNote(),
				slip.getArrearsAmount(), slip.getArrearsWarning(),
				slip.getEmployerPf(), slip.getEmployerEsi(), slip.getPfWage(), slip.getEsiWage(),
				slip.getTdsProjectedAnnualTax(), slip.getTdsYtdBefore(),
				lines.stream().map(line -> new LineResponse(line.getId(), line.getLabel(), line.getType(),
						line.getSource(), line.getAmount(), line.getNote())).toList());
	}
}
