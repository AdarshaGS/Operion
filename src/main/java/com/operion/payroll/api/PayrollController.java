package com.operion.payroll.api;

import java.time.YearMonth;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.common.InvalidRequestException;
import com.operion.payroll.PayrollRun;
import com.operion.payroll.PayrollRunRepository;
import com.operion.payroll.PayrollService;
import com.operion.payroll.Payslip;
import com.operion.payroll.PayslipLine;
import com.operion.payroll.PayslipLineRepository;
import com.operion.payroll.PayslipRepository;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequirePermission("PAYROLL_VIEW")
public class PayrollController {

	private final PayrollService payrollService;
	private final PayrollRunRepository runRepository;
	private final PayslipRepository payslipRepository;
	private final PayslipLineRepository lineRepository;

	public PayrollController(PayrollService payrollService, PayrollRunRepository runRepository,
			PayslipRepository payslipRepository, PayslipLineRepository lineRepository) {
		this.payrollService = payrollService;
		this.runRepository = runRepository;
		this.payslipRepository = payslipRepository;
		this.lineRepository = lineRepository;
	}

	@GetMapping("/api/v1/payroll/runs")
	public List<PayrollRunResponse> listRuns() {
		boolean selfApprovalAllowed = payrollService.isSelfApprovalAllowed();
		return payrollService.listRuns().stream()
				.map(run -> PayrollRunResponse.from(run, payrollService.payslipsOf(run), false, selfApprovalAllowed)).toList();
	}

	/** Before generating: how many staff a run for the month would include and who it would leave out, with reasons. */
	@GetMapping("/api/v1/payroll/runs/preview")
	@RequirePermission("PAYROLL_MANAGE")
	public RunPreviewResponse preview(@RequestParam int year, @RequestParam int month) {
		if (year < 2000 || year > 2100 || month < 1 || month > 12) {
			throw new InvalidRequestException("Year or month out of range");
		}
		PayrollService.RunPreview preview = payrollService.previewRun(YearMonth.of(year, month));
		return new RunPreviewResponse(preview.includedCount(), preview.skippedStaff().stream()
				.map(skip -> new PayrollRunResponse.SkippedStaff(skip.staffProfileId(), skip.employeeCode(), skip.name(),
						skip.reason().name())).toList());
	}

	@GetMapping("/api/v1/payroll/runs/{id}")
	public PayrollRunResponse getRun(@PathVariable Long id) {
		return toDetail(findRun(id));
	}

	@PostMapping("/api/v1/payroll/runs")
	@RequirePermission("PAYROLL_MANAGE")
	public PayrollRunResponse generate(@Valid @RequestBody GeneratePayrollRunRequest request) {
		return toDetail(payrollService.generate(YearMonth.of(request.year(), request.month())));
	}

	@PostMapping("/api/v1/payroll/runs/{id}/submit")
	@RequirePermission("PAYROLL_MANAGE")
	public PayrollRunResponse submit(@PathVariable Long id) {
		return toDetail(payrollService.submit(findRun(id)));
	}

	@PostMapping("/api/v1/payroll/runs/{id}/approve")
	@RequirePermission("PAYROLL_APPROVE")
	public PayrollRunResponse approve(@PathVariable Long id, @Valid @RequestBody(required = false) ApprovePayrollRunRequest request) {
		return toDetail(payrollService.approve(findRun(id), request == null ? null : request.reason()));
	}

	@PostMapping("/api/v1/payroll/runs/{id}/return")
	@RequirePermission("PAYROLL_APPROVE")
	public PayrollRunResponse returnToDraft(@PathVariable Long id, @Valid @RequestBody ReturnPayrollRunRequest request) {
		return toDetail(payrollService.returnToDraft(findRun(id), request.note()));
	}

	@PostMapping("/api/v1/payroll/runs/{id}/correct")
	@RequirePermission("PAYROLL_MANAGE")
	public PayrollRunResponse startCorrection(@PathVariable Long id) {
		return toDetail(payrollService.startCorrection(findRun(id)));
	}

	@PostMapping("/api/v1/payroll/runs/{id}/recalculate")
	@RequirePermission("PAYROLL_MANAGE")
	public PayrollRunResponse recalculate(@PathVariable Long id) {
		return toDetail(payrollService.recalculateDraft(findRun(id)));
	}

