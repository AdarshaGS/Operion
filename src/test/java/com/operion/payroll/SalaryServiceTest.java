package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import tools.jackson.databind.ObjectMapper;

/** Component catalog rules (#222) and effective-dated salary structures (#221). */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SalaryServiceTest {

	@Autowired private SalaryComponentRepository componentRepository;
	@Autowired private SalaryStructureRepository structureRepository;
	@Autowired private SalaryStructureLineRepository lineRepository;
	@Autowired private PayslipRepository payslipRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private PlatformTransactionManager transactionManager;

	private SalaryService salaryService;
	private final com.operion.calendar.WorkingDayService workingDays = org.mockito.Mockito.mock(com.operion.calendar.WorkingDayService.class);
	private StaffProfile staff;

	@BeforeEach
	void setUp() {
		org.mockito.Mockito.when(workingDays.today()).thenReturn(LocalDate.of(2026, 6, 15));
		Organisation organisation = organisationRepository.save(
				new Organisation("Test School", "Test School Trust", "pr-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		salaryService = transactional(new SalaryService(componentRepository, structureRepository, lineRepository,
				new AuditLogService(auditLogRepository, new ObjectMapper()), payslipRepository, workingDays));

		Person person = personRepository.save(new Person("Asha", "Rao"));
		Designation designation = designationRepository.save(new Designation("Teacher"));
		staff = staffProfileRepository.save(new StaffProfile(person, null, "EMP-1", designation, null,
				LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
	}

	/** Wrapped the way Spring does in the running app, so a refused call rolls back what it had saved. */
	private <T> T transactional(T service) {
		ProxyFactory proxyFactory = new ProxyFactory(service);
		proxyFactory.setProxyTargetClass(true);
		proxyFactory.addAdvice(new TransactionInterceptor(transactionManager, new AnnotationTransactionAttributeSource()));
		@SuppressWarnings("unchecked")
		T proxy = (T) proxyFactory.getProxy();
		return proxy;
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void componentNamesAreUniqueCaseInsensitivelyAndInactiveOnesCannotJoinNewStructures() {
		SalaryComponent housing = salaryService.createComponent("Housing", ComponentType.EARNING, CalculationBasis.FLAT);
		assertThatThrownBy(() -> salaryService.createComponent(" housing ", ComponentType.EARNING, CalculationBasis.FLAT))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already exists");

		salaryService.changeComponentStatus(housing, SalaryComponentStatus.INACTIVE);
		List<SalaryService.LineInput> lines = List.of(new SalaryService.LineInput(housing, BigDecimal.TEN));
		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(1000), lines))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("inactive");
		assertThat(structureRepository.findAll()).isEmpty();
	}

	@Test
	void newStructureMustTakeEffectAfterTheLatestAndHistoryIsPreserved() {
		SalaryComponent pf = salaryService.createComponent("Fund", ComponentType.DEDUCTION, CalculationBasis.PERCENT_OF_BASIC);
		salaryService.createStructure(staff, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(30000),
				List.of(new SalaryService.LineInput(pf, BigDecimal.valueOf(12))));

		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(1), List.of()))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("after the current one");
		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2025, 1, 1), BigDecimal.valueOf(1), List.of()))
				.isInstanceOf(IllegalStateException.class);

		salaryService.createStructure(staff, LocalDate.of(2026, 4, 1), BigDecimal.valueOf(35000), List.of());

		assertThat(salaryService.historyFor(staff.getId())).extracting(SalaryStructure::getBasicAmount)
				.extracting(BigDecimal::intValue).containsExactly(35000, 30000);
		// The old row is untouched, and the structure in force depends on the date asked about.
		assertThat(salaryService.structureInForce(staff.getId(), LocalDate.of(2025, 12, 1)).orElseThrow().getBasicAmount()
				.intValue()).isEqualTo(30000);
		assertThat(salaryService.structureInForce(staff.getId(), LocalDate.of(2026, 4, 1)).orElseThrow().getBasicAmount()
				.intValue()).isEqualTo(35000);
		assertThat(salaryService.structureInForce(staff.getId(), LocalDate.of(2025, 5, 31))).isEmpty();
	}

	@Test
	void duplicateComponentsAndOutOfRangePercentagesAreRejected() {
		SalaryComponent bonus = salaryService.createComponent("Bonus", ComponentType.EARNING, CalculationBasis.PERCENT_OF_BASIC);

		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(1000),
				List.of(new SalaryService.LineInput(bonus, BigDecimal.ONE), new SalaryService.LineInput(bonus, BigDecimal.TEN))))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("twice");
		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(1000),
				List.of(new SalaryService.LineInput(bonus, BigDecimal.valueOf(101)))))
				.isInstanceOf(com.operion.common.InvalidRequestException.class);
	}

	@Test
	void basicMustBePositiveAndMoneyAmountsAreLimitedToTwoDecimals() {
		LocalDate from = LocalDate.of(2025, 6, 1);
		assertThatThrownBy(() -> salaryService.createStructure(staff, from, BigDecimal.ZERO, List.of()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("greater than zero");
		assertThatThrownBy(() -> salaryService.createStructure(staff, from, new BigDecimal("100.005"), List.of()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("2 decimal places");

		SalaryComponent housing = salaryService.createComponent("Housing", ComponentType.EARNING, CalculationBasis.FLAT);
		assertThatThrownBy(() -> salaryService.createStructure(staff, from, BigDecimal.valueOf(1000),
				List.of(new SalaryService.LineInput(housing, new BigDecimal("50.001")))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("2 decimal places");
		assertThat(structureRepository.findAll()).isEmpty();

		// Trailing zeros are not extra precision.
		salaryService.createStructure(staff, from, new BigDecimal("1000.500"),
				List.of(new SalaryService.LineInput(housing, new BigDecimal("50.100"))));
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void percentageLinesKeepUpToFourDecimals() {
		SalaryComponent fund = salaryService.createComponent("Fund", ComponentType.DEDUCTION, CalculationBasis.PERCENT_OF_BASIC);
		LocalDate from = LocalDate.of(2025, 6, 1);

		assertThatThrownBy(() -> salaryService.createStructure(staff, from, BigDecimal.valueOf(1000),
				List.of(new SalaryService.LineInput(fund, new BigDecimal("33.33333")))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("4 decimal places");

		salaryService.createStructure(staff, from, BigDecimal.valueOf(1000),
				List.of(new SalaryService.LineInput(fund, new BigDecimal("33.3333"))));
		assertThat(lineRepository.findAll()).extracting(SalaryStructureLine::getValue)
				.containsExactly(new BigDecimal("33.3333"));
	}

	@Test
	void arrearsUseTheOrganisationsToday_notTheServerClock() {
		SalaryComponent housing = salaryService.createComponent("Housing", ComponentType.EARNING, CalculationBasis.FLAT);
		salaryService.createStructure(staff, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(1000), List.of());
		List<SalaryService.LineInput> lines = List.of(new SalaryService.LineInput(housing, BigDecimal.valueOf(50)));

		// "Today" is 15 June 2026: June itself is not a past month, May is (and then fails only for lack of a payslip).
		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2026, 6, 1), BigDecimal.valueOf(2000), lines, true))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("past month");
		assertThatThrownBy(() -> salaryService.createStructure(staff, LocalDate.of(2026, 5, 1), BigDecimal.valueOf(2000), lines, true))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("no finalized payslip");
	}

	private StaffProfile another(String code) {
		return staffProfileRepository.save(new StaffProfile(personRepository.save(new Person(code, "Test")), null, code,
				staff.getDesignation(), null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
	}

	@Test
	void bulkCreateMakesAStructureForEachAndSkipsStaffWhoAlreadyHaveOne() {
		StaffProfile second = another("EMP-2");
		StaffProfile third = another("EMP-3");
		salaryService.createStructure(third, LocalDate.of(2025, 1, 1), BigDecimal.valueOf(10), List.of());
		SalaryComponent housing = salaryService.createComponent("Housing", ComponentType.EARNING, CalculationBasis.FLAT);

		SalaryService.BulkResult result = salaryService.createStructures(List.of(staff, second, third),
				LocalDate.of(2026, 1, 1), BigDecimal.valueOf(25000),
				List.of(new SalaryService.LineInput(housing, BigDecimal.valueOf(2000))), true);

		assertThat(result.created()).isEqualTo(2);
		assertThat(result.skipped()).extracting(SalaryService.BulkSkip::staffProfileId).containsExactly(third.getId());
		assertThat(salaryService.historyFor(staff.getId())).hasSize(1);
		assertThat(salaryService.historyFor(second.getId()).get(0).getArrearsFromMonth()).isNull();
		assertThat(salaryService.historyFor(third.getId())).hasSize(1);
		assertThat(auditLogRepository.findAll()).extracting(log -> log.getAction()).contains("BULK_CREATE");
	}

	@Test
	void bulkCreateRollsBackEverythingWhenOneStaffFailsValidation() {
		StaffProfile second = another("EMP-2");
		salaryService.createStructure(second, LocalDate.of(2026, 1, 1), BigDecimal.valueOf(10), List.of());

		assertThatThrownBy(() -> salaryService.createStructures(List.of(staff, second), LocalDate.of(2026, 1, 1),
				BigDecimal.valueOf(25000), List.of(), false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("after the current one");

		assertThat(salaryService.historyFor(staff.getId())).isEmpty();
	}

	@Test
	void bulkCreateInOneOrganisationNeverSeesAnotherOrganisationsStaff() {
		StaffProfile mine = staff;
		Organisation other = organisationRepository.save(new Organisation("Other", "Other Trust", "po-" + System.nanoTime()));
		TenantContext.set(other.getId(), null);
		assertThat(staffProfileRepository.findById(mine.getId())).isEmpty();
		assertThat(salaryService.staffIdsWithAnyStructure()).isEmpty();
	}
}
