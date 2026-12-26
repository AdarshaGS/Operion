package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

import com.operion.document.DocumentBranding;
import com.operion.document.DocumentBrandingService;
import com.operion.document.pdf.DocumentHtmlRenderer;
import com.operion.document.pdf.OpenHtmlToPdfRenderer;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class PayslipPdfServiceTest {

	private final PayrollService payrollService = mock(PayrollService.class);
	private final DocumentBrandingService branding = mock(DocumentBrandingService.class);
	private final PayslipPdfService service = new PayslipPdfService(payrollService, branding, new DocumentHtmlRenderer(),
			new OpenHtmlToPdfRenderer());

	private Payslip payslip(PayrollRunStatus status) {
		PayrollRun run = mock(PayrollRun.class);
		when(run.getPayYear()).thenReturn(2026);
		when(run.getPayMonth()).thenReturn(3);
		when(run.getStatus()).thenReturn(status);
		Payslip slip = mock(Payslip.class);
		when(slip.getPayrollRun()).thenReturn(run);
		when(slip.getStaffName()).thenReturn("Meera Nair");
		when(slip.getEmployeeCode()).thenReturn("EMP-1");
		when(slip.getDesignationName()).thenReturn("Teacher");
		when(slip.getDepartmentName()).thenReturn("Science");
		when(slip.getGrossEarnings()).thenReturn(new BigDecimal("25000.00"));
		when(slip.getTotalDeductions()).thenReturn(new BigDecimal("1800.00"));
		when(slip.getNetPay()).thenReturn(new BigDecimal("23200.00"));
		when(payrollService.linesOf(slip)).thenReturn(List.of(
				new PayslipLine(slip, "Basic", ComponentType.EARNING, PayslipLineSource.STRUCTURE, new BigDecimal("20000.00")),
				new PayslipLine(slip, "HRA", ComponentType.EARNING, PayslipLineSource.STRUCTURE, new BigDecimal("5000.00")),
				new PayslipLine(slip, "Provident fund", ComponentType.DEDUCTION, PayslipLineSource.STRUCTURE, new BigDecimal("1800.00"))));
		when(branding.current()).thenReturn(new DocumentBranding("Test School", "1 Main Road", null, null, null, null, null, "INR"));
		when(branding.imageDataUri(null)).thenReturn(Optional.empty());
		return slip;
	}

	private static String text(byte[] pdf) throws IOException {
		try (PDDocument doc = Loader.loadPDF(pdf)) {
			return new PDFTextStripper().getText(doc);
		}
	}

	@Test
	void finalizedPayslipPdfHasEmployeeAndAmountsAndNoDraftMark() throws IOException {
		PayslipPdfService.PdfDocument doc = service.render(payslip(PayrollRunStatus.FINALIZED));

		assertThat(new String(doc.bytes(), 0, 4)).isEqualTo("%PDF");
		assertThat(doc.fileName()).isEqualTo("payslip-EMP-1-2026-03");
		Files.write(Path.of("/private/tmp/claude-503/s/049188650797/scratchpad/sample-payslip.pdf"), doc.bytes());
		String text = text(doc.bytes());
		assertThat(text).contains("Test School", "Payslip for March 2026", "Meera Nair", "EMP-1", "Provident fund", "23,200.00",
				"Twenty Three Thousand Two Hundred");
		assertThat(text).doesNotContain("DRAFT");
	}

	@Test
	void nonFinalizedPayslipIsMarkedDraft() throws IOException {
		assertThat(text(service.render(payslip(PayrollRunStatus.DRAFT)).bytes())).contains("DRAFT - not final");
	}
}
