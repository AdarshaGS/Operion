package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import com.operion.common.CsvUtil;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffBankDetail;
import com.operion.hr.StaffBankDetailRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read-only payroll outputs: bank transfer file, salary register, and totals by component or department.
 * CSV text goes through CsvUtil.formatLine, which quotes fields and neutralises spreadsheet formulas
 * (staff names are user input).
 */
@Service
@Transactional(readOnly = true)
public class PayrollReportService {

	private static final String UNASSIGNED = "(No department)";

	private final PayrollService payrollService;
	private final StaffBankDetailRepository bankDetailRepository;

	public PayrollReportService(PayrollService payrollService, StaffBankDetailRepository bankDetailRepository) {
		this.payrollService = payrollService;
		this.bankDetailRepository = bankDetailRepository;
	}

	public record MissingBankDetails(String employeeCode, String staffName) {
	}

	/** Only UNPAID payslips with an outstanding amount are included (amount = outstanding). csv holds only complete rows; missing lists staff owed money who have no usable bank details. */
	public record BankFile(String csv, int rowCount, List<MissingBankDetails> missing) {
	}

	public record ComponentTotal(String label, ComponentType type, BigDecimal total, int count) {
	}

	public record DepartmentTotal(String department, int headcount, BigDecimal gross, BigDecimal deductions, BigDecimal net) {
	}

	public record Summary(List<ComponentTotal> components, List<DepartmentTotal> departments) {
	}

	public BankFile bankFile(PayrollRun run) {
		if (run.getStatus() != PayrollRunStatus.FINALIZED) {
			throw new InvalidRequestException("The bank transfer file is only available for a finalized payroll run");
		}
		String month = month(run);
		List<List<String>> rows = new ArrayList<>();
		List<MissingBankDetails> missing = new ArrayList<>();
		rows.add(List.of("Employee code", "Staff name", "Account holder", "Account number", "Bank name", "IFSC / branch code",
				"Net pay", "Pay month"));
		List<Payslip> owed = payrollService.payslipsOf(run).stream()
				.filter(payslip -> !payslip.isPaid() && payslip.outstandingAmount().signum() > 0).toList();
		Map<Long, StaffBankDetail> banks = bankDetailsFor(owed);
		for (Payslip payslip : owed) {
			StaffBankDetail bank = banks.get(payslip.getStaffProfile().getId());
			if (bank == null || blank(bank.getBankAccountNumber()) || blank(bank.getBankBranchCode())
					|| blank(bank.getBankAccountHolderName())) {
				missing.add(new MissingBankDetails(payslip.getEmployeeCode(), payslip.getStaffName()));
				continue;
			}
			// Account numbers stay plain text on purpose: this file is uploaded to the bank, which needs the raw value.
			rows.add(List.of(payslip.getEmployeeCode(), payslip.getStaffName(), bank.getBankAccountHolderName(),
					bank.getBankAccountNumber(), nullToEmpty(bank.getBankName()), bank.getBankBranchCode(),
					money(payslip.outstandingAmount()), month));
		}
		return new BankFile(toCsv(rows), rows.size() - 1, missing);
	}

	private Map<Long, StaffBankDetail> bankDetailsFor(List<Payslip> payslips) {
		if (payslips.isEmpty()) {
			return Map.of();
		}
		Map<Long, StaffBankDetail> byStaff = new java.util.HashMap<>();
		for (StaffBankDetail detail : bankDetailRepository
				.findByStaffProfileIdIn(payslips.stream().map(slip -> slip.getStaffProfile().getId()).toList())) {
			byStaff.put(detail.getStaffProfile().getId(), detail);
		}
		return byStaff;
	}

