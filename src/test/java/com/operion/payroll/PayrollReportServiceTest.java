package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffBankDetail;
import com.operion.hr.StaffBankDetailRepository;
import com.operion.hr.StaffProfile;
import org.junit.jupiter.api.Test;

class PayrollReportServiceTest {

	private final PayrollService payrollService = mock(PayrollService.class);
	private final StaffBankDetailRepository bankRepository = mock(StaffBankDetailRepository.class);
	private final PayrollReportService service = new PayrollReportService(payrollService, bankRepository);

	private PayrollRun run(PayrollRunStatus status) {
		PayrollRun run = mock(PayrollRun.class);
		when(run.getPayYear()).thenReturn(2026);
		when(run.getPayMonth()).thenReturn(3);
		when(run.getStatus()).thenReturn(status);
		return run;
	}

	private Payslip slip(long staffId, String code, String name, String department, String basic, String gross, String ded,
			String net) {
		StaffProfile staff = mock(StaffProfile.class);
		when(staff.getId()).thenReturn(staffId);
		Payslip slip = mock(Payslip.class);
		when(slip.getId()).thenReturn(staffId);
		when(slip.getStaffProfile()).thenReturn(staff);
		when(slip.getEmployeeCode()).thenReturn(code);
		when(slip.getStaffName()).thenReturn(name);
		when(slip.getDesignationName()).thenReturn("Teacher");
		when(slip.getDepartmentName()).thenReturn(department);
		when(slip.getBasicAmount()).thenReturn(new BigDecimal(basic));
		when(slip.getGrossEarnings()).thenReturn(new BigDecimal(gross));
		when(slip.getTotalDeductions()).thenReturn(new BigDecimal(ded));
		when(slip.getNetPay()).thenReturn(new BigDecimal(net));
		when(slip.isPaid()).thenReturn(false);
		when(slip.outstandingAmount()).thenReturn(new BigDecimal(net));
		return slip;
	}

	private PayslipLine line(Payslip slip, String label, ComponentType type, PayslipLineSource source, String amount) {
		return new PayslipLine(slip, label, type, source, new BigDecimal(amount));
	}

	private final java.util.List<StaffBankDetail> banks = new java.util.ArrayList<>();

	private StaffProfile staffOf(long id) {
		StaffProfile staff = mock(StaffProfile.class);
		when(staff.getId()).thenReturn(id);
		return staff;
	}

	private void bank(long staffId, String holder, String account, String ifsc) {
		StaffBankDetail detail = mock(StaffBankDetail.class);
		when(detail.getBankAccountHolderName()).thenReturn(holder);
		when(detail.getBankAccountNumber()).thenReturn(account);
		when(detail.getBankName()).thenReturn("Test Bank");
		when(detail.getBankBranchCode()).thenReturn(ifsc);
		StaffProfile owner = staffOf(staffId);
		when(detail.getStaffProfile()).thenReturn(owner);
		banks.add(detail);
	}

	@Test
	void bankFileSkipsMissingBankDetailsAndZeroNetAndNeutralisesFormulas() {
		PayrollRun run = run(PayrollRunStatus.FINALIZED);
		Payslip ok = slip(1, "E1", "=cmd|calc, Jr", "Science", "20000", "20000", "0", "20000");
		Payslip noBank = slip(2, "E2", "Ravi", "Science", "10000", "10000", "0", "10000");
		Payslip zero = slip(3, "E3", "Zero", "Arts", "100", "100", "100", "0");
		Payslip paid = slip(4, "E4", "Paid", "Arts", "100", "100", "0", "100");
		when(paid.isPaid()).thenReturn(true);
		when(paid.outstandingAmount()).thenReturn(BigDecimal.ZERO);
		bank(4, "Paid", "444", "IFSC004");
		when(zero.outstandingAmount()).thenReturn(BigDecimal.ZERO);
		when(payrollService.payslipsOf(run)).thenReturn(List.of(ok, noBank, zero, paid));
		bank(1, "Holder \"A\"", "123456", "IFSC001");
		bank(3, "Zero", "999", "IFSC003");
		when(bankRepository.findByStaffProfileIdIn(anyCollection())).thenReturn(banks);

		PayrollReportService.BankFile file = service.bankFile(run);

		assertThat(file.rowCount()).isEqualTo(1);
		assertThat(file.missing()).extracting(PayrollReportService.MissingBankDetails::employeeCode).containsExactly("E2");
		String[] lines = file.csv().split("\r\n");
		assertThat(lines).hasSize(2);
		assertThat(lines[1]).isEqualTo("E1,\"'=cmd|calc, Jr\",\"Holder \"\"A\"\"\",123456,Test Bank,IFSC001,20000.00,2026-03");
		assertThat(file.csv()).doesNotContain("Ravi", "Zero", "Paid");
	}

