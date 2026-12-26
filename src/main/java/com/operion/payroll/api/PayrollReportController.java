package com.operion.payroll.api;

import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.PermissionChecker;
import com.operion.authorization.RequirePermission;
import com.operion.common.DownloadFilenames;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.payroll.PayrollReportService;
import com.operion.payroll.PayrollRun;
import com.operion.payroll.PayrollRunRepository;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Payroll reports. The bank file needs PAYROLL_MANAGE plus HR_PAYROLL_VIEW (bank details are gated by
 * HR_PAYROLL_VIEW everywhere else); @RequirePermission only supports "any of", so the second code is checked here.
 */
@RestController
@RequestMapping("/api/v1/payroll/runs/{id}")
public class PayrollReportController {

	private static final String BANK_DETAILS_PERMISSION = "HR_PAYROLL_VIEW";

	public record BankFilePreview(int readyCount, List<PayrollReportService.MissingBankDetails> missing) {
	}

	private final PayrollReportService reportService;
	private final PayrollRunRepository runRepository;
	private final PermissionChecker permissionChecker;
	private final AuditLogService auditLogService;

	public PayrollReportController(PayrollReportService reportService, PayrollRunRepository runRepository,
			PermissionChecker permissionChecker, AuditLogService auditLogService) {
		this.reportService = reportService;
		this.runRepository = runRepository;
		this.permissionChecker = permissionChecker;
		this.auditLogService = auditLogService;
	}

	@GetMapping(value = "/bank-file.csv", produces = "text/csv")
	@RequirePermission("PAYROLL_MANAGE")
	public ResponseEntity<String> bankFile(@PathVariable Long id) {
		requireBankDetailsAccess();
		PayrollRun run = findRun(id);
		PayrollReportService.BankFile file = reportService.bankFile(run);
		auditLogService.record("PayrollRun", id, "BANK_FILE_EXPORT", null, file.rowCount());
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, DownloadFilenames.attachment(
						"bank-transfer-" + String.format("%04d-%02d", run.getPayYear(), run.getPayMonth()), "csv"))
				.header("X-Missing-Bank-Details", String.valueOf(file.missing().size()))
				.contentType(MediaType.parseMediaType("text/csv")).body(file.csv());
	}

	/** Who would be left out of the bank file, without exporting or auditing anything. */
	@GetMapping("/bank-file/preview")
	@RequirePermission("PAYROLL_MANAGE")
	public BankFilePreview bankFilePreview(@PathVariable Long id) {
		requireBankDetailsAccess();
		PayrollReportService.BankFile file = reportService.bankFile(findRun(id));
		return new BankFilePreview(file.rowCount(), file.missing());
	}

	@GetMapping(value = "/register.csv", produces = "text/csv")
	@RequirePermission("PAYROLL_VIEW")
	public ResponseEntity<String> register(@PathVariable Long id) {
		PayrollRun run = findRun(id);
		String name = "salary-register-" + String.format("%04d-%02d", run.getPayYear(), run.getPayMonth()) + "-" + run.getStatus();
		String csv = reportService.salaryRegister(run);
		auditLogService.record("PayrollRun", id, "REGISTER_EXPORT", null, run.getStatus());
		return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, DownloadFilenames.attachment(name, "csv"))
				.contentType(MediaType.parseMediaType("text/csv")).body(csv);
	}

	@GetMapping("/summary")
	@RequirePermission("PAYROLL_VIEW")
	public Object summary(@PathVariable Long id, @RequestParam(defaultValue = "component") String groupBy) {
		PayrollReportService.Summary summary = reportService.summary(findRun(id));
		return switch (groupBy) {
			case "component" -> summary.components();
			case "department" -> summary.departments();
			default -> throw new InvalidRequestException("groupBy must be component or department");
		};
	}

	private void requireBankDetailsAccess() {
		if (!permissionChecker.holdsAny(TenantContext.getActorId(), java.util.Set.of(BANK_DETAILS_PERMISSION))) {
			throw new AuthorizationDeniedException("Missing required permission: " + BANK_DETAILS_PERMISSION);
		}
	}

	private PayrollRun findRun(Long id) {
		return runRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No payroll run with id " + id));
	}
}
