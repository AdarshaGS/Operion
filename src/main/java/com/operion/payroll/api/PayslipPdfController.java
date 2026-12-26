package com.operion.payroll.api;

import com.operion.authorization.RequirePermission;
import com.operion.document.pdf.PdfResponses;
import com.operion.payroll.PayslipPdfService;
import com.operion.payroll.PayslipRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Admin payslip PDF. Not audited, matching receipt/report-card downloads. */
@RestController
@RequestMapping("/api/v1/payroll/payslips")
public class PayslipPdfController {

	private final PayslipRepository payslipRepository;
	private final PayslipPdfService pdfService;

	public PayslipPdfController(PayslipRepository payslipRepository, PayslipPdfService pdfService) {
		this.payslipRepository = payslipRepository;
		this.pdfService = pdfService;
	}

	@GetMapping("/{id}/pdf")
	@RequirePermission("PAYROLL_VIEW")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id) {
		PayslipPdfService.PdfDocument doc = pdfService.render(payslipRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("No payslip with id " + id)));
		return PdfResponses.attachment(doc.bytes(), doc.fileName());
	}
}
