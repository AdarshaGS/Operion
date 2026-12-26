package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import com.operion.common.TenantContext;
import com.operion.payroll.PayrollRun;
import com.operion.payroll.PayrollService;
import com.operion.payroll.Payslip;

/** submittedByCurrentUser / selfApprovalAllowed let the UI decide whether to offer Approve. Totals are split teacher vs. other staff; payslips is empty on the runs list. */
public record PayrollRunResponse(Long id, int payYear, int payMonth, String status, Long supersedesRunId,
		Instant finalizedAt, Long submittedBy, Instant submittedAt, Long approvedBy, Instant approvedAt,
		String returnNote, boolean submittedByCurrentUser, boolean selfApprovalAllowed, int payslipCount, int paidCount, int unpaidCount, Totals teacherTotals, Totals staffTotals, List<String> warnings, List<SkippedStaff> skippedStaff, List<PayslipResponse> payslips) {

	public record SkippedStaff(Long staffProfileId, String employeeCode, String name, String reason) {
	}

	public record Totals(int count, BigDecimal gross, BigDecimal deductions, BigDecimal net) {
	}

	static PayrollRunResponse from(PayrollRun run, List<Payslip> payslips, boolean includePayslips,
			boolean selfApprovalAllowed) {
		return from(run, payslips, includePayslips, selfApprovalAllowed, List.of());
	}

	/** skippedStaff is only computed for the run detail; the runs list passes none. */
	static PayrollRunResponse from(PayrollRun run, List<Payslip> payslips, boolean includePayslips,
			boolean selfApprovalAllowed, List<PayrollService.SkippedStaff> skipped) {
		int paid = (int) payslips.stream().filter(Payslip::isPaid).count();
		boolean submittedByCurrentUser = run.getSubmittedBy() != null
				&& run.getSubmittedBy().equals(TenantContext.getActorId());
		return new PayrollRunResponse(run.getId(), run.getPayYear(), run.getPayMonth(), run.getStatus().name(),
				run.getSupersedes() == null ? null : run.getSupersedes().getId(), run.getFinalizedAt(),
				run.getSubmittedBy(), run.getSubmittedAt(), run.getApprovedBy(), run.getApprovedAt(), run.getReturnNote(),
				submittedByCurrentUser, selfApprovalAllowed, payslips.size(), paid, payslips.size() - paid,
				totals(payslips, true), totals(payslips, false), warnings(payslips),
				skipped.stream().map(skip -> new SkippedStaff(skip.staffProfileId(), skip.employeeCode(), skip.name(), skip.reason().name())).toList(),
				includePayslips ? payslips.stream().map(slip -> PayslipResponse.from(slip, List.of())).toList() : List.of());
	}

	/** Arrears that netted negative and so were not paid (a negative earning is never created). */
	private static List<String> warnings(List<Payslip> payslips) {
		return payslips.stream().filter(slip -> slip.getArrearsWarning() != null)
				.map(slip -> slip.getStaffName() + ": " + slip.getArrearsWarning()).toList();
	}

	private static Totals totals(List<Payslip> payslips, boolean teacher) {
		List<Payslip> matching = payslips.stream().filter(slip -> slip.isTeacher() == teacher).toList();
		return new Totals(matching.size(), sum(matching.stream().map(Payslip::getGrossEarnings)),
				sum(matching.stream().map(Payslip::getTotalDeductions)), sum(matching.stream().map(Payslip::getNetPay)));
	}

	private static BigDecimal sum(java.util.stream.Stream<BigDecimal> values) {
		return values.reduce(BigDecimal.ZERO, BigDecimal::add);
	}
}
