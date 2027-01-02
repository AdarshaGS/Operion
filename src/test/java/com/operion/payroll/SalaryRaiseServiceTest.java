package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** The raise rules every kind of raise shares, through the general (not appraisal) raise. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SalaryRaiseServiceTest {

	@Autowired private SalaryComponentRepository componentRepository;
	@Autowired private SalaryStructureRepository structureRepository;
	@Autowired private SalaryStructureLineRepository lineRepository;
	@Autowired private PayslipRepository payslipRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private PlatformTransactionManager transactionManager;
	@Autowired private EntityManager entityManager;

	private final com.operion.calendar.WorkingDayService workingDays = mock(com.operion.calendar.WorkingDayService.class);
	private final CampusScope campusScope = mock(CampusScope.class);

	private SalaryService salaryService;
	private SalaryRaiseService service;
	private Designation designation;
	private SalaryComponent fund;

	@BeforeEach
	void setUp() {
		when(workingDays.today()).thenReturn(LocalDate.of(2027, 5, 15));
		when(campusScope.allows(any())).thenReturn(true);
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", "sr-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		salaryService = transactional(new SalaryService(componentRepository, structureRepository, lineRepository, audit, payslipRepository, workingDays));
		service = transactional(new SalaryRaiseService(staffProfileRepository, structureRepository, lineRepository, salaryService, campusScope, audit,
				entityManager));
		designation = designationRepository.save(new Designation("Teacher"));
		fund = salaryService.createComponent("Fund", ComponentType.DEDUCTION, CalculationBasis.PERCENT_OF_BASIC);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private <T> T transactional(T target) {
		ProxyFactory proxyFactory = new ProxyFactory(target);
		proxyFactory.setProxyTargetClass(true);
		proxyFactory.addAdvice(new TransactionInterceptor(transactionManager, new AnnotationTransactionAttributeSource()));
		@SuppressWarnings("unchecked")
		T proxy = (T) proxyFactory.getProxy();
		return proxy;
	}

	private StaffProfile staff(String first, Campus campus) {
		return staffProfileRepository.save(new StaffProfile(personRepository.save(new Person(first, "Rao")), campus, "E-" + first, designation, null,
				LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
	}

	private StaffProfile staffWithStructure(String first, int basic) {
		StaffProfile s = staff(first, null);
		salaryService.createStructure(s, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(basic), List.of(new SalaryService.LineInput(fund, BigDecimal.valueOf(12))));
		return s;
	}

	private static SalaryRaiseService.Item item(StaffProfile s, String current, String next) {
		return new SalaryRaiseService.Item(s.getId(), new BigDecimal(current), new BigDecimal(next));
	}

	private static final LocalDate FROM = LocalDate.of(2027, 6, 1);

	@Test
	void aBulkRaiseCreatesANewVersionForEachAndCarriesTheComponentsOver() {
		StaffProfile a = staffWithStructure("Asha", 30000);
		StaffProfile b = staffWithStructure("Bina", 20000);

		int applied = service.applyGeneral(List.of(item(b, "20000", "22000.50"), item(a, "30000", "36000")), FROM, false);

		assertThat(applied).isEqualTo(2);
		SalaryStructure newest = salaryService.historyFor(a.getId()).get(0);
		assertThat(newest.getBasicAmount()).isEqualByComparingTo("36000");
		assertThat(salaryService.linesOf(newest)).singleElement().satisfies(line -> {
			assertThat(line.getComponent().getId()).isEqualTo(fund.getId());
			assertThat(line.getValue()).isEqualByComparingTo("12");
		});
		assertThat(salaryService.historyFor(b.getId()).get(0).getBasicAmount()).isEqualByComparingTo("22000.50");
		assertThat(auditLogRepository.findAll().stream().filter(l -> "RAISE".equals(l.getAction())).count()).isEqualTo(2);
	}

	@Test
	void oneBadRowSavesNothingAndNamesThePerson() {
		StaffProfile a = staffWithStructure("Asha", 30000);
		StaffProfile b = staffWithStructure("Bina", 20000);

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "36000"), item(b, "20000", "19000")), FROM, false))
				.isInstanceOf(InvalidRequestException.class).hasMessage("Bina Rao: The new basic must be higher than the current basic of 20000.00");

		assertThat(structureRepository.findAll()).hasSize(2);
	}

	@Test
	void everyBadRowIsListedAndMoreThanTenAreSummarised() {
		List<SalaryRaiseService.Item> items = new ArrayList<>();
		for (int i = 0; i < 12; i++) {
			StaffProfile s = staffWithStructure("P" + (char) ('a' + i), 1000);
			items.add(item(s, "1000", "900"));
		}

		assertThatThrownBy(() -> service.applyGeneral(items, FROM, false)).isInstanceOf(InvalidRequestException.class)
				.satisfies(e -> {
					assertThat(e.getMessage().lines().count()).isEqualTo(11);
					assertThat(e.getMessage()).endsWith("and 2 more");
				});
		assertThat(structureRepository.findAll()).hasSize(12);
	}

	@Test
	void aPersonListedTwiceIsRefusedBeforeAnythingIsChecked() {
		StaffProfile a = staffWithStructure("Asha", 30000);

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "31000"), item(a, "30000", "32000")), FROM, false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("only once");
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void moreThanFiveHundredRowsAreRefused() {
		List<SalaryRaiseService.Item> items = new ArrayList<>();
		for (long i = 1; i <= 501; i++) {
			items.add(new SalaryRaiseService.Item(i, BigDecimal.ONE, BigDecimal.TEN));
		}
		assertThatThrownBy(() -> service.applyGeneral(items, FROM, false)).isInstanceOf(InvalidRequestException.class).hasMessageContaining("500");
		assertThatThrownBy(() -> service.applyGeneral(List.of(), FROM, false)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aStaleCurrentBasicIsRefused() {
		StaffProfile a = staffWithStructure("Asha", 30000);

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "29000", "36000")), FROM, false)).isInstanceOf(InvalidRequestException.class)
				.hasMessage("Asha Rao: The salary changed since this list was loaded");
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void theCurrentBasicTheClientSendsIsNeverUsedInTheCalculation() {
		StaffProfile a = staffWithStructure("Asha", 30000);

		service.applyGeneral(List.of(item(a, "30000.00", "30000.01")), FROM, false);

		assertThat(salaryService.historyFor(a.getId()).get(0).getBasicAmount()).isEqualByComparingTo("30000.01");
	}

	@Test
	void aBasicWithMoreThanTwoDecimalsOrTooLargeOrNotHigherIsRefused() {
		StaffProfile a = staffWithStructure("Asha", 30000);

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "30000.001")), FROM, false)).hasMessageContaining("2 decimal places");
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "1000000000000")), FROM, false)).hasMessageContaining("cannot be more than");
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "30000")), FROM, false)).hasMessageContaining("higher");
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "29999")), FROM, false)).hasMessageContaining("higher");
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void theDateMustBeAfterTheCurrentStructureEvenAFutureOne() {
		StaffProfile a = staffWithStructure("Asha", 30000);
		salaryService.createStructure(a, LocalDate.of(2027, 9, 1), BigDecimal.valueOf(32000), List.of());

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "32000", "40000")), LocalDate.of(2027, 9, 1), false))
				.hasMessageContaining("after the current salary structure");
		assertThat(structureRepository.findAll()).hasSize(2);
	}

	@Test
	void aPersonWithoutAStructureWhoLeftOrWithAnInactiveComponentIsBlocked() {
		StaffProfile none = staff("Nora", null);
		StaffProfile left = staffWithStructure("Lena", 30000);
		left.changeStatus(com.operion.hr.StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(left);
		StaffProfile inactive = staffWithStructure("Ines", 30000);
		salaryService.changeComponentStatus(fund, SalaryComponentStatus.INACTIVE);

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(none, "1", "2")), FROM, false)).hasMessage("Nora Rao: This person has no salary structure yet. Set one up in payroll first");
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(left, "30000", "31000")), FROM, false)).hasMessageContaining("no longer active");
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(inactive, "30000", "31000")), FROM, false)).hasMessageContaining("Fund").hasMessageContaining("inactive");
		assertThat(service.candidates(null)).extracting(SalaryRaiseService.Candidate::name, SalaryRaiseService.Candidate::blockedReason)
				.contains(org.assertj.core.groups.Tuple.tuple("Ines Rao", "The salary component Fund is inactive. Activate it, or give this person a new salary structure without it, then confirm the raise"));
	}

	@Test
	void arrearsRulesAreCheckedPerPersonAndNothingIsSaved() {
		StaffProfile a = staffWithStructure("Asha", 30000);
		StaffProfile b = staffWithStructure("Bina", 20000);

		// A future month is refused by the salary rule, a past month with no finalized payslip by the other.
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "31000"), item(b, "20000", "21000")), FROM, true))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("Asha Rao: Arrears can only be paid").hasMessageContaining("Bina Rao: Arrears can only be paid");
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "31000")), LocalDate.of(2027, 3, 1), true))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("Asha Rao: There is no finalized payslip");
		assertThat(structureRepository.findAll()).hasSize(2);
	}

	@Test
	void aPersonOfAnotherCampusIsNotFound() {
		Campus other = campusRepository.save(new Campus("North", "N1"));
		StaffProfile there = staff("Omar", other);
		salaryService.createStructure(there, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(1000), List.of());
		StaffProfile here = staffWithStructure("Asha", 30000);
		when(campusScope.allows(other.getId())).thenReturn(false);

		assertThatThrownBy(() -> service.applyGeneral(List.of(item(here, "30000", "31000"), item(there, "1000", "2000")), FROM, false))
				.isInstanceOf(IllegalArgumentException.class).hasMessageContaining("No staff member");
		assertThat(service.candidates(null)).extracting(SalaryRaiseService.Candidate::name).containsExactly("Asha Rao");
		assertThat(structureRepository.findAll()).hasSize(2);
	}

	@Test
	void aStaffRowLoadedBeforeTheLockDoesNotSupplyTheCheckedStatus() {
		StaffProfile a = staffWithStructure("Asha", 30000);
		TransactionTemplate template = new TransactionTemplate(transactionManager);

		assertThatThrownBy(() -> template.executeWithoutResult(status -> {
			StaffProfile cached = staffProfileRepository.findById(a.getId()).orElseThrow();
			assertThat(cached.getStatus()).isEqualTo(com.operion.hr.StaffProfileStatus.ACTIVE);
			// Someone else commits a change after this transaction read the row.
			entityManager.createNativeQuery("update staff_profiles set status = 'RESIGNED' where id = :id").setParameter("id", a.getId()).executeUpdate();
			service.applyGeneral(List.of(item(a, "30000", "31000")), FROM, false);
		})).isInstanceOf(InvalidRequestException.class).hasMessageContaining("no longer active");
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void anotherOrganisationCanNeitherSeeNorRaiseTheStaff() {
		StaffProfile a = staffWithStructure("Asha", 30000);
		Long own = TenantContext.getOrganisationId();
		Organisation other = organisationRepository.save(new Organisation("Other School", "Other Trust", "sr-other-" + System.nanoTime()));

		TenantContext.set(other.getId(), null);
		assertThat(service.candidates(null)).isEmpty();
		assertThatThrownBy(() -> service.applyGeneral(List.of(item(a, "30000", "36000")), FROM, false)).isInstanceOf(RuntimeException.class);
		assertThat(structureRepository.findAll()).isEmpty();

		TenantContext.set(own, null);
		assertThat(service.candidates(null)).extracting(SalaryRaiseService.Candidate::staffProfileId).containsExactly(a.getId());
		assertThat(salaryService.historyFor(a.getId())).singleElement().satisfies(s -> assertThat(s.getBasicAmount()).isEqualByComparingTo("30000"));
	}
}
