package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.ObjectMapper;

/** Loan validation and the cancel/close rules; payroll integration is covered in PayrollServiceTest. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
class StaffLoanServiceTest {

	private static final LocalDate TODAY = LocalDate.of(2026, 3, 10);
	private static final LocalDate THIS_MONTH = LocalDate.of(2026, 3, 1);

	@Autowired private StaffLoanRepository loanRepository;
	@Autowired private StaffLoanRecoveryRepository recoveryRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;

	private StaffLoanService service;
	private StaffProfile staff;

	@BeforeEach
	void setUp() {
		Organisation organisation = organisationRepository
				.save(new Organisation("Test School", "Test School Trust", "loan-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), 11L);
		WorkingDayService days = Mockito.mock(WorkingDayService.class);
		Mockito.when(days.today()).thenReturn(TODAY);
		service = new StaffLoanService(loanRepository, recoveryRepository,
				new AuditLogService(auditLogRepository, new ObjectMapper()), days);
		Designation designation = designationRepository.save(new Designation("Teacher"));
		staff = staffProfileRepository.save(new StaffProfile(personRepository.save(new Person("Asha", "Rao")), null,
				"EMP-1", designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private StaffLoan create(String principal, String installment, LocalDate start) {
		return service.create(staff, StaffLoanType.LOAN, new BigDecimal(principal), new BigDecimal(installment), start, "festival");
	}

	@Test
	void createNormalisesTheStartToTheFirstOfTheMonthAndStartsActive() {
		StaffLoan loan = create("10000", "2500", LocalDate.of(2026, 3, 25));

		assertThat(loan.getStartMonth()).isEqualTo(THIS_MONTH);
		assertThat(loan.getStatus()).isEqualTo(StaffLoanStatus.ACTIVE);
		assertThat(loan.outstanding()).isEqualByComparingTo("10000");
		assertThat(service.list(staff.getId(), StaffLoanStatus.ACTIVE)).hasSize(1);
		assertThat(service.listActive()).hasSize(1);
	}

	@Test
	void principalAndInstalmentMustBePositiveInstalmentNotAbovePrincipalAndTwoDecimals() {
		assertThatThrownBy(() -> create("0", "100", THIS_MONTH)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> create("1000", "0", THIS_MONTH)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> create("1000", "1000.01", THIS_MONTH)).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("cannot exceed");
		assertThatThrownBy(() -> create("1000.123", "100", THIS_MONTH)).isInstanceOf(InvalidRequestException.class);
		assertThat(create("1000", "1000", THIS_MONTH).getId()).isNotNull();
	}

	@Test
	void theStartMonthCannotBeBeforeTheCurrentMonth() {
		assertThatThrownBy(() -> create("1000", "100", LocalDate.of(2026, 2, 28))).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("before the current month");
		assertThat(create("1000", "100", LocalDate.of(2026, 4, 1)).getStartMonth()).isEqualTo(LocalDate.of(2026, 4, 1));
	}

	@Test
	void anUntouchedLoanCanBeCancelled() {
		StaffLoan loan = create("1000", "100", THIS_MONTH);

		assertThat(service.cancel(loan).getStatus()).isEqualTo(StaffLoanStatus.CANCELLED);
		assertThat(service.listActive()).isEmpty();
	}

	@Test
	void cancelIsRefusedOnceSomethingHasBeenRecovered() {
		StaffLoan loan = create("1000", "100", THIS_MONTH);
		loan.recover(new BigDecimal("100"));
		loanRepository.save(loan);

		assertThatThrownBy(() -> service.cancel(loan)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already has recoveries");
	}

	@Test
	void closeNeedsANoteAndOnlyWorksOnAnActiveLoan() {
		StaffLoan loan = create("1000", "100", THIS_MONTH);

		assertThatThrownBy(() -> service.close(loan, " ")).isInstanceOf(InvalidRequestException.class);
		StaffLoan closed = service.close(loan, "Settled in cash");
		assertThat(closed.getStatus()).isEqualTo(StaffLoanStatus.CLOSED);
		assertThat(closed.getCloseNote()).isEqualTo("Settled in cash");
		assertThatThrownBy(() -> service.close(loan, "again")).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> service.cancel(loan)).isInstanceOf(IllegalStateException.class);
	}

	@Test
	void reversingMoreThanWasRecoveredIsRefusedInsteadOfClamping() {
		StaffLoan loan = new StaffLoan(null, StaffLoanType.LOAN, new BigDecimal("1000"), new BigDecimal("100"),
				LocalDate.of(2026, 3, 1), null);
		loan.recover(new BigDecimal("100"));

		assertThatThrownBy(() -> loan.reverseRecovery(new BigDecimal("150")))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("only 100");
		assertThat(loan.getRecoveredAmount()).isEqualByComparingTo("100");

		loan.reverseRecovery(new BigDecimal("100"));
		assertThat(loan.getRecoveredAmount()).isEqualByComparingTo("0");
	}
}