	public String salaryRegister(PayrollRun run) {
		List<Payslip> payslips = payrollService.payslipsOf(run);
		Map<Long, List<PayslipLine>> linesBySlip = payrollService.linesByPayslip(run);
		Set<String> earningLabels = new LinkedHashSet<>();
		Set<String> deductionLabels = new LinkedHashSet<>();
		List<Map<String, BigDecimal>> earningsBySlip = new ArrayList<>();
		List<Map<String, BigDecimal>> deductionsBySlip = new ArrayList<>();
		for (Payslip payslip : payslips) {
			Map<String, BigDecimal> earnings = new LinkedHashMap<>();
			Map<String, BigDecimal> deductions = new LinkedHashMap<>();
			for (PayslipLine line : linesBySlip.getOrDefault(payslip.getId(), List.of())) {
				if (line.getType() == ComponentType.EARNING) {
					if (line.getSource() != PayslipLineSource.BASIC) { // basic has its own column
						earningLabels.add(line.getLabel());
						earnings.merge(line.getLabel(), line.getAmount(), BigDecimal::add);
					}
				} else {
					deductionLabels.add(line.getLabel());
					deductions.merge(line.getLabel(), line.getAmount(), BigDecimal::add);
				}
			}
			earningsBySlip.add(earnings);
			deductionsBySlip.add(deductions);
		}
		List<List<String>> rows = new ArrayList<>();
		List<String> header = new ArrayList<>(List.of("Employee code", "Staff name", "Designation", "Department", "Basic"));
		header.addAll(earningLabels);
		header.add("Gross earnings");
		header.addAll(deductionLabels);
		header.add("Total deductions");
		header.add("Net pay");
		// Employer contributions are information only (not part of net pay); blank when PF/ESI did not apply.
		header.add("Employer PF");
		header.add("Employer ESI");
		rows.add(header);
		for (int i = 0; i < payslips.size(); i++) {
			Payslip p = payslips.get(i);
			List<String> row = new ArrayList<>(List.of(p.getEmployeeCode(), p.getStaffName(), nullToEmpty(p.getDesignationName()),
					nullToEmpty(p.getDepartmentName()), money(p.getBasicAmount())));
			for (String label : earningLabels) {
				row.add(money(earningsBySlip.get(i).get(label)));
			}
			row.add(money(p.getGrossEarnings()));
			for (String label : deductionLabels) {
				row.add(money(deductionsBySlip.get(i).get(label)));
			}
			row.add(money(p.getTotalDeductions()));
			row.add(money(p.getNetPay()));
			row.add(p.getEmployerPf() == null ? "" : money(p.getEmployerPf()));
			row.add(p.getEmployerEsi() == null ? "" : money(p.getEmployerEsi()));
			rows.add(row);
		}
		return toCsv(rows);
	}

	public Summary summary(PayrollRun run) {
		List<Payslip> payslips = payrollService.payslipsOf(run);
		Map<Long, List<PayslipLine>> linesBySlip = payrollService.linesByPayslip(run);
		Map<String, ComponentTotal> components = new LinkedHashMap<>();
		Map<String, DepartmentTotal> departments = new TreeMap<>();
		for (Payslip payslip : payslips) {
			for (PayslipLine line : linesBySlip.getOrDefault(payslip.getId(), List.of())) {
				components.merge(line.getType() + "|" + line.getLabel(),
						new ComponentTotal(line.getLabel(), line.getType(), line.getAmount(), 1),
						(a, b) -> new ComponentTotal(a.label(), a.type(), a.total().add(b.total()), a.count() + 1));
			}
			String department = blank(payslip.getDepartmentName()) ? UNASSIGNED : payslip.getDepartmentName();
			departments.merge(department,
					new DepartmentTotal(department, 1, payslip.getGrossEarnings(), payslip.getTotalDeductions(), payslip.getNetPay()),
					(a, b) -> new DepartmentTotal(department, a.headcount() + 1, a.gross().add(b.gross()),
							a.deductions().add(b.deductions()), a.net().add(b.net())));
		}
		List<ComponentTotal> componentList = new ArrayList<>(components.values());
		componentList.sort((a, b) -> a.type() != b.type() ? a.type().compareTo(b.type()) : a.label().compareToIgnoreCase(b.label()));
		return new Summary(componentList, new ArrayList<>(departments.values()));
	}

	private static String toCsv(List<List<String>> rows) {
		StringBuilder csv = new StringBuilder();
		for (List<String> row : rows) {
			csv.append(CsvUtil.formatLine(row)).append("\r\n");
		}
		return csv.toString();
	}

	private static String month(PayrollRun run) {
		return String.format("%04d-%02d", run.getPayYear(), run.getPayMonth());
	}

	private static String money(BigDecimal amount) {
		return (amount == null ? BigDecimal.ZERO : amount).setScale(2, RoundingMode.HALF_UP).toPlainString();
	}

	private static boolean blank(String value) {
		return value == null || value.isBlank();
	}

	private static String nullToEmpty(String value) {
		return value == null ? "" : value;
	}
}
