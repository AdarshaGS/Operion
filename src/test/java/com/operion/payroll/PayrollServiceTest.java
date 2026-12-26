package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationRepository;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.organisation.OrganisationConfiguration;
import com.operion.organisation.OrganisationConfigurationRepository;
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

/** Payroll run generation, the draft/finalized lock, and correction runs (#223). */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PayrollServiceTest {

	private static final YearMonth MARCH = YearMonth.of(2026, 3);
	private static final Long PREPARER = 11L;
	private static final Long REVIEWER = 12L;

	@Autowired private SalaryComponentRepository componentRepository;
	@Autowired private SalaryStructureRepository structureRepository;
	@Autowired private SalaryStructureLineRepository structureLineRepository;
	@Autowired private PayrollRunRepository runRepository;
	@Autowired private PayslipRepository payslipRepository;
	@Autowired private PayslipLineRepository payslipLineRepository;
	@Autowired private TeacherAssignmentRepository teacherAssignmentRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private OrganisationConfigurationRepository configurationRepository;
	@Autowired private GlobalConfigurationRepository globalConfigurationRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private StaffLoanRepository loanRepository;
	@Autowired private StaffLoanRecoveryRepository recoveryRepository;
	@Autowired private PayrollStatutorySettingsRepository statutorySettingsRepository;
	@Autowired private PtSlabRepository ptSlabRepository;
	@Autowired private TdsSettingsRepository tdsSettingsRepository;
	@Autowired private TdsSlabRepository tdsSlabRepository;
	@Autowired private StaffStatutoryDetailRepository statutoryDetailRepository;
	@Autowired private PlatformTransactionManager transactionManager;

	private UnpaidDaysCalculator calculator;
	private Long organisationId;
	private SalaryService salaryService;
	private PayrollService payrollService;
	private StaffLoanService loanService;
	private StatutorySettingsService statutorySettingsService;
	private StaffStatutoryDetailService statutoryDetailService;
	private TdsService tdsService;
	private GlobalConfigurationService globalConfigurationService;
	private StaffProfile asha;
	private StaffProfile bala;

	@BeforeEach
	void setUp() {
		Organisation organisation = organisationRepository.save(
				new Organisation("Test School", "Test School Trust", "pp-" + System.nanoTime()));
		organisationId = organisation.getId();
		TenantContext.set(organisationId, PREPARER);
		configurationRepository.save(new OrganisationConfiguration(organisationId, null));
		calculator = org.mockito.Mockito.mock(UnpaidDaysCalculator.class);
		autoUnpaid("0.0");
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		globalConfigurationService = new GlobalConfigurationService(globalConfigurationRepository, audit);
		salaryService = new SalaryService(componentRepository, structureRepository, structureLineRepository, audit, payslipRepository, workingDays());
		com.operion.calendar.WorkingDayService loanDays = org.mockito.Mockito.mock(com.operion.calendar.WorkingDayService.class);
		org.mockito.Mockito.when(loanDays.today()).thenReturn(LocalDate.of(2026, 3, 10));
		loanService = new StaffLoanService(loanRepository, recoveryRepository, audit, loanDays);
		statutorySettingsService = new StatutorySettingsService(statutorySettingsRepository, ptSlabRepository, audit);
		statutoryDetailService = new StaffStatutoryDetailService(statutoryDetailRepository, audit);
		tdsService = transactional(new TdsService(tdsSettingsRepository, tdsSlabRepository, payslipRepository, payslipLineRepository,
				statutoryDetailService, audit));
		payrollService = transactional(new PayrollService(runRepository, payslipRepository, payslipLineRepository,
				staffProfileRepository, teacherAssignmentRepository, salaryService, audit,
				globalConfigurationService, workingDays(), calculator, loanService, statutorySettingsService, statutoryDetailService, tdsService));

		Designation designation = designationRepository.save(new Designation("Teacher"));
		asha = staffProfileRepository.save(new StaffProfile(personRepository.save(new Person("Asha", "Rao")), null,
				"EMP-1", designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
		bala = staffProfileRepository.save(new StaffProfile(personRepository.save(new Person("Bala", "Iyer")), null,
				"EMP-2", designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));

		SalaryComponent housing = salaryService.createComponent("Housing", ComponentType.EARNING, CalculationBasis.FLAT);
		SalaryComponent fund = salaryService.createComponent("Fund", ComponentType.DEDUCTION, CalculationBasis.PERCENT_OF_BASIC);
		salaryService.createStructure(asha, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(30000),
				List.of(new SalaryService.LineInput(housing, BigDecimal.valueOf(5000)),
						new SalaryService.LineInput(fund, BigDecimal.valueOf(12))));
		// bala has no structure at all.
	}

	/**
	 * The service is built with {@code new}, so wrap it the way Spring does in the running app: every
	 * public method takes the month's pessimistic lock, which needs a transaction, and a refused call
	 * rolls back. (The concurrency the lock guards against is not exercised here.)
	 */
	private <T> T transactional(T service) {
		ProxyFactory proxyFactory = new ProxyFactory(service);
		proxyFactory.setProxyTargetClass(true);
		proxyFactory.addAdvice(new TransactionInterceptor(transactionManager, new AnnotationTransactionAttributeSource()));
		@SuppressWarnings("unchecked")
		T proxy = (T) proxyFactory.getProxy();
		return proxy;
	}

	/** The review step: the preparer submits, a different user approves; the preparer is the actor again afterwards. */
	private PayrollRun finalizeRun(PayrollRun run) {
		payrollService.submit(run);
		TenantContext.set(organisationId, REVIEWER);
		try {
			return payrollService.approve(run, null);
		}
		finally {
			TenantContext.set(organisationId, PREPARER);
		}
	}

	private void requireSecondApprover(boolean required) {
		globalConfigurationService.update(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED.name(), Boolean.toString(required));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void generateComputesNetFromStructureAndSkipsStaffWithoutOne() {
		PayrollRun run = payrollService.generate(MARCH);

		List<Payslip> payslips = payrollService.payslipsOf(run);
		assertThat(payslips).hasSize(1);
		Payslip slip = payslips.get(0);
		assertThat(slip.getStaffName()).isEqualTo("Asha Rao");
		assertThat(slip.getGrossEarnings()).isEqualByComparingTo("35000.00");
		assertThat(slip.getTotalDeductions()).isEqualByComparingTo("3600.00");
		assertThat(slip.getNetPay()).isEqualByComparingTo("31400.00");
		assertThat(payrollService.linesOf(slip)).extracting(PayslipLine::getLabel)
				.containsExactly("Basic", "Housing", "Fund");
	}

	@Test
	void staffWhoJoinAfterTheMonthEndAreLeftOut() {
		StaffProfile late = staffProfileRepository.save(new StaffProfile(personRepository.save(new Person("Late", "Joiner")),
				null, "EMP-3", asha.getDesignation(), null, LocalDate.of(2026, 4, 5), EmploymentType.PERMANENT));
		salaryService.createStructure(late, LocalDate.of(2026, 4, 5), BigDecimal.valueOf(20000), List.of());

		assertThat(payrollService.payslipsOf(payrollService.generate(MARCH))).extracting(Payslip::getStaffName)
				.containsExactly("Asha Rao");
	}

	private StaffProfile staffWithStructure(String code, LocalDate joining, LocalDate leaving, StaffProfileStatus status) {
		StaffProfile staff = new StaffProfile(personRepository.save(new Person(code, "Test")), null, code,
				asha.getDesignation(), null, joining, EmploymentType.PERMANENT);
		if (leaving != null) {
			staff.markLeft(status, leaving);
		}
		staff = staffProfileRepository.save(staff);
		SalaryComponent housing = componentRepository.findAll().stream().filter(c -> c.getName().equals("Housing")).findFirst().orElseThrow();
		salaryService.createStructure(staff, LocalDate.of(2025, 1, 1), BigDecimal.valueOf(31000),
				List.of(new SalaryService.LineInput(housing, BigDecimal.valueOf(3100))));
		return staff;
	}

	private Payslip slipOf(PayrollRun run, String name) {
		return payrollService.payslipsOf(run).stream().filter(p -> p.getStaffName().startsWith(name)).findFirst().orElseThrow();
	}

	private StaffProfile staffWithoutStructure(String code, LocalDate joining) {
		return staffProfileRepository.save(new StaffProfile(personRepository.save(new Person(code, "Test")), null, code,
				asha.getDesignation(), null, joining, EmploymentType.PERMANENT));
	}

	private void giveStructure(StaffProfile staff) {
		salaryService.createStructure(staff, LocalDate.of(2025, 1, 1), BigDecimal.valueOf(20000), List.of());
	}

	@Test
	void previewAndRunListWhoWasLeftOutAndWhy() {
		StaffProfile legacyLeaver = staffWithStructure("Legacy", LocalDate.of(2025, 1, 1), null, null);
		legacyLeaver.changeStatus(StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(legacyLeaver);
		staffWithoutStructure("Future", LocalDate.of(2026, 4, 1));

		PayrollService.RunPreview preview = payrollService.previewRun(MARCH);

		assertThat(preview.includedCount()).isEqualTo(1);
		assertThat(preview.skippedStaff()).extracting(PayrollService.SkippedStaff::employeeCode,
				PayrollService.SkippedStaff::reason)
				.containsExactlyInAnyOrder(tuple("EMP-2", PayrollService.SkipReason.NO_SALARY_STRUCTURE),
						tuple("Legacy", PayrollService.SkipReason.LEFT_WITHOUT_DATE));
		PayrollRun run = payrollService.generate(MARCH);
		assertThat(payrollService.skippedStaff(run)).extracting(PayrollService.SkippedStaff::employeeCode)
				.containsExactlyInAnyOrder("EMP-2", "Legacy");
	}

	@Test
	void recalculateAddsNewlyEligibleStaffAndKeepsAdjustmentsOfThoseWhoStay() {
		PayrollRun run = payrollService.generate(MARCH);
		payrollService.addAdjustment(slipOf(run, "Asha"), "Bonus", ComponentType.EARNING, BigDecimal.valueOf(500));
		giveStructure(bala);

		payrollService.recalculateDraft(run);

		assertThat(payrollService.payslipsOf(run)).extracting(Payslip::getStaffName).containsExactly("Asha Rao", "Bala Iyer");
		assertThat(slipOf(run, "Asha").getGrossEarnings()).isEqualByComparingTo("35500.00");
		assertThat(slipOf(run, "Bala").getGrossEarnings()).isEqualByComparingTo("20000.00");
		assertThat(payrollService.skippedStaff(run)).isEmpty();
	}

	@Test
	void recalculateDropsStaffWhoAreNoLongerEligible() {
		giveStructure(bala);
		PayrollRun run = payrollService.generate(MARCH);
		assertThat(payrollService.payslipsOf(run)).hasSize(2);
		bala.changeStatus(StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(bala);

		payrollService.recalculateDraft(run);

		assertThat(payrollService.payslipsOf(run)).extracting(Payslip::getStaffName).containsExactly("Asha Rao");
		assertThat(payrollService.skippedStaff(run)).extracting(PayrollService.SkippedStaff::reason)
				.containsExactly(PayrollService.SkipReason.LEFT_WITHOUT_DATE);
	}

	@Test
	void aMidMonthJoinerIsIncludedAndProrated() {
		staffWithStructure("Joiner", LocalDate.of(2026, 3, 11), null, null);

		Payslip slip = slipOf(payrollService.generate(MARCH), "Joiner");

		assertThat(slip.getCalendarDays()).isEqualTo(31);
		assertThat(slip.getPayableDays()).isEqualByComparingTo("21");
		assertThat(payrollService.linesOf(slip)).extracting(PayslipLine::getAmount)
				.usingComparatorForType(BigDecimal::compareTo, BigDecimal.class)
				.containsExactly(new BigDecimal("21000.00"), new BigDecimal("2100.00"));
		assertThat(slip.getGrossEarnings()).isEqualByComparingTo("23100.00");
		// A full-month colleague is untouched.
		assertThat(slipOf(payrollService.generate(YearMonth.of(2026, 2)), "Asha").getPayableDays()).isEqualByComparingTo("28");
	}

	@Test
	void aLeaverInTheMonthIsIncludedAndProratedEvenThoughResigned() {
		staffWithStructure("Leaver", LocalDate.of(2025, 1, 1), LocalDate.of(2026, 3, 10), StaffProfileStatus.RESIGNED);

		Payslip slip = slipOf(payrollService.generate(MARCH), "Leaver");

		assertThat(slip.getPayableDays()).isEqualByComparingTo("10");
		assertThat(slip.getGrossEarnings()).isEqualByComparingTo("11000.00");
	}

	@Test
	void aLeaverWhoLeftBeforeTheMonthIsExcluded() {
		staffWithStructure("Gone", LocalDate.of(2025, 1, 1), LocalDate.of(2026, 2, 28), StaffProfileStatus.TERMINATED);

		assertThat(payrollService.payslipsOf(payrollService.generate(MARCH))).extracting(Payslip::getStaffName)
				.containsExactly("Asha Rao");
	}

	@Test
	void aJoinerAfterTheMonthEndIsExcludedAndAFullMonthStaffIsNotProrated() {
		staffWithStructure("Future", LocalDate.of(2026, 4, 1), null, null);

		PayrollRun run = payrollService.generate(MARCH);

		assertThat(payrollService.payslipsOf(run)).extracting(Payslip::getStaffName).containsExactly("Asha Rao");
		assertThat(payrollService.payslipsOf(run).get(0).getPayableDays()).isEqualByComparingTo("31");
		assertThat(payrollService.payslipsOf(run).get(0).getGrossEarnings()).isEqualByComparingTo("35000.00");
	}

	@Test
	void secondRunForTheSameMonthIsRefusedUntilTheDraftIsDiscarded() {
		PayrollRun run = payrollService.generate(MARCH);
		assertThatThrownBy(() -> payrollService.generate(MARCH)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already exists");

		payrollService.discardDraft(run);

		assertThat(runRepository.findAll()).isEmpty();
		assertThat(payslipRepository.findAll()).isEmpty();
		assertThat(payslipLineRepository.findAll()).isEmpty();
		assertThat(payrollService.generate(MARCH).getStatus()).isEqualTo(PayrollRunStatus.DRAFT);
	}

	@Test
	void draftAdjustmentsRecomputeTotalsAndFinalizingLocksThePayslip() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = payrollService.payslipsOf(run).get(0);

		payrollService.addAdjustment(slip, "Unpaid leave", ComponentType.DEDUCTION, BigDecimal.valueOf(1000));
		Payslip reloaded = payslipRepository.findById(slip.getId()).orElseThrow();
		assertThat(reloaded.getNetPay()).isEqualByComparingTo("30400.00");

		PayslipLine adjustment = payrollService.linesOf(reloaded).stream()
				.filter(line -> line.getSource() == PayslipLineSource.ADJUSTMENT).findFirst().orElseThrow();
		payrollService.removeAdjustment(adjustment);
		assertThat(payslipRepository.findById(slip.getId()).orElseThrow().getNetPay()).isEqualByComparingTo("31400.00");

		PayslipLine structureLine = payrollService.linesOf(reloaded).get(1);
		assertThatThrownBy(() -> payrollService.removeAdjustment(structureLine))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("adjustment");

		finalizeRun(run);
		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
		assertThatThrownBy(() -> payrollService.addAdjustment(reloaded, "Late", ComponentType.EARNING, BigDecimal.ONE))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("locked");
		assertThatThrownBy(() -> payrollService.discardDraft(run)).isInstanceOf(IllegalStateException.class);
		assertThat(payrollService.finalizedPayslipsFor(asha.getId())).hasSize(1);
	}

	@Test
	void adjustmentsMustBePositiveMoneyWithAtMostTwoDecimals() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = payrollService.payslipsOf(run).get(0);
		int linesBefore = payrollService.linesOf(slip).size();

		assertThatThrownBy(() -> payrollService.addAdjustment(slip, "Zero", ComponentType.EARNING, BigDecimal.ZERO))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("greater than zero");
		assertThatThrownBy(() -> payrollService.addAdjustment(slip, "Neg", ComponentType.EARNING, BigDecimal.valueOf(-1)))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("greater than zero");
		assertThatThrownBy(() -> payrollService.addAdjustment(slip, "Fine", ComponentType.EARNING, new BigDecimal("10.123")))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("2 decimal places");
		assertThat(payrollService.linesOf(slip)).hasSize(linesBefore);

		// Two decimals (including trailing zeros past the second) are fine.
		payrollService.addAdjustment(slip, "Fine", ComponentType.EARNING, new BigDecimal("10.120"));
		assertThat(payrollService.linesOf(slip)).hasSize(linesBefore + 1);
	}

	@Test
	void finalizeRefusesNegativeNetPay() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = payrollService.payslipsOf(run).get(0);
		payrollService.addAdjustment(slip, "Recovery", ComponentType.DEDUCTION, BigDecimal.valueOf(40000));

		assertThatThrownBy(() -> finalizeRun(run)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("negative net pay");
		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.DRAFT);
	}

	@Test
	void correctionRunSupersedesTheFinalizedOneOnlyWhenItIsFinalized() {
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		assertThatThrownBy(() -> payrollService.generate(MARCH)).isInstanceOf(IllegalStateException.class);

		PayrollRun correction = payrollService.startCorrection(first);
		assertThatThrownBy(() -> payrollService.startCorrection(first)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("draft");
		assertThat(runRepository.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);

		finalizeRun(correction);

		assertThat(runRepository.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.SUPERSEDED);
		assertThat(runRepository.findById(correction.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
		// Only the correction's payslip counts for the staff member now.
		assertThat(payrollService.finalizedPayslipsFor(asha.getId())).hasSize(1);
	}

	@Test
	void correctionKeepsStaffWhoHaveSinceLeftAndCarriesTheAdjustmentLines() {
		PayrollRun draft = payrollService.generate(MARCH);
		payrollService.addAdjustment(payrollService.payslipsOf(draft).get(0), "Unpaid leave", ComponentType.DEDUCTION,
				BigDecimal.valueOf(1000));
		PayrollRun first = finalizeRun(draft);

		asha.changeStatus(StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(asha);

		PayrollRun correction = payrollService.startCorrection(first);

		List<Payslip> payslips = payrollService.payslipsOf(correction);
		assertThat(payslips).extracting(Payslip::getStaffName).containsExactly("Asha Rao");
		Payslip slip = payslips.get(0);
		assertThat(payrollService.linesOf(slip)).extracting(PayslipLine::getLabel, PayslipLine::getSource)
				.containsExactly(tuple("Basic", PayslipLineSource.BASIC),
						tuple("Housing", PayslipLineSource.STRUCTURE),
						tuple("Fund", PayslipLineSource.STRUCTURE),
						tuple("Unpaid leave", PayslipLineSource.ADJUSTMENT));
		assertThat(slip.getTotalDeductions()).isEqualByComparingTo("4600.00");
		assertThat(slip.getNetPay()).isEqualByComparingTo("30400.00");
	}

	@Test
	void finalizingASecondRunForAMonthThatAlreadyHasAFinalizedOneIsRefused() {
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		// Not reachable through generate() any more; this is the shape two racing generates would leave behind.
		PayrollRun duplicate = runRepository.save(new PayrollRun(MARCH, null));

		assertThatThrownBy(() -> finalizeRun(duplicate)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("finalized payroll run already exists");

		assertThat(runRepository.findById(duplicate.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.DRAFT);
		assertThat(runRepository.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
	}

	@Test
	void staleRunInstancesAreRevalidatedAgainstTheDatabase() {
		PayrollRun staleDraft = payrollService.generate(MARCH);
		PayrollRun first = finalizeRun(staleDraft);
		// The caller's copy still says DRAFT although the run is finalized.
		assertThat(staleDraft.getStatus()).isEqualTo(PayrollRunStatus.DRAFT);

		assertThatThrownBy(() -> payrollService.discardDraft(staleDraft)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Only a draft");
		assertThat(runRepository.findById(first.getId())).isPresent();
		assertThat(payslipRepository.findByPayrollRunIdOrderByStaffNameAsc(first.getId())).hasSize(1);
		assertThatThrownBy(() -> finalizeRun(staleDraft)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Only a draft");

		PayrollRun correction = payrollService.startCorrection(first);
		finalizeRun(correction);
		// `first` still says FINALIZED but is SUPERSEDED now.
		assertThat(first.getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
		assertThatThrownBy(() -> payrollService.startCorrection(first)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Only a finalized");
	}

	@Test
	void submitLocksTheDraftAndApproveByAnotherUserFinalizesIt() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = payrollService.payslipsOf(run).get(0);

		PayrollRun submitted = payrollService.submit(run);
		assertThat(submitted.getStatus()).isEqualTo(PayrollRunStatus.SUBMITTED);
		assertThat(submitted.getSubmittedBy()).isEqualTo(PREPARER);
		assertThat(submitted.getSubmittedAt()).isNotNull();
		assertThatThrownBy(() -> payrollService.addAdjustment(slip, "Late", ComponentType.EARNING, BigDecimal.ONE))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("locked");
		assertThatThrownBy(() -> payrollService.discardDraft(run)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> payrollService.generate(MARCH)).isInstanceOf(IllegalStateException.class);
		assertThat(payrollService.finalizedPayslipsFor(asha.getId())).isEmpty();

		TenantContext.set(organisationId, REVIEWER);
		PayrollRun approved = payrollService.approve(run, null);
		assertThat(approved.getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
		assertThat(approved.getApprovedBy()).isEqualTo(REVIEWER);
		assertThat(approved.getApprovedAt()).isNotNull();
		assertThat(payrollService.finalizedPayslipsFor(asha.getId())).hasSize(1);
		assertThatThrownBy(() -> payrollService.approve(run, null)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Only a submitted");
	}

	@Test
	void submitRunsTheFinalizeChecks() {
		PayrollRun run = payrollService.generate(MARCH);
		payrollService.addAdjustment(payrollService.payslipsOf(run).get(0), "Recovery", ComponentType.DEDUCTION,
				BigDecimal.valueOf(40000));
		assertThatThrownBy(() -> payrollService.submit(run)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("negative net pay");
		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.DRAFT);

		// An empty run cannot be submitted.
		PayrollRun empty = runRepository.save(new PayrollRun(YearMonth.of(2026, 4), null));
		assertThatThrownBy(() -> payrollService.submit(empty)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("no payslips");
	}

	@Test
	void submitterCannotApproveTheirOwnRunWhileASecondApproverIsRequired() {
		PayrollRun run = payrollService.submit(payrollService.generate(MARCH));

		assertThatThrownBy(() -> payrollService.approve(run, "I checked it")).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("someone else must approve");
		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.SUBMITTED);
	}

	@Test
	void withTheSecondApproverRuleOffTheSubmitterApprovesWithoutAReasonAndTheAuditMarksIt() {
		requireSecondApprover(false);
		PayrollRun run = payrollService.submit(payrollService.generate(MARCH));

		payrollService.approve(run, null);

		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
		assertThat(auditLogRepository.findAll()).anySatisfy(entry -> {
			assertThat(entry.getAction()).isEqualTo("APPROVE");
			assertThat(entry.getAfterValue()).contains("FINALIZED (self-approved)");
		});
	}

	@Test
	void anOptionalReasonIsRecordedOnSelfApproval() {
		requireSecondApprover(false);
		PayrollRun run = payrollService.submit(payrollService.generate(MARCH));

		payrollService.approve(run, "Only HR person available");

		assertThat(auditLogRepository.findAll()).anySatisfy(entry -> {
			assertThat(entry.getAction()).isEqualTo("APPROVE");
			assertThat(entry.getAfterValue()).contains("self-approved").contains("Only HR person available");
		});
	}

	@Test
	void returnNeedsANoteSendsTheRunBackToDraftAndResubmitClearsIt() {
		PayrollRun run = payrollService.submit(payrollService.generate(MARCH));
		TenantContext.set(organisationId, REVIEWER);

		assertThatThrownBy(() -> payrollService.returnToDraft(run, " ")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("note");
		PayrollRun returned = payrollService.returnToDraft(run, "Bala's allowance is missing");
		assertThat(returned.getStatus()).isEqualTo(PayrollRunStatus.DRAFT);
		assertThat(returned.getReturnNote()).isEqualTo("Bala's allowance is missing");
		assertThatThrownBy(() -> payrollService.returnToDraft(run, "again")).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Only a submitted");

		// Editable again, and re-submitting clears the note (the audit log keeps it).
		payrollService.addAdjustment(payrollService.payslipsOf(run).get(0), "Fix", ComponentType.EARNING, BigDecimal.ONE);
		TenantContext.set(organisationId, PREPARER);
		PayrollRun resubmitted = payrollService.submit(run);
		assertThat(resubmitted.getReturnNote()).isNull();
		assertThat(auditLogRepository.findAll()).anySatisfy(entry -> assertThat(entry.getAction()).isEqualTo("RETURN"));
	}

	@Test
	void correctionRunGoesThroughTheSameReviewAndSupersedesTheOldRunOnApproval() {
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		PayrollRun correction = payrollService.startCorrection(first);

		payrollService.submit(correction);
		assertThatThrownBy(() -> payrollService.startCorrection(first)).isInstanceOf(IllegalStateException.class);
		assertThat(runRepository.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);

		TenantContext.set(organisationId, REVIEWER);
		payrollService.approve(correction, null);
		assertThat(runRepository.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.SUPERSEDED);
		assertThat(runRepository.findById(correction.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.FINALIZED);
	}

	@Test
	void submitAndApproveAreRefusedWithoutASignedInUser() {
		PayrollRun run = payrollService.generate(MARCH);
		TenantContext.set(organisationId, null);
		assertThatThrownBy(() -> payrollService.submit(run)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("No signed-in user");
		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.DRAFT);

		TenantContext.set(organisationId, PREPARER);
		payrollService.submit(run);
		TenantContext.set(organisationId, null);
		assertThatThrownBy(() -> payrollService.approve(run, "reason")).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("No signed-in user");
		assertThat(runRepository.findById(run.getId()).orElseThrow().getStatus()).isEqualTo(PayrollRunStatus.SUBMITTED);
	}

	@Test
	void adjustmentsAreRefusedOnceTheRunIsApproved() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = payrollService.payslipsOf(run).get(0);
		finalizeRun(run);
		assertThatThrownBy(() -> payrollService.addAdjustment(slip, "Late", ComponentType.EARNING, BigDecimal.ONE))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("locked");
	}

	private static final LocalDate PAID_ON = LocalDate.of(2026, 4, 2);

	private void giveBalaAStructure() {
		salaryService.createStructure(bala, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(20000), List.of());
	}

	@Test
	void aFinalizedPayslipCanBeMarkedPaidAndUndone() {
		PayrollRun run = finalizeRun(payrollService.generate(MARCH));
		Payslip slip = payrollService.payslipsOf(run).get(0);

		Payslip paid = payrollService.markPaid(slip, PAID_ON, PaymentMode.BANK_TRANSFER, " UTR123 ");
		assertThat(paid.getPaymentStatus()).isEqualTo(PaymentStatus.PAID);
		assertThat(paid.getPaidOn()).isEqualTo(PAID_ON);
		assertThat(paid.getPaymentReference()).isEqualTo("UTR123");
		assertThat(paid.getPaidBy()).isEqualTo(PREPARER);
		assertThatThrownBy(() -> payrollService.markPaid(slip, PAID_ON, PaymentMode.CASH, null))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already marked paid");

		Payslip unpaid = payrollService.markUnpaid(slip);
		assertThat(unpaid.getPaymentStatus()).isEqualTo(PaymentStatus.UNPAID);
		assertThat(unpaid.getPaidOn()).isNull();
		assertThat(unpaid.getPaymentMode()).isNull();
		assertThatThrownBy(() -> payrollService.markUnpaid(slip)).isInstanceOf(IllegalStateException.class);
		assertThat(auditLogRepository.findAll()).extracting("action").contains("MARK_PAID", "MARK_UNPAID");
	}

	@Test
	void paymentIsRefusedUnlessTheRunIsFinalized() {
		PayrollRun draft = payrollService.generate(MARCH);
		Payslip slip = payrollService.payslipsOf(draft).get(0);
		assertThatThrownBy(() -> payrollService.markPaid(slip, PAID_ON, PaymentMode.CASH, null))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("finalized");
		assertThatThrownBy(() -> payrollService.bulkMarkPaid(draft, PAID_ON, PaymentMode.CASH, null))
				.isInstanceOf(IllegalStateException.class);

		payrollService.submit(draft);
		assertThatThrownBy(() -> payrollService.markPaid(slip, PAID_ON, PaymentMode.CASH, null))
				.isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> payrollService.bulkMarkPaid(draft, PAID_ON, PaymentMode.CASH, null))
				.isInstanceOf(IllegalStateException.class);

		TenantContext.set(organisationId, REVIEWER);
		payrollService.approve(draft, null);
		TenantContext.set(organisationId, PREPARER);
		PayrollRun correction = payrollService.startCorrection(draft);
		payrollService.submit(correction);
		TenantContext.set(organisationId, REVIEWER);
		payrollService.approve(correction, null);
		TenantContext.set(organisationId, PREPARER);
		assertThatThrownBy(() -> payrollService.markPaid(slip, PAID_ON, PaymentMode.CASH, null))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("finalized");
		assertThatThrownBy(() -> payrollService.markHistoricalPaid(draft, PAID_ON))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void thePaymentDateCannotBeInTheFutureOrBeforeThePayMonth() {
		PayrollRun run = finalizeRun(payrollService.generate(MARCH));
		Payslip slip = payrollService.payslipsOf(run).get(0);
		assertThatThrownBy(() -> payrollService.markPaid(slip, LocalDate.now().plusDays(1), PaymentMode.CASH, null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("future");
		assertThatThrownBy(() -> payrollService.markPaid(slip, LocalDate.of(2026, 2, 28), PaymentMode.CASH, null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("before");
		assertThatThrownBy(() -> payrollService.markPaid(slip, PAID_ON, null, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(payslipRepository.findById(slip.getId()).orElseThrow().isPaid()).isFalse();
	}

	@Test
	void bulkMarkPaidSkipsPayslipsAlreadyPaid() {
		giveBalaAStructure();
		PayrollRun run = finalizeRun(payrollService.generate(MARCH));
		List<Payslip> slips = payrollService.payslipsOf(run);
		assertThat(slips).hasSize(2);
		payrollService.markPaid(slips.get(0), LocalDate.of(2026, 4, 1), PaymentMode.CASH, "advance");

		assertThat(payrollService.bulkMarkPaid(run, PAID_ON, PaymentMode.BANK_TRANSFER, "APR")).isEqualTo(1);

		List<Payslip> after = payrollService.payslipsOf(run);
		assertThat(after).allMatch(Payslip::isPaid);
		assertThat(after.get(0).getPaidOn()).isEqualTo(LocalDate.of(2026, 4, 1));
		assertThat(after.get(0).getPaymentReference()).isEqualTo("advance");
		assertThat(after.get(1).getPaidOn()).isEqualTo(PAID_ON);
		assertThat(after.get(1).getPaymentReference()).isEqualTo("APR-" + after.get(1).getEmployeeCode());
		assertThat(payrollService.bulkMarkPaid(run, PAID_ON, PaymentMode.CASH, null)).isZero();
	}

	@Test
	void historicalMarkLeavesTheModeEmptyAndReferencesHistorical() {
		PayrollRun run = finalizeRun(payrollService.generate(MARCH));
		assertThat(payrollService.markHistoricalPaid(run, PAID_ON)).isEqualTo(1);
		Payslip slip = payrollService.payslipsOf(run).get(0);
		assertThat(slip.isPaid()).isTrue();
		assertThat(slip.getPaymentMode()).isNull();
		assertThat(slip.getPaymentReference()).isEqualTo("Historical");
		assertThat(auditLogRepository.findAll()).extracting("action").contains("HISTORICAL_MARK_PAID");
	}

	/** Pays the one payslip of a finalized March run, then starts a correction with a +extra (or -extra if negative) adjustment on it. */
	private PayrollRun paidThenCorrected(BigDecimal adjustment, ComponentType type) {
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		payrollService.markPaid(payrollService.payslipsOf(first).get(0), PAID_ON, PaymentMode.BANK_TRANSFER, "UTR9");
		PayrollRun correction = payrollService.startCorrection(first);
		if (adjustment != null) {
			payrollService.addAdjustment(payrollService.payslipsOf(correction).get(0), "Adj", type, adjustment);
		}
		assertThat(payslipRepository.findById(payrollService.payslipsOf(correction).get(0).getId()).orElseThrow().isPaid()).isFalse();
		finalizeCorrection(correction);
		return correction;
	}

	@Test
	void correctionWithTheSameNetStaysPaidWithTheOldDetails() {
		PayrollRun correction = paidThenCorrected(null, null);
		Payslip carried = payrollService.payslipsOf(correction).get(0);
		assertThat(carried.isPaid()).isTrue();
		assertThat(carried.getPaidOn()).isEqualTo(PAID_ON);
		assertThat(carried.getPaymentReference()).isEqualTo("UTR9");
		assertThat(carried.getPreviouslyPaidAmount()).isEqualByComparingTo(carried.getNetPay());
		assertThat(carried.outstandingAmount()).isEqualByComparingTo("0");
		assertThat(carried.recoverAmount()).isNull();
	}

	@Test
	void correctionWithAHigherNetIsUnpaidWithOnlyTheDifferenceOutstandingAndCanBeSettledAndUndone() {
		PayrollRun correction = paidThenCorrected(BigDecimal.valueOf(1000), ComponentType.EARNING);
		Payslip slip = payrollService.payslipsOf(correction).get(0);
		assertThat(slip.isPaid()).isFalse();
		assertThat(slip.getPreviouslyPaidOn()).isEqualTo(PAID_ON);
		assertThat(slip.getPreviouslyPaidReference()).isEqualTo("UTR9");
		assertThat(slip.getNetPay().subtract(slip.getPreviouslyPaidAmount())).isEqualByComparingTo("1000");
		assertThat(slip.outstandingAmount()).isEqualByComparingTo("1000");

		Payslip settled = payrollService.markPaid(slip, PAID_ON, PaymentMode.CASH, "top-up");
		assertThat(settled.isPaid()).isTrue();
		assertThat(settled.outstandingAmount()).isEqualByComparingTo("0");

		Payslip undone = payrollService.markUnpaid(settled);
		assertThat(undone.isPaid()).isFalse();
		assertThat(undone.getPreviouslyPaidAmount()).isNotNull();
		assertThat(undone.outstandingAmount()).isEqualByComparingTo("1000");
	}

	@Test
	void correctionWithALowerNetStaysPaidAndShowsTheOverpaymentToRecover() {
		PayrollRun correction = paidThenCorrected(BigDecimal.valueOf(500), ComponentType.DEDUCTION);
		Payslip slip = payrollService.payslipsOf(correction).get(0);
		assertThat(slip.isPaid()).isTrue();
		assertThat(slip.getPaymentReference()).isEqualTo("UTR9");
		assertThat(slip.outstandingAmount()).isEqualByComparingTo("0");
		assertThat(slip.recoverAmount()).isEqualByComparingTo("500");
	}

	@Test
	void correctionApprovalIsRefusedWhenAPaidStaffMemberIsMissingFromIt() {
		giveBalaAStructure();
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		Payslip balaSlip = payrollService.payslipsOf(first).stream()
				.filter(slip -> slip.getStaffProfile().getId().equals(bala.getId())).findFirst().orElseThrow();
		payrollService.markPaid(balaSlip, PAID_ON, PaymentMode.CASH, null);
		PayrollRun correction = payrollService.startCorrection(first);
		// Simulate the correction losing Bala's payslip (e.g. her structure no longer applies).
		Payslip balaCorrected = payrollService.payslipsOf(correction).stream()
				.filter(slip -> slip.getStaffProfile().getId().equals(bala.getId())).findFirst().orElseThrow();
		payslipLineRepository.deleteAll(payslipLineRepository.findByPayslipIdOrderByIdAsc(balaCorrected.getId()));
		payslipRepository.delete(balaCorrected);

		assertThatThrownBy(() -> payrollService.submit(correction)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Bala Iyer").hasMessageContaining("undo their payment first");
	}

	@Test
	void aSecondCorrectionBeforeThePaymentOfTheFirstStillCarriesTheEarlierPayment() {
		PayrollRun correction1 = paidThenCorrected(BigDecimal.valueOf(2000), ComponentType.EARNING);
		Payslip slip1 = payrollService.payslipsOf(correction1).get(0);
		assertThat(slip1.isPaid()).isFalse();
		assertThat(slip1.outstandingAmount()).isEqualByComparingTo("2000");
		BigDecimal alreadyPaid = slip1.getPreviouslyPaidAmount();

		PayrollRun correction2 = payrollService.startCorrection(correction1);
		finalizeCorrection(correction2);

		Payslip slip2 = payrollService.payslipsOf(correction2).get(0);
		assertThat(slip2.isPaid()).isFalse();
		assertThat(slip2.getPreviouslyPaidAmount()).isEqualByComparingTo(alreadyPaid);
		assertThat(slip2.getPreviouslyPaidReference()).isEqualTo("UTR9");
		assertThat(slip2.outstandingAmount()).isEqualByComparingTo("2000");
	}

	@Test
	void aSecondCorrectionCannotDropAStaffMemberWhoseEarlierPaymentIsCarriedOnAnUnpaidCorrection() {
		giveBalaAStructure();
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		Payslip balaSlip = payrollService.payslipsOf(first).stream()
				.filter(slip -> slip.getStaffProfile().getId().equals(bala.getId())).findFirst().orElseThrow();
		payrollService.markPaid(balaSlip, PAID_ON, PaymentMode.CASH, null);
		PayrollRun correction1 = payrollService.startCorrection(first);
		Payslip balaInFirstCorrection = payrollService.payslipsOf(correction1).stream()
				.filter(slip -> slip.getStaffProfile().getId().equals(bala.getId())).findFirst().orElseThrow();
		payrollService.addAdjustment(balaInFirstCorrection, "Adj", ComponentType.EARNING, BigDecimal.valueOf(500));
		finalizeCorrection(correction1);

		PayrollRun correction2 = payrollService.startCorrection(correction1);
		Payslip balaCorrected = payrollService.payslipsOf(correction2).stream()
				.filter(slip -> slip.getStaffProfile().getId().equals(bala.getId())).findFirst().orElseThrow();
		assertThat(balaCorrected.isPaid()).isFalse();
		payslipLineRepository.deleteAll(payslipLineRepository.findByPayslipIdOrderByIdAsc(balaCorrected.getId()));
		payslipRepository.delete(balaCorrected);

		assertThatThrownBy(() -> payrollService.submit(correction2)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Bala Iyer").hasMessageContaining("undo their payment first");
	}

	@Test
	void aLaterRevisionsArrearsDoNotRepayMonthsAnEarlierRevisionsArrearsAlreadyCovered() {
		finalizeRun(payrollService.generate(MARCH));
		finalizeRun(payrollService.generate(APRIL));
		revise("2026-03-01", "31000", true);
		PayrollRun may = finalizeRun(payrollService.generate(MAY));
		assertThat(arrearsLines(may)).singleElement().satisfies(line -> assertThat(line.getAmount()).isEqualByComparingTo("2000.00"));
		revise("2026-04-01", "32000", true);

		PayrollRun june = payrollService.generate(YearMonth.of(2026, 6));

		// April and May were paid on basic 30000/31000 plus R1 arrears for April only: R2 owes 32000 against 31000 for each month.
		assertThat(arrearsLines(june)).singleElement().satisfies(line -> {
			assertThat(line.getNote()).isEqualTo("Apr 2026: 1,000.00; May 2026: 1,000.00");
			assertThat(line.getAmount()).isEqualByComparingTo("2000.00");
		});
	}

	@Test
	void aLoanClosedManuallyAfterARunIsReTakenOnACorrectionSoDeductionsMatchTheLoanHistory() {
		StaffLoan loan = loan(asha, StaffLoanType.LOAN, "5000", "1000", MARCH);
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		loanService.close(loan, "Settled in cash");
		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getRecoveredAmount()).isEqualByComparingTo("1000");

		PayrollRun correction = payrollService.startCorrection(first);
		assertThat(loanLine(ashaSlip(correction)).getAmount()).isEqualByComparingTo("1000.00");
		finalizeCorrection(correction);

		StaffLoan after = loanRepository.findById(loan.getId()).orElseThrow();
		assertThat(after.getRecoveredAmount()).isEqualByComparingTo("1000");
		assertThat(after.getStatus()).isEqualTo(StaffLoanStatus.CLOSED);
		assertThat(after.getCloseNote()).isEqualTo("Settled in cash");
		assertThat(recoveryRepository.findByLoanIdOrderByRecoveryMonthAscIdAsc(loan.getId())).hasSize(1);
		assertThat(recoveryRepository.findByPayrollRunId(correction.getId())).hasSize(1);
	}

	// ---- loss of pay (phase 5) ----

	private void autoUnpaid(String days) {
		org.mockito.Mockito.when(calculator.unpaidDays(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
				org.mockito.ArgumentMatchers.any())).thenReturn(new BigDecimal(days));
	}

	private Payslip ashaSlip(PayrollRun run) {
		return slipOf(run, "Asha");
	}

	@Test
	void automaticUnpaidDaysReduceTheProratedPay() {
		autoUnpaid("2.0");

		Payslip slip = ashaSlip(payrollService.generate(MARCH));

		assertThat(slip.getUnpaidDays()).isEqualByComparingTo("2");
		assertThat(slip.getUnpaidDaysSource()).isEqualTo(UnpaidDaysSource.AUTO);
		assertThat(slip.getCalendarDays()).isEqualTo(31);
		assertThat(slip.getPayableDays()).isEqualByComparingTo("29");
		// 30000 + 5000 earned at 29/31; no separate LOP line; the 12% fund deduction follows the same factor.
		assertThat(slip.getGrossEarnings()).isEqualByComparingTo("32741.94");
		assertThat(slip.getTotalDeductions()).isEqualByComparingTo("3367.74");
		assertThat(slip.getNetPay()).isEqualByComparingTo("29374.20");
		assertThat(payrollService.linesOf(slip)).hasSize(3);
	}

	@Test
	void aManualOverrideSurvivesACorrectionRunAndResetRestoresTheAutomaticFigure() {
		autoUnpaid("2.0");
		PayrollRun draft = payrollService.generate(MARCH);

		Payslip adjusted = payrollService.setUnpaidDays(ashaSlip(draft), new BigDecimal("4.5"), "Unauthorised absence, verified");

		assertThat(adjusted.getUnpaidDays()).isEqualByComparingTo("4.5");
		assertThat(adjusted.getUnpaidDaysSource()).isEqualTo(UnpaidDaysSource.MANUAL);
		assertThat(adjusted.getUnpaidDaysNote()).isEqualTo("Unauthorised absence, verified");
		assertThat(adjusted.getPayableDays()).isEqualByComparingTo("26.5");
		// 35000 x 26.5 / 31 = 29919.35 (30000 -> 25645.16, 5000 -> 4274.19)
		assertThat(adjusted.getGrossEarnings()).isEqualByComparingTo("29919.35");
		assertThat(auditLogRepository.findAll()).extracting(log -> log.getAction()).contains("SET_UNPAID_DAYS");

		PayrollRun finalized = finalizeRun(draft);
		autoUnpaid("1.0");
		PayrollRun correction = payrollService.startCorrection(finalized);
		Payslip carried = ashaSlip(correction);
		assertThat(carried.getUnpaidDays()).isEqualByComparingTo("4.5");
		assertThat(carried.getUnpaidDaysSource()).isEqualTo(UnpaidDaysSource.MANUAL);
		assertThat(carried.getGrossEarnings()).isEqualByComparingTo("29919.35");

		Payslip reset = payrollService.resetUnpaidDays(carried);
		assertThat(reset.getUnpaidDays()).isEqualByComparingTo("1");
		assertThat(reset.getUnpaidDaysSource()).isEqualTo(UnpaidDaysSource.AUTO);
		assertThat(reset.getUnpaidDaysNote()).isNull();
		assertThat(reset.getPayableDays()).isEqualByComparingTo("30");
		assertThat(auditLogRepository.findAll()).extracting(log -> log.getAction()).contains("RESET_UNPAID_DAYS");
	}

	@Test
	void resetRestoresTheAutomaticFigureAndKeepsAdjustmentLines() {
		autoUnpaid("2.0");
		Payslip slip = ashaSlip(payrollService.generate(MARCH));
		payrollService.addAdjustment(slip, "Bonus", ComponentType.EARNING, new BigDecimal("1000.00"));
		payrollService.setUnpaidDays(slip, BigDecimal.ZERO, "Leave was approved late");
		Payslip zeroed = payslipRepository.findById(slip.getId()).orElseThrow();
		assertThat(zeroed.getPayableDays()).isEqualByComparingTo("31");
		assertThat(zeroed.getGrossEarnings()).isEqualByComparingTo("36000.00");

		Payslip reset = payrollService.resetUnpaidDays(zeroed);

		assertThat(reset.getUnpaidDays()).isEqualByComparingTo("2");
		assertThat(reset.getGrossEarnings()).isEqualByComparingTo("33741.94");
		assertThat(payrollService.linesOf(reset)).extracting(PayslipLine::getSource)
				.containsExactly(PayslipLineSource.BASIC, PayslipLineSource.STRUCTURE, PayslipLineSource.STRUCTURE, PayslipLineSource.ADJUSTMENT);
	}

	@Test
	void unpaidDaysCannotBeOverriddenOnASubmittedOrFinalizedRun() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = ashaSlip(run);
		payrollService.submit(run);
		assertThatThrownBy(() -> payrollService.setUnpaidDays(slip, BigDecimal.ONE, "x")).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("locked");
		assertThatThrownBy(() -> payrollService.resetUnpaidDays(slip)).isInstanceOf(IllegalStateException.class);
		TenantContext.set(organisationId, REVIEWER);
		payrollService.approve(run, null);
		TenantContext.set(organisationId, PREPARER);
		assertThatThrownBy(() -> payrollService.setUnpaidDays(slip, BigDecimal.ONE, "x")).isInstanceOf(IllegalStateException.class);
	}

	@Test
	void anOverrideMustBeInRangeInHalfDayStepsWithANote() {
		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = ashaSlip(run);
		assertThatThrownBy(() -> payrollService.setUnpaidDays(slip, new BigDecimal("-0.5"), "x")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> payrollService.setUnpaidDays(slip, new BigDecimal("31.5"), "x")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("cannot exceed");
		assertThatThrownBy(() -> payrollService.setUnpaidDays(slip, new BigDecimal("1.3"), "x")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("0.5");
		assertThatThrownBy(() -> payrollService.setUnpaidDays(slip, BigDecimal.ONE, " ")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("note");
	}

	@Test
	void aMidMonthJoinersUpperBoundIsTheDaysActuallyEmployed() {
		staffWithStructure("Joiner", LocalDate.of(2026, 3, 11), null, null);
		PayrollRun run = payrollService.generate(MARCH);
		Payslip joinerSlip = slipOf(run, "Joiner");

		assertThatThrownBy(() -> payrollService.setUnpaidDays(joinerSlip, new BigDecimal("21.5"), "x"))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("cannot exceed");
		Payslip allUnpaid = payrollService.setUnpaidDays(joinerSlip, new BigDecimal("21"), "Joined then went on unpaid leave");
		assertThat(allUnpaid.getPayableDays()).isEqualByComparingTo("0");
		assertThat(allUnpaid.getNetPay()).isEqualByComparingTo("0");
	}

	private void finalizeCorrection(PayrollRun correction) {
		payrollService.submit(correction);
		TenantContext.set(organisationId, REVIEWER);
		try {
			payrollService.approve(correction, null);
		}
		finally {
			TenantContext.set(organisationId, PREPARER);
		}
	}

	private StaffLoan loan(StaffProfile staff, StaffLoanType type, String principal, String installment, YearMonth start) {
		return loanService.create(staff, type, new BigDecimal(principal), new BigDecimal(installment), start.atDay(1), null);
	}

	private PayslipLine loanLine(Payslip slip) {
		return payrollService.linesOf(slip).stream().filter(l -> l.getSource() == PayslipLineSource.LOAN).findFirst().orElseThrow();
	}

	@Test
	void anActiveLoanAddsAnUnproratedDeductionLineAndNothingIsRecordedWhileDraft() {
		StaffLoan loan = loan(asha, StaffLoanType.LOAN, "10000", "2500", MARCH);

		PayrollRun run = payrollService.generate(MARCH);
		Payslip slip = ashaSlip(run);

		PayslipLine line = loanLine(slip);
		assertThat(line.getType()).isEqualTo(ComponentType.DEDUCTION);
		assertThat(line.getAmount()).isEqualByComparingTo("2500.00");
		assertThat(line.getLabel()).isEqualTo("Loan recovery");
		assertThat(line.getStaffLoanId()).isEqualTo(loan.getId());
		assertThat(slip.getNetPay()).isEqualByComparingTo("28900.00");
		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getRecoveredAmount()).isEqualByComparingTo("0");
		assertThat(recoveryRepository.findByPayrollRunId(run.getId())).isEmpty();
	}

	@Test
	void aLoanStartingAfterTheMonthIsNotDeductedYet() {
		loan(asha, StaffLoanType.ADVANCE, "10000", "2500", MARCH.plusMonths(1));

		assertThat(payrollService.linesOf(ashaSlip(payrollService.generate(MARCH))))
				.noneMatch(l -> l.getSource() == PayslipLineSource.LOAN);
	}

	@Test
	void theFinalInstalmentIsCappedAtTheOutstandingBalance() {
		StaffLoan loan = loan(asha, StaffLoanType.ADVANCE, "6000", "2500", MARCH);
		finalizeRun(payrollService.generate(MARCH));
		finalizeRun(payrollService.generate(MARCH.plusMonths(1)));
		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getRecoveredAmount()).isEqualByComparingTo("5000");

		PayrollRun third = payrollService.generate(MARCH.plusMonths(2));
		PayslipLine line = loanLine(ashaSlip(third));

		assertThat(line.getAmount()).isEqualByComparingTo("1000.00");
		assertThat(line.getLabel()).startsWith("Salary advance recovery").contains("final instalment");
	}

	@Test
	void theRecoveryIsReducedSoNetPayNeverGoesNegative() {
		// Asha nets 31400.00 before the loan.
		loan(asha, StaffLoanType.LOAN, "100000", "40000", MARCH);

		Payslip slip = ashaSlip(payrollService.generate(MARCH));

		assertThat(loanLine(slip).getAmount()).isEqualByComparingTo("31400.00");
		assertThat(loanLine(slip).getLabel()).contains("reduced to keep net pay from going negative");
		assertThat(slip.getNetPay()).isEqualByComparingTo("0.00");
	}

	@Test
	void approvalRecordsTheRecoveryAndAFullyRecoveredLoanCloses() {
		StaffLoan loan = loan(asha, StaffLoanType.LOAN, "2500", "2500", MARCH);

		PayrollRun run = finalizeRun(payrollService.generate(MARCH));

		StaffLoan after = loanRepository.findById(loan.getId()).orElseThrow();
		assertThat(after.getRecoveredAmount()).isEqualByComparingTo("2500");
		assertThat(after.getStatus()).isEqualTo(StaffLoanStatus.CLOSED);
		assertThat(recoveryRepository.findByPayrollRunId(run.getId())).singleElement().satisfies(r -> {
			assertThat(r.getAmount()).isEqualByComparingTo("2500");
			assertThat(r.getRecoveryMonth()).isEqualTo(LocalDate.of(2026, 3, 1));
		});
		// a closed loan no longer appears on later payslips
		assertThat(payrollService.linesOf(ashaSlip(payrollService.generate(MARCH.plusMonths(1)))))
				.noneMatch(l -> l.getSource() == PayslipLineSource.LOAN);
	}

	@Test
	void returningARunToDraftLeavesTheLoanUntouched() {
		StaffLoan loan = loan(asha, StaffLoanType.LOAN, "10000", "2500", MARCH);
		PayrollRun run = payrollService.generate(MARCH);
		payrollService.submit(run);
		payrollService.returnToDraft(run, "check");

		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getRecoveredAmount()).isEqualByComparingTo("0");
		assertThat(recoveryRepository.findByPayrollRunId(run.getId())).isEmpty();
	}

	@Test
	void aCorrectionReversesTheSupersededRecoveriesAndReappliesExactlyOnce() {
		StaffLoan loan = loan(asha, StaffLoanType.LOAN, "2500", "2500", MARCH);
		PayrollRun first = finalizeRun(payrollService.generate(MARCH));
		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getStatus()).isEqualTo(StaffLoanStatus.CLOSED);

		PayrollRun correction = payrollService.startCorrection(first);
		// the correction still deducts the full instalment: the first run's recovery is treated as not taken
		assertThat(loanLine(ashaSlip(correction)).getAmount()).isEqualByComparingTo("2500.00");
		// nothing has moved while the correction is a draft
		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getRecoveredAmount()).isEqualByComparingTo("2500");

		finalizeCorrection(correction);

		StaffLoan after = loanRepository.findById(loan.getId()).orElseThrow();
		assertThat(after.getRecoveredAmount()).isEqualByComparingTo("2500");
		assertThat(after.getStatus()).isEqualTo(StaffLoanStatus.CLOSED);
		assertThat(recoveryRepository.findByPayrollRunId(first.getId())).isEmpty();
		assertThat(recoveryRepository.findByPayrollRunId(correction.getId())).hasSize(1);
		assertThat(recoveryRepository.findByLoanIdOrderByRecoveryMonthAscIdAsc(loan.getId())).hasSize(1);
		// reversing again finds nothing to undo
		assertThat(loanService.reverseRecoveries(first)).isZero();
		assertThat(loanRepository.findById(loan.getId()).orElseThrow().getRecoveredAmount()).isEqualByComparingTo("2500");
	}

	// ---- Phase 8: salary revision arrears ----

	private static final YearMonth APRIL = YearMonth.of(2026, 4);
	private static final YearMonth MAY = YearMonth.of(2026, 5);

	/** A revision of asha's pay (same lines, new basic) taking effect on the given date. */
	private SalaryStructure revise(String effective, String basic, boolean payArrears) {
		SalaryComponent housing = componentRepository.findAll().stream().filter(c -> c.getName().equals("Housing")).findFirst().orElseThrow();
		SalaryComponent fund = componentRepository.findAll().stream().filter(c -> c.getName().equals("Fund")).findFirst().orElseThrow();
		return salaryService.createStructure(asha, LocalDate.parse(effective), new BigDecimal(basic),
				List.of(new SalaryService.LineInput(housing, BigDecimal.valueOf(5000)),
						new SalaryService.LineInput(fund, BigDecimal.valueOf(12))), payArrears);
	}

	private List<PayslipLine> arrearsLines(PayrollRun run) {
		return payrollService.linesOf(slipOf(run, "Asha")).stream().filter(l -> l.getSource() == PayslipLineSource.ARREARS).toList();
	}

	private Long settledRun(SalaryStructure structure) {
		return structureRepository.findById(structure.getId()).orElseThrow().getArrearsSettledRunId();
	}

	@Test
	void arrearsAreAddedOnceAndNotAgainAfterTheRunThatPaidThemIsApproved() {
		finalizeRun(payrollService.generate(MARCH));
		SalaryStructure revision = revise("2026-03-01", "31000", true);

		PayrollRun april = payrollService.generate(APRIL);

		// March: new earnings 31000 + 5000 = 36000, paid 35000 -> 1000. Not prorated by April's days.
		assertThat(arrearsLines(april)).singleElement().satisfies(line -> {
			assertThat(line.getLabel()).isEqualTo("Arrears (Mar 2026)");
			assertThat(line.getAmount()).isEqualByComparingTo("1000.00");
			assertThat(line.getType()).isEqualTo(ComponentType.EARNING);
			assertThat(line.getNote()).isEqualTo("Mar 2026: 1,000.00");
		});
		Payslip aprilSlip = slipOf(april, "Asha");
		assertThat(aprilSlip.getGrossEarnings()).isEqualByComparingTo("37000.00");
		assertThat(aprilSlip.getArrearsAmount()).isEqualByComparingTo("1000.00");
		assertThat(settledRun(revision)).isNull();

		finalizeRun(april);
		assertThat(settledRun(revision)).isEqualTo(april.getId());

		PayrollRun may = payrollService.generate(MAY);
		assertThat(arrearsLines(may)).isEmpty();
		assertThat(slipOf(may, "Asha").getGrossEarnings()).isEqualByComparingTo("36000.00");
	}

	@Test
	void severalPastMonthsAreSummedIntoOneLineWithABreakdown() {
		finalizeRun(payrollService.generate(MARCH));
		finalizeRun(payrollService.generate(APRIL));
		revise("2026-03-01", "31000", true);

		PayrollRun may = payrollService.generate(MAY);

		assertThat(arrearsLines(may)).singleElement().satisfies(line -> {
			assertThat(line.getLabel()).isEqualTo("Arrears (Mar\u2013Apr 2026)");
			assertThat(line.getAmount()).isEqualByComparingTo("2000.00");
			assertThat(line.getNote()).isEqualTo("Mar 2026: 1,000.00; Apr 2026: 1,000.00");
			// The raise was in basic only (30000 -> 31000), so all of the arrears is basic share.
			assertThat(line.getBasicShare()).isEqualByComparingTo("2000.00");
		});
	}

	@Test
	void aRevisionWithoutTheFlagAddsNoArrears() {
		finalizeRun(payrollService.generate(MARCH));
		SalaryStructure revision = revise("2026-03-01", "31000", false);

		PayrollRun april = payrollService.generate(APRIL);

		assertThat(arrearsLines(april)).isEmpty();
		assertThat(revision.getArrearsFromMonth()).isNull();
	}

	@Test
	void arrearsCannotBeRequestedWithoutAFinalizedPayslipOrForAFutureMonth() {
		assertThatThrownBy(() -> revise("2026-03-01", "31000", true)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("no finalized payslip");
		assertThatThrownBy(() -> revise(java.time.YearMonth.now().plusMonths(1).atDay(1).toString(), "31000", true))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("past month");
	}

	@Test
	void aCorrectionRecomputesTheArrearsAndTakesOverTheSettlement() {
		finalizeRun(payrollService.generate(MARCH));
		SalaryStructure revision = revise("2026-03-01", "31000", true);
		PayrollRun april = finalizeRun(payrollService.generate(APRIL));
		assertThat(settledRun(revision)).isEqualTo(april.getId());

		PayrollRun correction = payrollService.startCorrection(april);

		assertThat(arrearsLines(correction)).singleElement()
				.satisfies(line -> assertThat(line.getAmount()).isEqualByComparingTo("1000.00"));
		assertThat(settledRun(revision)).isEqualTo(april.getId());
		finalizeCorrection(correction);
		assertThat(settledRun(revision)).isEqualTo(correction.getId());
		assertThat(arrearsLines(payrollService.generate(MAY))).isEmpty();
	}

	@Test
	void anotherRunCannotPayArrearsThatAreAlreadyPaid() {
		finalizeRun(payrollService.generate(MARCH));
		revise("2026-03-01", "31000", true);
		PayrollRun april = payrollService.generate(APRIL);
		PayrollRun may = payrollService.generate(MAY);

		finalizeRun(april);

		assertThatThrownBy(() -> payrollService.submit(may)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already paid");
	}

	@Test
	void arrearsThatNetNegativeAreNotPaidAndCarryAWarningOnTheRun() {
		finalizeRun(payrollService.generate(MARCH));
		SalaryStructure revision = revise("2026-03-01", "29000", true);

		PayrollRun april = payrollService.generate(APRIL);

		assertThat(arrearsLines(april)).isEmpty();
		Payslip slip = slipOf(april, "Asha");
		assertThat(slip.getArrearsAmount()).isEqualByComparingTo("0");
		assertThat(slip.getArrearsWarning()).contains("Mar 2026").contains("-1000.00");
		finalizeRun(april);
		assertThat(settledRun(revision)).isNull();
	}

	@Test
	void arrearsSurviveAnUnpaidDaysChangeOnTheDraft() {
		finalizeRun(payrollService.generate(MARCH));
		revise("2026-03-01", "31000", true);
		PayrollRun april = payrollService.generate(APRIL);

		Payslip slip = payrollService.setUnpaidDays(slipOf(april, "Asha"), new BigDecimal("3"), "Unrecorded leave");

		assertThat(arrearsLines(april)).singleElement()
				.satisfies(line -> assertThat(line.getAmount()).isEqualByComparingTo("1000.00"));
		assertThat(slip.getArrearsAmount()).isEqualByComparingTo("1000.00");
	}

	private void statutory(String from, boolean pf, boolean esi, boolean pt, String state, boolean cap) {
		StatutoryCalculator.Settings d = StatutoryCalculator.Settings.disabled();
		statutorySettingsService.save(LocalDate.parse(from), new StatutoryCalculator.Settings(pf, esi, pt, d.pfEmployeeRate(),
				d.pfEmployerRate(), d.pfWageCeiling(), cap, d.esiEmployeeRate(), d.esiEmployerRate(), d.esiWageThreshold(), state));
	}

	private PayslipLine statutoryLine(Payslip slip, String label) {
		return payrollService.linesOf(slip).stream().filter(l -> l.getSource() == PayslipLineSource.STATUTORY && l.getLabel().equals(label))
				.findFirst().orElse(null);
	}

	@Test
	void statutoryLinesAppearOnlyWhenEnabled() {
		PayrollRun offRun = payrollService.generate(MARCH);
		Payslip off = ashaSlip(offRun);
		assertThat(payrollService.linesOf(off)).noneMatch(l -> l.getSource() == PayslipLineSource.STATUTORY);
		assertThat(off.getEmployerPf()).isNull();
		assertThat(off.getNetPay()).isEqualByComparingTo("31400.00");
		payrollService.discardDraft(offRun);

		statutory("2026-03-01", true, false, true, "Karnataka", true);
		Payslip on = ashaSlip(payrollService.generate(MARCH));
		assertThat(statutoryLine(on, "Provident Fund (PF)").getAmount()).isEqualByComparingTo("1800.00");
		assertThat(statutoryLine(on, "Professional Tax").getAmount()).isEqualByComparingTo("200.00");
		assertThat(statutoryLine(on, "ESI")).isNull();
		assertThat(on.getPfWage()).isEqualByComparingTo("15000.00");
	}

	@Test
	void employerAmountsAreRecordedButDoNotChangeNetPay() {
		statutory("2026-03-01", true, false, false, null, true);

		Payslip slip = ashaSlip(payrollService.generate(MARCH));

		assertThat(slip.getEmployerPf()).isEqualByComparingTo("1800.00");
		assertThat(slip.getEmployerEsi()).isNull();
		assertThat(slip.getTotalDeductions()).isEqualByComparingTo("5400.00");
		assertThat(slip.getNetPay()).isEqualByComparingTo("29600.00");
	}

	@Test
	void eachMonthUsesTheSettingsEffectiveForThatMonth() {
		statutory("2026-04-01", true, false, false, null, true);

		assertThat(statutoryLine(ashaSlip(payrollService.generate(MARCH)), "Provident Fund (PF)")).isNull();
		assertThat(statutoryLine(ashaSlip(payrollService.generate(APRIL)), "Provident Fund (PF)")).isNotNull();
	}

	@Test
	void theLoanRecoveryCapSeesTheStatutoryDeductions() {
		statutory("2026-03-01", true, false, true, "Karnataka", true);
		loan(asha, StaffLoanType.LOAN, "100000", "40000", MARCH);

		Payslip slip = ashaSlip(payrollService.generate(MARCH));

		// 31400 net before statutory, minus PF 1800 and PT 200.
		assertThat(loanLine(slip).getAmount()).isEqualByComparingTo("29400.00");
		assertThat(slip.getNetPay()).isEqualByComparingTo("0.00");
	}

	@Test
	void statutoryLinesComeBeforeTheLoanLine() {
		statutory("2026-03-01", true, false, false, null, true);
		loan(asha, StaffLoanType.LOAN, "10000", "2500", MARCH);

		assertThat(payrollService.linesOf(ashaSlip(payrollService.generate(MARCH)))).extracting(PayslipLine::getSource)
				.containsExactly(PayslipLineSource.BASIC, PayslipLineSource.STRUCTURE, PayslipLineSource.STRUCTURE,
						PayslipLineSource.STATUTORY, PayslipLineSource.LOAN);
	}

	@Test
	void aStaffMemberWhoOptedOutOfPfHasNoPf() {
		statutory("2026-03-01", true, false, false, null, true);
		statutoryDetailService.upsert(asha, null, null, null, true, null, null);

		Payslip slip = ashaSlip(payrollService.generate(MARCH));

		assertThat(statutoryLine(slip, "Provident Fund (PF)")).isNull();
		assertThat(slip.getEmployerPf()).isNull();
	}

	@Test
	void esiAppliesToStaffWhoseFullGrossIsWithinTheThreshold() {
		statutory("2026-03-01", false, true, false, null, true);
		salaryService.createStructure(bala, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(15000), List.of());

		PayrollRun run = payrollService.generate(MARCH);

		Payslip balaSlip = slipOf(run, "Bala");
		// 15000 x 0.75% = 112.5 -> 113 ; x 3.25% = 487.5 -> 488 (rounded up).
		assertThat(statutoryLine(balaSlip, "ESI").getAmount()).isEqualByComparingTo("113.00");
		assertThat(balaSlip.getEmployerEsi()).isEqualByComparingTo("488.00");
		assertThat(balaSlip.getEsiWage()).isEqualByComparingTo("15000.00");
		assertThat(statutoryLine(ashaSlip(run), "ESI")).isNull();
	}

	@Test
	void anUnpaidDaysChangeRecomputesPfOnTheProratedBasic() {
		statutory("2026-03-01", true, false, false, null, false);
		PayrollRun draft = payrollService.generate(MARCH);

		Payslip slip = payrollService.setUnpaidDays(ashaSlip(draft), new BigDecimal("3"), "Unrecorded leave");

		// Basic 30000 x 28/31 = 27096.77; 12% = 3251.61 -> 3252.
		assertThat(statutoryLine(slip, "Provident Fund (PF)").getAmount()).isEqualByComparingTo("3252.00");
		assertThat(payrollService.linesOf(slip).stream().filter(l -> l.getSource() == PayslipLineSource.STATUTORY)).hasSize(1);
	}

	@Test
	void aCorrectionRecomputesStatutoryFromTheCurrentSettings() {
		PayrollRun finalized = finalizeRun(payrollService.generate(MARCH));
		assertThat(statutoryLine(ashaSlip(finalized), "Provident Fund (PF)")).isNull();
		statutory("2026-03-01", true, false, false, null, true);

		PayrollRun correction = payrollService.startCorrection(finalized);

		assertThat(statutoryLine(ashaSlip(correction), "Provident Fund (PF)").getAmount()).isEqualByComparingTo("1800.00");
	}

	private static final YearMonth JUNE = YearMonth.of(2026, 6);

	/** TDS on from March 2026 with simple numbers: no deductions, no rebate, no cess, a flat 10% slab, so annual tax is 10% of the projection. */
	private void tdsOn(boolean enabled) {
		BigDecimal zero = BigDecimal.ZERO;
		tdsService.save(LocalDate.parse("2026-03-01"), new TdsCalculator.Settings(enabled, zero, zero, zero, zero, zero, zero, zero,
				new BigDecimal("20")));
		for (LocalDate year : List.of(LocalDate.parse("2025-04-01"), LocalDate.parse("2026-04-01"))) {
			tdsService.saveSlabs(year, TdsCalculator.Regime.NEW,
					List.of(new TdsCalculator.Slab(BigDecimal.ZERO, null, BigDecimal.TEN)));
		}
		statutoryDetailService.upsert(asha, "ABCDE1234F", null, null, false, "NEW", null);
	}

	private PayslipLine tdsLine(Payslip slip) {
		return payrollService.linesOf(slip).stream().filter(l -> l.getSource() == PayslipLineSource.TDS).findFirst().orElse(null);
	}

	@Test
	void tdsLineAppearsOnlyWhenEnabled() {
		PayrollRun offRun = payrollService.generate(MARCH);
		assertThat(tdsLine(ashaSlip(offRun))).isNull();
		assertThat(ashaSlip(offRun).getTdsProjectedAnnualTax()).isNull();
		payrollService.discardDraft(offRun);

		tdsOn(true);
		Payslip on = ashaSlip(payrollService.generate(MARCH));
		// March is the last month of the year: projected 35,000 gross -> 10% = 3,500 in one go.
		assertThat(tdsLine(on).getLabel()).isEqualTo("Income tax (TDS)");
		assertThat(tdsLine(on).getAmount()).isEqualByComparingTo("3500.00");
		assertThat(on.getTdsProjectedAnnualTax()).isEqualByComparingTo("3500.00");
		assertThat(on.getTdsYtdBefore()).isEqualByComparingTo("0.00");
		assertThat(on.getNetPay()).isEqualByComparingTo("27900.00");
	}

	@Test
	void aDisabledTdsSettingProducesNoLine() {
		tdsOn(false);
		assertThat(tdsLine(ashaSlip(payrollService.generate(MARCH)))).isNull();
	}

	@Test
	void tdsComesAfterStatutoryAndBeforeTheLoanLine() {
		statutory("2026-03-01", true, false, false, null, true);
		tdsOn(true);
		loan(asha, StaffLoanType.LOAN, "10000", "2500", MARCH);

		assertThat(payrollService.linesOf(ashaSlip(payrollService.generate(MARCH)))).extracting(PayslipLine::getSource)
				.containsExactly(PayslipLineSource.BASIC, PayslipLineSource.STRUCTURE, PayslipLineSource.STRUCTURE,
						PayslipLineSource.STATUTORY, PayslipLineSource.TDS, PayslipLineSource.LOAN);
	}

	@Test
	void yearToDateComesFromFinalizedPayslipsOfTheSameFinancialYearOnly() {
		tdsOn(true);
		finalizeRun(payrollService.generate(MARCH));
		finalizeRun(payrollService.generate(APRIL));

		Payslip may = ashaSlip(payrollService.generate(MAY));

		// March belongs to the previous year; April (3,500 TDS on 35,000) is the only earlier month of 2026-27.
		assertThat(may.getTdsYtdBefore()).isEqualByComparingTo("3500.00");
		assertThat(may.getTdsProjectedAnnualTax()).isEqualByComparingTo("42000.00");
		assertThat(tdsLine(may).getAmount()).isEqualByComparingTo("3500.00");
	}

	@Test
	void aSupersededRunDropsOutOfYearToDate() {
		tdsOn(true);
		PayrollRun april = finalizeRun(payrollService.generate(APRIL));
		PayrollRun correction = payrollService.startCorrection(april);
		finalizeCorrection(correction);

		Payslip may = ashaSlip(payrollService.generate(MAY));

		assertThat(may.getTdsYtdBefore()).isEqualByComparingTo("3500.00");
	}

	@Test
	void theWorkingExplainsTheDeductionAndCarriesWhatWasDeducted() {
		tdsOn(true);
		Payslip slip = ashaSlip(payrollService.generate(MARCH));

		PayrollService.TdsWorking working = payrollService.tdsWorking(slip).orElseThrow();

		assertThat(working.deducted()).isEqualByComparingTo("3500.00");
		assertThat(working.result().projectedIncome()).isEqualByComparingTo("35000.00");
		assertThat(working.result().monthlyTds()).isEqualByComparingTo("3500.00");
		assertThat(payrollService.tdsWorking(ashaSlip(payrollService.generate(APRIL.plusMonths(0)))) ).isPresent();
	}

	// ---- Final review fixes ----

	private void asReviewer(Runnable action) {
		TenantContext.set(organisationId, REVIEWER);
		try {
			action.run();
		}
		finally {
			TenantContext.set(organisationId, PREPARER);
		}
	}

	@Test
	void aZeroInstalmentIsNotWrittenAsALoanLine() {
		loan(asha, StaffLoanType.LOAN, "10000", "2500", MARCH);
		Payslip slip = ashaSlip(payrollService.generate(MARCH));
		assertThat(loanLine(slip)).isNotNull();

		// Every day unpaid: net pay is 0, so nothing is left to recover and no zero line may remain.
		Payslip allUnpaid = payrollService.setUnpaidDays(slip, new BigDecimal("31"), "Unpaid all month");

		assertThat(allUnpaid.getNetPay()).isEqualByComparingTo("0");
		assertThat(payrollService.linesOf(allUnpaid)).noneMatch(line -> line.getSource() == PayslipLineSource.LOAN);
	}

	@Test
	void aCorrectionIsRefusedWhenALaterRunAlreadyPaidArrearsForThatMonth() {
		PayrollRun march = finalizeRun(payrollService.generate(MARCH));
		revise("2026-03-01", "31000", true);
		PayrollRun april = finalizeRun(payrollService.generate(APRIL));

		assertThatThrownBy(() -> payrollService.startCorrection(march)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Arrears for 2026-03 were already paid in 2026-04's run")
				.hasMessageContaining("adjustment in the current month");
		// The run that paid them can still be corrected.
		assertThat(payrollService.startCorrection(april)).isNotNull();
	}

	@Test
	void theSecondApprovalOfTheSameArrearsIsRefused() {
		finalizeRun(payrollService.generate(MARCH));
		revise("2026-03-01", "31000", true);
		PayrollRun april = payrollService.generate(APRIL);
		PayrollRun may = payrollService.generate(MAY);
		payrollService.submit(april);
		payrollService.submit(may);

		asReviewer(() -> {
			payrollService.approve(april, null);
			assertThatThrownBy(() -> payrollService.approve(may, null)).isInstanceOf(IllegalStateException.class)
					.hasMessageContaining("already paid");
		});
		assertThat(arrearsLines(april)).hasSize(1);
	}

	@Test
	void anEarningAdjustmentIsTaxedAndRemovingItRestoresTheTax() {
		tdsOn(true);
		PayrollRun run = payrollService.generate(MARCH);
		assertThat(tdsLine(ashaSlip(run)).getAmount()).isEqualByComparingTo("3500.00");

		payrollService.addAdjustment(ashaSlip(run), "Bonus", ComponentType.EARNING, new BigDecimal("1000.00"));

		Payslip withBonus = ashaSlip(run);
		assertThat(tdsLine(withBonus).getAmount()).isEqualByComparingTo("3600.00");
		PayslipLine bonus = payrollService.linesOf(withBonus).stream().filter(l -> l.getSource() == PayslipLineSource.ADJUSTMENT).findFirst().orElseThrow();
		payrollService.removeAdjustment(bonus);
		assertThat(tdsLine(ashaSlip(run)).getAmount()).isEqualByComparingTo("3500.00");
	}

	@Test
	void unpaidDaysChangesKeepTheAdjustmentInTheTaxBase() {
		tdsOn(true);
		PayrollRun run = payrollService.generate(MARCH);
		payrollService.addAdjustment(ashaSlip(run), "Bonus", ComponentType.EARNING, new BigDecimal("1000.00"));

		Payslip reset = payrollService.resetUnpaidDays(ashaSlip(run));

		assertThat(tdsLine(reset).getAmount()).isEqualByComparingTo("3600.00");
	}

	@Test
	void approvalIsRefusedWhenAnEarlierMonthWasFinalizedAfterTheDraftAndRecalculatingFixesIt() {
		tdsOn(true);
		PayrollRun april = payrollService.generate(APRIL);
		payrollService.addAdjustment(ashaSlip(april), "Bonus", ComponentType.EARNING, new BigDecimal("10000.00"));
		PayrollRun may = payrollService.generate(MAY);
		assertThat(tdsLine(ashaSlip(may)).getAmount()).isEqualByComparingTo("3500.00");
		finalizeRun(april);

		assertThatThrownBy(() -> payrollService.submit(may)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Income tax for Asha Rao changed since this run was prepared")
				.hasMessageContaining("Return it to draft and recalculate");

		payrollService.recalculateDraft(may);
		assertThat(tdsLine(ashaSlip(may)).getAmount()).isNotEqualByComparingTo("3500.00");
		finalizeRun(may);
		assertThat(payrollService.listRuns()).extracting(PayrollRun::getStatus).doesNotContain(PayrollRunStatus.DRAFT);
	}

	@Test
	void aSubmittedOrFinalizedRunCannotBeRecalculated() {
		PayrollRun run = payrollService.generate(MARCH);
		payrollService.submit(run);

		assertThatThrownBy(() -> payrollService.recalculateDraft(run)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Only a draft");
	}

	@Test
	void aCorrectionKeepsTheOriginalTaxWhenALaterMonthOfTheYearIsAlreadyFinalized() {
		tdsOn(true);
		PayrollRun april = finalizeRun(payrollService.generate(APRIL));
		finalizeRun(payrollService.generate(MAY));

		PayrollRun correction = payrollService.startCorrection(april);
		payrollService.addAdjustment(ashaSlip(correction), "Bonus", ComponentType.EARNING, new BigDecimal("10000.00"));
		Payslip slip = ashaSlip(correction);

		assertThat(tdsLine(slip).getAmount()).isEqualByComparingTo("3500.00");
		assertThat(slip.getArrearsWarning())
				.contains("Income tax kept from the original payslip because later months are already finalized.");
		finalizeCorrection(correction);
	}

	@Test
	void aCorrectionOfTheLatestMonthRecomputesTheTax() {
		tdsOn(true);
		finalizeRun(payrollService.generate(APRIL));
		PayrollRun may = finalizeRun(payrollService.generate(MAY));

		PayrollRun correction = payrollService.startCorrection(may);
		payrollService.addAdjustment(ashaSlip(correction), "Bonus", ComponentType.EARNING, new BigDecimal("10000.00"));
		Payslip slip = ashaSlip(correction);

		assertThat(tdsLine(slip).getAmount()).isNotEqualByComparingTo("3500.00");
		assertThat(slip.getArrearsWarning()).isNull();
	}

	private static com.operion.calendar.WorkingDayService workingDays() {
		com.operion.calendar.WorkingDayService workingDays = org.mockito.Mockito.mock(com.operion.calendar.WorkingDayService.class);
		org.mockito.Mockito.when(workingDays.today()).thenReturn(java.time.LocalDate.now());
		return workingDays;
	}
}
