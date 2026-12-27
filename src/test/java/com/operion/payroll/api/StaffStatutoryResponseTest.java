package com.operion.payroll.api;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class StaffStatutoryResponseTest {

	@Test
	void panIsMaskedToItsLastFourCharacters() {
		assertThat(StaffStatutoryResponse.mask("ABCDE1234F")).isEqualTo("******234F");
	}

	@Test
	void shortOrMissingValuesNeverLeak() {
		assertThat(StaffStatutoryResponse.mask("AB12")).isEqualTo("****");
		assertThat(StaffStatutoryResponse.mask(null)).isNull();
		assertThat(StaffStatutoryResponse.mask("")).isEmpty();
	}

	@Test
	void aStaffMemberWithNoDetailsGetsAnEmptyResponseThatSaysSo() {
		var staff = new com.operion.hr.StaffProfile(new com.operion.identity.Person("Asha", "Rao"), null, "EMP-1",
				new com.operion.organisation.Designation("Teacher"), null, java.time.LocalDate.of(2025, 1, 1),
				com.operion.hr.EmploymentType.PERMANENT);

		StaffStatutoryResponse response = StaffStatutoryResponse.empty(staff);

		assertThat(response.exists()).isFalse();
		assertThat(response.staffName()).isEqualTo("Asha Rao");
		assertThat(response.employeeCode()).isEqualTo("EMP-1");
		assertThat(response.campusId()).isNull();
		assertThat(response.pan()).isNull();
		assertThat(response.uan()).isNull();
		assertThat(response.taxRegime()).isNull();
	}

	@Test
	void statutoryAndLoanRowsCarryTheStaffMembersCampus() {
		var campus = org.mockito.Mockito.mock(com.operion.organisation.Campus.class);
		org.mockito.Mockito.when(campus.getId()).thenReturn(9L);
		var staff = new com.operion.hr.StaffProfile(new com.operion.identity.Person("Asha", "Rao"), campus, "EMP-1",
				new com.operion.organisation.Designation("Teacher"), null, java.time.LocalDate.of(2025, 1, 1),
				com.operion.hr.EmploymentType.PERMANENT);
		var loan = org.mockito.Mockito.mock(com.operion.payroll.StaffLoan.class);
		org.mockito.Mockito.when(loan.getStaffProfile()).thenReturn(staff);
		org.mockito.Mockito.when(loan.getLoanType()).thenReturn(com.operion.payroll.StaffLoanType.LOAN);
		org.mockito.Mockito.when(loan.getStatus()).thenReturn(com.operion.payroll.StaffLoanStatus.ACTIVE);

		assertThat(StaffStatutoryResponse.empty(staff).campusId()).isEqualTo(9L);
		assertThat(StaffLoanResponse.from(loan, java.util.List.of()).campusId()).isEqualTo(9L);
	}
}