	@Test
	void bankFileUsesTheOutstandingAmountOfACorrectionPayslip() {
		PayrollRun run = run(PayrollRunStatus.FINALIZED);
		Payslip corrected = slip(1, "E1", "Asha", "Science", "20000", "21000", "0", "21000");
		when(corrected.outstandingAmount()).thenReturn(new BigDecimal("1000.00"));
		bank(1, "Asha", "123", "IFSC001");
		when(bankRepository.findByStaffProfileIdIn(anyCollection())).thenReturn(banks);
		when(payrollService.payslipsOf(run)).thenReturn(List.of(corrected));

		String[] lines = service.bankFile(run).csv().split("\r\n");

		assertThat(lines[1]).endsWith("1000.00,2026-03");
	}

	@Test
	void bankFileRefusedUnlessFinalized() {
		assertThatThrownBy(() -> service.bankFile(run(PayrollRunStatus.SUBMITTED))).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void registerHasOneColumnPerLabelAndBlankZeroCells() {
		PayrollRun run = run(PayrollRunStatus.DRAFT);
		Payslip a = slip(1, "E1", "Asha", "Science", "20000", "25000", "1800", "23200");
		Payslip b = slip(2, "E2", "Bala", null, "10000", "10000", "500", "9500");
		when(payrollService.payslipsOf(run)).thenReturn(List.of(a, b));
		when(payrollService.linesByPayslip(run)).thenReturn(Map.of(
				1L, List.of(
						line(a, "Basic", ComponentType.EARNING, PayslipLineSource.BASIC, "20000"),
						line(a, "HRA", ComponentType.EARNING, PayslipLineSource.STRUCTURE, "5000"),
						line(a, "PF", ComponentType.DEDUCTION, PayslipLineSource.STRUCTURE, "1800")),
				2L, List.of(
						line(b, "Basic", ComponentType.EARNING, PayslipLineSource.BASIC, "10000"),
						line(b, "Fine", ComponentType.DEDUCTION, PayslipLineSource.ADJUSTMENT, "500"))));

		String[] lines = service.salaryRegister(run).split("\r\n");

		assertThat(lines[0]).isEqualTo(
				"Employee code,Staff name,Designation,Department,Basic,HRA,Gross earnings,PF,Fine,Total deductions,Net pay,Employer PF,Employer ESI");
		assertThat(lines[1]).isEqualTo("E1,Asha,Teacher,Science,20000.00,5000.00,25000.00,1800.00,0.00,1800.00,23200.00,,");
		assertThat(lines[2]).isEqualTo("E2,Bala,Teacher,,10000.00,0.00,10000.00,0.00,500.00,500.00,9500.00,,");
	}

	@Test
	void summaryTotalsByComponentAndDepartment() {
		PayrollRun run = run(PayrollRunStatus.FINALIZED);
		Payslip a = slip(1, "E1", "Asha", "Science", "20000", "25000", "1800", "23200");
		Payslip b = slip(2, "E2", "Bala", "Science", "10000", "10000", "0", "10000");
		Payslip c = slip(3, "E3", "Chitra", null, "5000", "5000", "0", "5000");
		when(payrollService.payslipsOf(run)).thenReturn(List.of(a, b, c));
		when(payrollService.linesByPayslip(run)).thenReturn(Map.of(
				1L, List.of(line(a, "Basic", ComponentType.EARNING, PayslipLineSource.BASIC, "20000"),
						line(a, "PF", ComponentType.DEDUCTION, PayslipLineSource.STRUCTURE, "1800")),
				2L, List.of(line(b, "Basic", ComponentType.EARNING, PayslipLineSource.BASIC, "10000")),
				3L, List.of(line(c, "Basic", ComponentType.EARNING, PayslipLineSource.BASIC, "5000"))));

		PayrollReportService.Summary summary = service.summary(run);

		assertThat(summary.components()).hasSize(2);
		PayrollReportService.ComponentTotal basic = summary.components().stream().filter(t -> t.label().equals("Basic")).findFirst()
				.orElseThrow();
		assertThat(basic.total()).isEqualByComparingTo("35000");
		assertThat(basic.count()).isEqualTo(3);
		PayrollReportService.DepartmentTotal science = summary.departments().stream()
				.filter(d -> d.department().equals("Science")).findFirst().orElseThrow();
		assertThat(science.headcount()).isEqualTo(2);
		assertThat(science.gross()).isEqualByComparingTo("35000");
		assertThat(science.deductions()).isEqualByComparingTo("1800");
		assertThat(science.net()).isEqualByComparingTo("33200");
		assertThat(summary.departments()).extracting(PayrollReportService.DepartmentTotal::department)
				.contains("(No department)");
	}
}