	@DeleteMapping("/api/v1/payroll/runs/{id}")
	@RequirePermission("PAYROLL_MANAGE")
	public void discardDraft(@PathVariable Long id) {
		payrollService.discardDraft(findRun(id));
	}

	@PostMapping("/api/v1/payroll/runs/{id}/mark-paid")
	@RequirePermission("PAYROLL_MANAGE")
	public PayrollRunResponse markRunPaid(@PathVariable Long id, @Valid @RequestBody MarkRunPaidRequest request) {
		PayrollRun run = findRun(id);
		if (Boolean.TRUE.equals(request.historical())) {
			if (request.mode() != null || (request.referencePrefix() != null && !request.referencePrefix().isBlank())) {
				throw new InvalidRequestException("A historical mark-paid cannot also set a payment mode or reference prefix");
			}
			payrollService.markHistoricalPaid(run, request.paidOn());
		} else {
			payrollService.bulkMarkPaid(run, request.paidOn(), request.mode(), request.referencePrefix());
		}
		return toDetail(findRun(id));
	}

	@PostMapping("/api/v1/payroll/payslips/{id}/payment")
	@RequirePermission("PAYROLL_MANAGE")
	public PayslipResponse markPaid(@PathVariable Long id, @Valid @RequestBody MarkPayslipPaidRequest request) {
		return toResponse(payrollService.markPaid(findPayslip(id), request.paidOn(), request.mode(), request.reference()));
	}

	@DeleteMapping("/api/v1/payroll/payslips/{id}/payment")
	@RequirePermission("PAYROLL_MANAGE")
	public PayslipResponse markUnpaid(@PathVariable Long id) {
		return toResponse(payrollService.markUnpaid(findPayslip(id)));
	}

	@GetMapping("/api/v1/payroll/payslips/{id}")
	public PayslipResponse getPayslip(@PathVariable Long id) {
		return toResponse(findPayslip(id));
	}

	/** "How was this calculated?" for a payslip that had TDS applied (404 when it did not). */
	@GetMapping("/api/v1/payroll/payslips/{id}/tds-working")
	@RequirePermission("PAYROLL_VIEW")
	public TdsWorkingResponse tdsWorking(@PathVariable Long id) {
		return payrollService.tdsWorking(findPayslip(id)).map(TdsWorkingResponse::from)
				.orElseThrow(() -> new IllegalArgumentException("No TDS working for this payslip"));
	}

	@PostMapping("/api/v1/payroll/payslips/{id}/adjustments")
	@RequirePermission("PAYROLL_MANAGE")
	public PayslipResponse addAdjustment(@PathVariable Long id, @Valid @RequestBody AddPayslipAdjustmentRequest request) {
		return toResponse(payrollService.addAdjustment(findPayslip(id), request.label(), request.type(), request.amount()));
	}

	@PutMapping("/api/v1/payroll/payslips/{id}/unpaid-days")
	@RequirePermission("PAYROLL_MANAGE")
	public PayslipResponse setUnpaidDays(@PathVariable Long id, @Valid @RequestBody SetUnpaidDaysRequest request) {
		return toResponse(payrollService.setUnpaidDays(findPayslip(id), request.unpaidDays(), request.note()));
	}

	@DeleteMapping("/api/v1/payroll/payslips/{id}/unpaid-days")
	@RequirePermission("PAYROLL_MANAGE")
	public PayslipResponse resetUnpaidDays(@PathVariable Long id) {
		return toResponse(payrollService.resetUnpaidDays(findPayslip(id)));
	}

	@DeleteMapping("/api/v1/payroll/payslip-lines/{id}")
	@RequirePermission("PAYROLL_MANAGE")
	public PayslipResponse removeAdjustment(@PathVariable Long id) {
		PayslipLine line = lineRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("No payslip line with id " + id));
		return toResponse(payrollService.removeAdjustment(line));
	}

	private PayrollRunResponse toDetail(PayrollRun run) {
		return PayrollRunResponse.from(run, payrollService.payslipsOf(run), true, payrollService.isSelfApprovalAllowed(),
				payrollService.skippedStaff(run));
	}

	private PayslipResponse toResponse(Payslip payslip) {
		return PayslipResponse.from(payslip, payrollService.linesOf(payslip));
	}

	private PayrollRun findRun(Long id) {
		return runRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No payroll run with id " + id));
	}

	private Payslip findPayslip(Long id) {
		return payslipRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No payslip with id " + id));
	}
}
