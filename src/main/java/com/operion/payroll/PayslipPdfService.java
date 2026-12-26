package com.operion.payroll;

import java.time.Month;
import java.time.format.TextStyle;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.operion.document.DocumentBranding;
import com.operion.document.DocumentBrandingService;
import com.operion.document.pdf.DocumentHtmlRenderer;
import com.operion.document.pdf.MoneyText;
import com.operion.document.pdf.PdfRenderer;
import org.springframework.stereotype.Service;

/**
 * Renders a payslip as a PDF through the same pipeline as receipts. Amounts come from the payslip's
 * own snapshot (never recomputed); only the school header is the current branding. A payslip whose
 * run is not FINALIZED carries a "DRAFT - not final" banner and watermark.
 */
@Service
public class PayslipPdfService {

	public record PdfDocument(byte[] bytes, String fileName) {
	}

	public record Row(String label, String amount) {
	}

	public record View(String schoolName, String address, String logo, String period, String employeeName, String employeeCode,
			String designation, String department, List<Row> earnings, List<Row> deductions, String gross, String totalDeductions,
			String netPay, String netPayInWords, boolean draft, String footer, String paymentNote, String payableDays, String unpaidDays,
			String employerContributions, String tdsNote) {
	}

	private final PayrollService payrollService;
	private final DocumentBrandingService brandingService;
	private final DocumentHtmlRenderer htmlRenderer;
	private final PdfRenderer pdfRenderer;

	public PayslipPdfService(PayrollService payrollService, DocumentBrandingService brandingService, DocumentHtmlRenderer htmlRenderer,
			PdfRenderer pdfRenderer) {
		this.payrollService = payrollService;
		this.brandingService = brandingService;
		this.htmlRenderer = htmlRenderer;
		this.pdfRenderer = pdfRenderer;
	}

	public PdfDocument render(Payslip payslip) {
		DocumentBranding school = brandingService.current();
		String currency = school.currencyCode();
		PayrollRun run = payslip.getPayrollRun();
		List<PayslipLine> lines = payrollService.linesOf(payslip);
		View view = new View(school.schoolName(), school.addressLine(), brandingService.imageDataUri(school.logoRef()).orElse(null),
				Month.of(run.getPayMonth()).getDisplayName(TextStyle.FULL, Locale.ENGLISH) + " " + run.getPayYear(),
				payslip.getStaffName(), payslip.getEmployeeCode(), payslip.getDesignationName(), payslip.getDepartmentName(),
				rows(lines, ComponentType.EARNING, currency), rows(lines, ComponentType.DEDUCTION, currency),
				MoneyText.format(payslip.getGrossEarnings(), currency), MoneyText.format(payslip.getTotalDeductions(), currency),
				MoneyText.format(payslip.getNetPay(), currency), MoneyText.inWords(payslip.getNetPay(), currency),
				run.getStatus() != PayrollRunStatus.FINALIZED, school.footerText(), paymentNote(payslip, currency), payableDaysNote(payslip), unpaidDaysNote(payslip),
				employerContributionsNote(payslip, currency), tdsNote(payslip, currency));
		byte[] pdf = pdfRenderer.render(htmlRenderer.render("payslip", Map.of("v", view)));
		String name = "payslip-" + payslip.getEmployeeCode() + "-" + run.getPayYear() + "-" + String.format("%02d", run.getPayMonth());
		return new PdfDocument(pdf, name);
	}

	/** "X / Y" only when the payslip is prorated; null (row hidden) for a full month or a pre-proration payslip. */
	private static String payableDaysNote(Payslip payslip) {
		if (payslip.getCalendarDays() == null || payslip.getPayableDays() == null
				|| payslip.getPayableDays().compareTo(java.math.BigDecimal.valueOf(payslip.getCalendarDays())) >= 0) {
			return null;
		}
		return payslip.getPayableDays().stripTrailingZeros().toPlainString() + " / " + payslip.getCalendarDays();
	}

	/** Employer PF/ESI as an information row (they are not deducted from the employee), or null when neither applies. */
	private static String employerContributionsNote(Payslip payslip, String currency) {
		java.util.List<String> parts = new java.util.ArrayList<>();
		if (payslip.getEmployerPf() != null) {
			parts.add("PF " + MoneyText.format(payslip.getEmployerPf(), currency));
		}
		if (payslip.getEmployerEsi() != null) {
			parts.add("ESI " + MoneyText.format(payslip.getEmployerEsi(), currency));
		}
		return parts.isEmpty() ? null : "Employer contributions (not deducted from your pay): " + String.join(", ", parts);
	}

	/** The projected annual tax and TDS so far as an information row, or null (row hidden) when TDS did not apply to the payslip. */
	private static String tdsNote(Payslip payslip, String currency) {
		if (payslip.getTdsProjectedAnnualTax() == null) {
			return null;
		}
		return "Projected annual income tax: " + MoneyText.format(payslip.getTdsProjectedAnnualTax(), currency)
				+ "; TDS deducted earlier this financial year: " + MoneyText.format(payslip.getTdsYtdBefore(), currency);
	}

	/** The unpaid (loss-of-pay) days, or null (row hidden) when there are none. */
	private static String unpaidDaysNote(Payslip payslip) {
		java.math.BigDecimal unpaid = payslip.getUnpaidDays();
		return unpaid == null || unpaid.signum() <= 0 ? null : unpaid.stripTrailingZeros().toPlainString();
	}

	private static String paymentNote(Payslip payslip, String currency) {
		java.math.BigDecimal previous = payslip.getPreviouslyPaidAmount();
		if (previous != null) {
			String note = "Previously paid " + MoneyText.format(previous, currency)
					+ (payslip.getPreviouslyPaidOn() == null ? "" : " on " + payslip.getPreviouslyPaidOn());
			java.math.BigDecimal recover = payslip.recoverAmount();
			if (recover != null) {
				return note + "; to recover " + MoneyText.format(recover, currency);
			}
			if (!payslip.isPaid()) {
				return note + "; outstanding " + MoneyText.format(payslip.outstandingAmount(), currency);
			}
			return note + "; nothing outstanding";
		}
		if (!payslip.isPaid()) {
			return null;
		}
		String note = "Paid on " + payslip.getPaidOn();
		if (payslip.getPaymentMode() != null) {
			note += " by " + payslip.getPaymentMode().name().replace('_', ' ').toLowerCase(Locale.ENGLISH);
		}
		return payslip.getPaymentReference() == null ? note : note + " (ref " + payslip.getPaymentReference() + ")";
	}

	private static List<Row> rows(List<PayslipLine> lines, ComponentType type, String currency) {
		return lines.stream().filter(line -> line.getType() == type)
				.map(line -> new Row(line.getLabel(), MoneyText.format(line.getAmount(), currency))).toList();
	}
}
