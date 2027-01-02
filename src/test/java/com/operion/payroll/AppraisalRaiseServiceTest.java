package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import com.operion.audit.AuditLog;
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
import com.operion.performance.AppraisalCycleStatus;
import com.operion.performance.AppraisalService;
import com.operion.performance.ManagerRatingPolicy;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.AdditionalAnswers;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import tools.jackson.databind.ObjectMapper;

/** Bulk raises after an appraisal cycle closes: blocked versus not eligible, the owner override, all or nothing, and the campus limit. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AppraisalRaiseServiceTest {

	private static final Long CYCLE = 7L;
	private static final LocalDate FROM = LocalDate.of(2027, 6, 1);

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
	@Autowired private AppraisalRaiseRepository raiseRepository;
	@Autowired private PlatformTransactionManager transactionManager;
	@Autowired private EntityManager entityManager;

	private final AppraisalService appraisalService = mock(AppraisalService.class);
	private final ManagerRatingPolicy policy = mock(ManagerRatingPolicy.class);
	private final CampusScope campusScope = mock(CampusScope.class);
	private final com.operion.calendar.WorkingDayService workingDays = mock(com.operion.calendar.WorkingDayService.class);
	private final List<AppraisalService.RaiseBasis> bases = new ArrayList<>();

	private SalaryService salaryService;
	private AppraisalRaiseService service;
	private Designation designation;
	private SalaryComponent fund;
	private Person person;
	private StaffProfile staff;

	@BeforeEach
	void setUp() {
		when(workingDays.today()).thenReturn(LocalDate.of(2027, 5, 15));
		when(campusScope.allows(any())).thenReturn(true);
		when(policy.callerIsOwner()).thenReturn(false);
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", "ar-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		salaryService = transactional(new SalaryService(componentRepository, structureRepository, lineRepository, audit, payslipRepository, workingDays));
		service = buildService(raiseRepository);
		when(appraisalService.raiseBases(CYCLE)).thenAnswer(inv -> new ArrayList<>(bases));
		when(appraisalService.raiseBasis(anyLong(), anyLong())).thenAnswer(inv -> bases.stream().filter(b -> b.personId().equals(inv.getArgument(1)))
				.findFirst().orElseThrow(() -> new IllegalArgumentException("No person")));
		when(appraisalService.cycles()).thenReturn(List.of(new AppraisalService.CycleView(CYCLE, "FY 26-27", FROM, FROM, AppraisalCycleStatus.CLOSED)));
		designation = designationRepository.save(new Designation("Teacher"));
		fund = salaryService.createComponent("Fund", ComponentType.DEDUCTION, CalculationBasis.PERCENT_OF_BASIC);
		staff = member("Asha", 30000, true, 4.0, null);
		person = staff.getPerson();
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private AppraisalRaiseService buildService(AppraisalRaiseRepository repository) {
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		SalaryRaiseService shared = transactional(new SalaryRaiseService(staffProfileRepository, structureRepository, lineRepository, salaryService,
				campusScope, audit, entityManager));
		return transactional(new AppraisalRaiseService(appraisalService, staffProfileRepository, shared, repository, audit, policy, campusScope));
	}

	private <T> T transactional(T target) {
		ProxyFactory proxyFactory = new ProxyFactory(target);
		proxyFactory.setProxyTargetClass(true);
		proxyFactory.addAdvice(new TransactionInterceptor(transactionManager, new AnnotationTransactionAttributeSource()));
		@SuppressWarnings("unchecked")
		T proxy = (T) proxyFactory.getProxy();
		return proxy;
	}

	/** A person with a staff profile, a structure (when basic > 0) and a closed-cycle basis. */
	private StaffProfile member(String first, int basic, Boolean eligible, Double rating, Campus campus) {
		Person p = personRepository.save(new Person(first, "Rao"));
		StaffProfile s = staffProfileRepository.save(new StaffProfile(p, campus, "E-" + first, designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
		if (basic > 0) {
			salaryService.createStructure(s, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(basic), List.of(new SalaryService.LineInput(fund, BigDecimal.valueOf(12))));
		}
		bases.add(basis(p, first + " Rao", true, rating, eligible));
		return s;
	}

	private AppraisalService.RaiseBasis basis(Person p, String name, boolean closed, Double rating, Boolean eligible) {
		List<String> reasons = Boolean.FALSE.equals(eligible) ? List.of("Score 72.0%, needs 80%") : List.of();
		return new AppraisalService.RaiseBasis(p.getId(), name, "E", "Teacher", null, "All staff", "FY 26-27", closed, rating, eligible, reasons, new BigDecimal("8"));
	}

	private void replaceBasis(Person p, boolean closed, Double rating, Boolean eligible) {
		bases.removeIf(b -> b.personId().equals(p.getId()));
		bases.add(basis(p, p.getFirstName() + " Rao", closed, rating, eligible));
	}

	/** The audit entries of this test's raises (the database is shared between tests, so go through the raise ids). */
	private List<AuditLog> auditsOfRaises() {
		List<Long> ids = raiseRepository.findAll().stream().map(AppraisalRaise::getId).toList();
		return auditLogRepository.findAll().stream().filter(l -> "AppraisalRaise".equals(l.getEntityType()) && ids.contains(l.getEntityId())).toList();
	}

	private static AppraisalRaiseService.Row row(StaffProfile s, String current, String next, String reason) {
		return new AppraisalRaiseService.Row(s.getPerson().getId(), new BigDecimal(current), new BigDecimal(next), reason);
	}

	private int apply(AppraisalRaiseService.Row... rows) {
		return service.apply(CYCLE, FROM, false, List.of(rows));
	}

	@Test
	void aBulkRaiseCarriesComponentsOverRecordsEachAndAuditsEach() {
		StaffProfile second = member("Bina", 20000, true, null, null);

		int applied = apply(row(staff, "30000", "36000", "ignored"), row(second, "20000", "22000", null));

		assertThat(applied).isEqualTo(2);
		SalaryStructure newest = salaryService.historyFor(staff.getId()).get(0);
		assertThat(newest.getBasicAmount()).isEqualByComparingTo("36000");
		assertThat(salaryService.linesOf(newest)).singleElement().satisfies(line -> assertThat(line.getValue()).isEqualByComparingTo("12"));
		AppraisalRaise saved = raiseRepository.findByCycleIdAndPersonId(CYCLE, person.getId()).orElseThrow();
		assertThat(saved.getSalaryStructureId()).isEqualTo(newest.getId());
		assertThat(saved.getOldBasic()).isEqualByComparingTo("30000");
		assertThat(saved.getOverrideReason()).as("a reason sent for an eligible person is not stored").isNull();
		assertThat(raiseRepository.findAll()).hasSize(2);
		assertThat(auditsOfRaises()).hasSize(2);
	}

	@Test
	void anEligiblePersonWithoutAManagerRatingCanBeRaisedWhenTheGroupDoesNotRequireOne() {
		Person p = staff.getPerson();
		replaceBasis(p, true, null, true);

		assertThat(apply(row(staff, "30000", "31000", null))).isEqualTo(1);
	}

	@Test
	void oneBadRowSavesNothingAndNamesThePerson() {
		StaffProfile second = member("Bina", 20000, true, 3.0, null);

		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", null), row(second, "20000", "20000", null)))
				.isInstanceOf(InvalidRequestException.class).hasMessage("Bina Rao: The new basic must be higher than the current basic of 20000.00");

		assertThat(structureRepository.findAll()).hasSize(2);
		assertThat(raiseRepository.findAll()).isEmpty();
	}

	@Test
	void duplicatesOverFiveHundredStaleAmountsAndDatesAreRefused() {
		assertThatThrownBy(() -> apply(row(staff, "30000", "31000", null), row(staff, "30000", "32000", null))).hasMessageContaining("only once");
		List<AppraisalRaiseService.Row> many = new ArrayList<>();
		for (long i = 1; i <= 501; i++) {
			many.add(new AppraisalRaiseService.Row(i, BigDecimal.ONE, BigDecimal.TEN, null));
		}
		assertThatThrownBy(() -> service.apply(CYCLE, FROM, false, many)).isInstanceOf(InvalidRequestException.class).hasMessageContaining("500");
		assertThatThrownBy(() -> apply(row(staff, "29000", "36000", null))).hasMessage("Asha Rao: The salary changed since this list was loaded");
		assertThatThrownBy(() -> apply(row(staff, "30000", "30000.001", null))).hasMessageContaining("2 decimal places");
		assertThatThrownBy(() -> apply(row(staff, "30000", "25000", null))).hasMessageContaining("higher");
		assertThatThrownBy(() -> service.apply(CYCLE, LocalDate.of(2025, 6, 1), false, List.of(row(staff, "30000", "36000", null))))
				.hasMessageContaining("after the current salary structure");
		assertThat(structureRepository.findAll()).hasSize(1);
		assertThat(raiseRepository.findAll()).isEmpty();
	}

	@Test
	void anOpenCycleAndASecondRaiseAreBlockedForEveryone() {
		when(policy.callerIsOwner()).thenReturn(true);
		replaceBasis(person, false, null, null);
		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", "because"))).hasMessageContaining("still open");

		replaceBasis(person, true, 4.0, true);
		apply(row(staff, "30000", "36000", null));
		assertThatThrownBy(() -> service.apply(CYCLE, LocalDate.of(2027, 8, 1), false, List.of(row(staff, "36000", "40000", "because"))))
				.hasMessageContaining("already been confirmed");
		assertThat(raiseRepository.findAll()).hasSize(1);
		assertThat(service.view(CYCLE, person.getId()).applied()).isNotNull();
	}

	@Test
	void noProfileNotActiveNoStructureAndInactiveComponentAreBlocked() {
		when(policy.callerIsOwner()).thenReturn(true);
		Person ghost = personRepository.save(new Person("Gita", "Nair"));
		bases.add(basis(ghost, "Gita Nair", true, null, true));
		StaffProfile left = member("Lena", 30000, true, 3.0, null);
		left.changeStatus(com.operion.hr.StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(left);
		StaffProfile none = member("Nora", 0, true, 3.0, null);

		assertThatThrownBy(() -> service.apply(CYCLE, FROM, false, List.of(new AppraisalRaiseService.Row(ghost.getId(), BigDecimal.ONE, BigDecimal.TEN, "x"))))
				.hasMessage("Gita Nair: This person has no staff profile");
		assertThatThrownBy(() -> apply(row(left, "30000", "31000", "x"))).hasMessageContaining("Lena Rao: This person is no longer active staff");
		assertThatThrownBy(() -> apply(row(none, "1", "2", "x"))).hasMessageContaining("Nora Rao: This person has no salary structure yet");
		salaryService.changeComponentStatus(fund, SalaryComponentStatus.INACTIVE);
		assertThatThrownBy(() -> apply(row(staff, "30000", "31000", null))).hasMessageContaining("Fund").hasMessageContaining("inactive");
		assertThat(service.view(CYCLE, person.getId()).blockedReason()).contains("Fund");
		assertThat(raiseRepository.findAll()).isEmpty();
	}

	@Test
	void notEligibleIsRefusedForAPayrollManagerWhoIsNotTheOwnerEvenWithAReason() {
		replaceBasis(person, true, 2.0, false);
		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", "A good reason")))
				.hasMessage("Asha Rao: Only the school owner can give a raise to someone who is not eligible");
		replaceBasis(person, true, null, null);
		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", "A good reason"))).hasMessageContaining("Only the school owner");
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void theOwnerNeedsAReasonOfOneToFiveHundredCharacters() {
		when(policy.callerIsOwner()).thenReturn(true);
		replaceBasis(person, true, 2.0, false);

		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", null))).hasMessageContaining("A reason is needed");
		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", "   "))).hasMessageContaining("A reason is needed");
		assertThatThrownBy(() -> apply(row(staff, "30000", "36000", "x".repeat(501)))).hasMessageContaining("at most 500");
		assertThat(structureRepository.findAll()).hasSize(1);
		assertThat(apply(row(staff, "30000", "36000", "x".repeat(500)))).isEqualTo(1);
	}

	@Test
	void theOwnerRaisingSomeoneNotEligibleStoresAndAuditsTheReason() {
		when(policy.callerIsOwner()).thenReturn(true);
		replaceBasis(person, true, null, null);

		apply(row(staff, "30000", "36000", "  Took over the exam cell  "));

		assertThat(raiseRepository.findByCycleIdAndPersonId(CYCLE, person.getId()).orElseThrow().getOverrideReason()).isEqualTo("Took over the exam cell");
		assertThat(auditsOfRaises()).singleElement().satisfies(log -> assertThat(log.getAfterValue()).contains("Took over the exam cell"));
	}

	@Test
	void arrearsProblemsAreCollectedPerPersonWithoutSavingAnything() {
		StaffProfile second = member("Bina", 20000, true, 3.0, null);

		assertThatThrownBy(() -> service.apply(CYCLE, FROM, true, List.of(row(staff, "30000", "31000", null), row(second, "20000", "21000", null))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("Asha Rao: Arrears can only be paid").hasMessageContaining("Bina Rao: Arrears");
		assertThatThrownBy(() -> service.apply(CYCLE, LocalDate.of(2027, 3, 1), true, List.of(row(staff, "30000", "31000", null))))
				.hasMessageContaining("no finalized payslip");
		assertThat(structureRepository.findAll()).hasSize(2);
		assertThat(raiseRepository.findAll()).isEmpty();
	}

	@Test
	void aPersonOfAnotherCampusIsNotFoundAndNotListed() {
		Campus other = campusRepository.save(new Campus("North", "N1"));
		StaffProfile there = member("Omar", 10000, true, 3.0, other);
		when(campusScope.allows(other.getId())).thenReturn(false);

		assertThatThrownBy(() -> apply(row(staff, "30000", "31000", null), row(there, "10000", "11000", null)))
				.isInstanceOf(IllegalArgumentException.class).hasMessageContaining("No person");
		assertThatThrownBy(() -> service.view(CYCLE, there.getPerson().getId())).isInstanceOf(IllegalArgumentException.class);
		assertThat(service.candidates(CYCLE, null).candidates()).extracting(AppraisalRaiseService.Candidate::name).containsExactly("Asha Rao");
		assertThat(structureRepository.findAll()).hasSize(2);
	}

	@Test
	void candidatesCarryEligibilityBlockedReasonsTheCurrentBasicAndWhatWasApplied() {
		StaffProfile second = member("Bina", 20000, false, 3.0, null);
		apply(row(staff, "30000", "36000", null));

		AppraisalRaiseService.Candidates all = service.candidates(CYCLE, null);

		assertThat(all.closed()).isTrue();
		assertThat(all.callerIsOwner()).isFalse();
		AppraisalRaiseService.Candidate raised = all.candidates().stream().filter(c -> c.personId().equals(person.getId())).findFirst().orElseThrow();
		assertThat(raised.blockedReason()).contains("already");
		assertThat(raised.applied().newBasic()).isEqualByComparingTo("36000");
		assertThat(raised.currentBasic()).isEqualByComparingTo("36000");
		AppraisalRaiseService.Candidate open = all.candidates().stream().filter(c -> c.personId().equals(second.getPerson().getId())).findFirst().orElseThrow();
		assertThat(open.blockedReason()).isNull();
		assertThat(open.eligible()).isFalse();
		assertThat(open.reasons()).containsExactly("Score 72.0%, needs 80%");
		assertThat(open.currentBasic()).isEqualByComparingTo("20000");
		assertThat(open.raisePercent()).isEqualByComparingTo("8");
		assertThat(open.applied()).isNull();
	}

	@Test
	void theUniqueKeyIsTheLastGuardAndShowsAsAConflictNotAServerError() {
		AppraisalRaiseRepository blind = mock(AppraisalRaiseRepository.class, AdditionalAnswers.delegatesTo(raiseRepository));
		doReturn(List.of()).when(blind).findByCycleIdAndPersonIdIn(anyLong(), anyCollection());
		raiseRepository.save(new AppraisalRaise(CYCLE, person.getId(), staff.getId(), 1L, BigDecimal.ONE, BigDecimal.TEN, FROM));
		AppraisalRaiseService racing = buildService(blind);

		assertThatThrownBy(() -> racing.apply(CYCLE, FROM, false, List.of(row(staff, "30000", "31000", null))))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already been confirmed");
		assertThat(structureRepository.findAll()).hasSize(1);
	}

	@Test
	void anotherOrganisationCanNeitherSeeNorRepeatTheRaise() {
		Long own = TenantContext.getOrganisationId();
		apply(row(staff, "30000", "36000", null));
		StaffProfile unraised = member("Bina", 20000, true, 4.0, null);
		Organisation other = organisationRepository.save(new Organisation("Other School", "Other Trust", "ar-other-" + System.nanoTime()));

		TenantContext.set(other.getId(), null);
		assertThat(raiseRepository.findByCycleIdAndPersonId(CYCLE, person.getId())).isEmpty();
		assertThat(raiseRepository.findAll()).isEmpty();
		assertThatThrownBy(() -> apply(row(unraised, "20000", "22000", null))).isInstanceOf(RuntimeException.class);
		assertThat(structureRepository.findAll()).isEmpty();

		TenantContext.set(own, null);
		assertThat(raiseRepository.findAll()).hasSize(1);
		assertThat(salaryService.historyFor(unraised.getId())).hasSize(1);
	}

	@Test
	void aPersonWithoutAStaffProfileIsHiddenOutsideTheirCampus() {
		Person p = personRepository.save(new Person("Chitra", "Rao"));
		bases.add(new AppraisalService.RaiseBasis(p.getId(), "Chitra Rao", "E", "Teacher", 99L, "All staff", "FY 26-27", true, 4.0, true, List.of(), null));
		assertThat(service.view(CYCLE, p.getId()).name()).isEqualTo("Chitra Rao");

		when(campusScope.allows(99L)).thenReturn(false);
		assertThatThrownBy(() -> service.view(CYCLE, p.getId())).isInstanceOf(IllegalArgumentException.class);
	}
}
