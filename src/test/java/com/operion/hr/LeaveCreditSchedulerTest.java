package com.operion.hr;

import com.operion.academic.WorkingCalendarEntry;
import com.operion.academic.WorkingCalendarEntryRepository;
import com.operion.academic.WorkingCalendarEntryType;
import com.operion.common.InvalidRequestException;
import com.operion.calendar.WorkingDayService;
import com.operion.organisation.OrganisationConfigurationRepository;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;

import com.operion.attendance.StaffAttendanceRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Department;
import com.operion.organisation.DepartmentRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Monthly leave credit: which months are due, that none is credited twice, and the limits on the settings. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LeaveCreditSchedulerTest {

	private HrService hrService;

	private LeaveBalanceOverviewService overviewService;

	@Autowired
	private WorkingCalendarEntryRepository workingCalendarEntryRepository;

	@Autowired
	private OrganisationConfigurationRepository organisationConfigurationRepository;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private CampusRepository campusRepository;

	@Autowired
	private AcademicYearRepository academicYearRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private DesignationRepository designationRepository;

	@Autowired
	private DepartmentRepository departmentRepository;

	@Autowired
	private StaffProfileRepository staffProfileRepository;

	@Autowired
	private LeaveTypeRepository leaveTypeRepository;

	@Autowired
	private LeaveBalanceRepository leaveBalanceRepository;

	@Autowired
	private LeaveRequestRepository leaveRequestRepository;

	@Autowired
	private StaffDocumentRepository staffDocumentRepository;

	@Autowired
	private JobApplicationRepository jobApplicationRepository;

	@Autowired
	private StaffAssignmentRepository staffAssignmentRepository;

	@Autowired
	private StaffExitRepository staffExitRepository;

	@Autowired
	private StaffBankDetailRepository staffBankDetailRepository;

	@Autowired
	private StaffAttendanceRepository staffAttendanceRepository;

	@Autowired
	private AuditLogRepository auditLogRepository;

	@Autowired
	private LeaveCreditRepository leaveCreditRepository;

	private LeaveCreditService creditService;

	private LeaveCreditScheduler scheduler;

	@BeforeEach
	void setUpHrService() {
		hrService = new HrService(staffProfileRepository, leaveTypeRepository, leaveBalanceRepository, leaveRequestRepository,
				staffDocumentRepository, jobApplicationRepository, organisationRepository, staffAssignmentRepository,
				staffExitRepository, staffBankDetailRepository, staffAttendanceRepository,
				new WorkingDayService(workingCalendarEntryRepository, organisationConfigurationRepository),
				new AuditLogService(auditLogRepository, new ObjectMapper()));
		overviewService = new LeaveBalanceOverviewService(hrService, staffProfileRepository, leaveTypeRepository,
				leaveBalanceRepository, leaveRequestRepository, academicYearRepository);
		creditService = new LeaveCreditService(hrService, staffProfileRepository, leaveTypeRepository, leaveBalanceRepository,
				leaveCreditRepository, academicYearRepository);
		scheduler = new LeaveCreditScheduler(organisationRepository, leaveTypeRepository, staffProfileRepository, academicYearRepository,
				leaveCreditRepository, creditService);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private record Fixture(StaffProfile staffProfile, LeaveType leaveType, AcademicYear academicYear) {
	}

	private Fixture setUpFixture(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", slug));
		TenantContext.set(organisation.getId(), null);

		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		AcademicYear academicYear = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Person person = personRepository.save(new Person("Ravi", "Menon"));
		Designation designation = designationRepository.save(new Designation("Teacher"));
		Department department = departmentRepository.save(new Department("Science"));
		StaffProfile staffProfile = hrService.createStaffProfile(
				person, campus, "EMP-001", designation, department, LocalDate.of(2020, 6, 1), EmploymentType.PERMANENT);
		LeaveType leaveType = hrService.createLeaveType("CASUAL", "Casual Leave", 12.0);

		return new Fixture(staffProfile, leaveType, academicYear);
	}

	/** Year 1 Jun - 30 Apr, relative to today so the "at most 12 months back" rule holds whenever this runs. */
	private record Monthly(StaffProfile staff, LeaveType type, AcademicYear year, LocalDate start) {
	}

	private Monthly monthly(String slug, double days, Double max) {
		Fixture f = setUpFixture(slug);
		LocalDate start = LocalDate.now().withDayOfMonth(1).minusMonths(6);
		AcademicYear year = academicYearRepository.save(new AcademicYear("Test year", start, start.plusMonths(11).minusDays(1)));
		LeaveType type = hrService.createLeaveType("EL", "Earned Leave", 15.0, false,
				new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, days, start, max));
		return new Monthly(f.staffProfile(), type, year, start);
	}

	/** The scheduler clears the tenant when it finishes, as it does in production. */
	private void runOn(LocalDate today) {
		Long organisationId = TenantContext.getOrganisationId();
		scheduler.creditDueMonths(today);
		TenantContext.set(organisationId, null);
	}

	private List<LeaveCredit> creditsOf(StaffProfile staff, Monthly m) {
		return leaveCreditRepository.findByStaffProfileIdAndLeaveTypeIdAndAcademicYearIdOrderByCreditMonth(
				staff.getId(), m.type().getId(), m.year().getId());
	}

	private double remaining(Monthly m) {
		return hrService.getRemainingBalance(m.staff(), m.type(), m.year());
	}

	@Test
	void creditsEachMonthOnceAndCatchesUpMissedOnes() {
		Monthly m = monthly("lc-basic", 1.25, null);
		assertThat(m.type().getDefaultAnnualDays()).isNull();
		hrService.allocateBalance(m.staff(), m.type(), m.year(), 1.0);

		runOn(m.start().minusDays(1));
		assertThat(remaining(m)).isEqualTo(1.0);
		runOn(m.start());
		runOn(m.start());
		assertThat(remaining(m)).isEqualTo(2.25);
		// The server was off for a month: both months arrive together.
		runOn(m.start().plusMonths(2).plusDays(4));
		assertThat(remaining(m)).isEqualTo(4.75);
		assertThat(creditsOf(m.staff(), m)).extracting(LeaveCredit::getCreditMonth)
				.containsExactly(m.start(), m.start().plusMonths(1), m.start().plusMonths(2));
	}

	@Test
	void aRateChangeOnlyAffectsLaterMonths() {
		Monthly m = monthly("lc-rate", 2.0, null);
		runOn(m.start().plusMonths(1));
		hrService.updateLeaveType(leaveTypeRepository.findById(m.type().getId()).orElseThrow(), "Earned Leave", null, null,
				new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 3.0, m.start(), null));
		runOn(m.start().plusMonths(2));
		assertThat(remaining(m)).isEqualTo(7.0);
	}

	@Test
	void stopsAtTheMaximumAndDoesNotAddTheSkippedDaysLater() {
		Monthly m = monthly("lc-max", 2.0, 5.0);
		runOn(m.start().plusMonths(3));
		assertThat(remaining(m)).isEqualTo(5.0);
		assertThat(creditsOf(m.staff(), m)).extracting(LeaveCredit::getDays)
				.containsExactly(2.0, 2.0, 1.0, 0.0);
		hrService.updateLeaveType(leaveTypeRepository.findById(m.type().getId()).orElseThrow(), "Earned Leave", null, null,
				new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 2.0, m.start(), null));
		runOn(m.start().plusMonths(3));
		assertThat(remaining(m)).isEqualTo(5.0);
	}

	@Test
	void joinersStartByThe15thAndLeaversGetNothing() {
		Monthly m = monthly("lc-people", 2.0, null);
		StaffProfile early = joiner("EMP-E", m.start().plusMonths(1).withDayOfMonth(15));
		StaffProfile late = joiner("EMP-L", m.start().plusMonths(1).withDayOfMonth(16));
		StaffProfile left = joiner("EMP-X", m.start().minusYears(1));
		left.changeStatus(StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(left);

		runOn(m.start().plusMonths(2));

		assertThat(hrService.getRemainingBalance(early, m.type(), m.year())).isEqualTo(4.0);
		assertThat(hrService.getRemainingBalance(late, m.type(), m.year())).isEqualTo(2.0);
		assertThat(creditsOf(left, m)).isEmpty();
	}

	private StaffProfile joiner(String code, LocalDate joined) {
		return hrService.createStaffProfile(personRepository.save(new Person("Join", "Er")), campusRepository.findAll().get(0), code,
				designationRepository.findAll().get(0), null, joined, EmploymentType.PERMANENT);
	}

	@Test
	void monthsOutsideAnAcademicYearOrInAClosedOneEarnNothing() {
		Monthly m = monthly("lc-years", 2.0, null);
		// 11-month year: the 12th month belongs to no year.
		runOn(m.start().plusMonths(11));
		assertThat(remaining(m)).isEqualTo(22.0);

		Monthly closed = monthly("lc-closed", 2.0, null);
		closed.year().close();
		academicYearRepository.save(closed.year());
		runOn(closed.start().plusMonths(2));
		assertThat(remaining(closed)).isZero();
	}

	@Test
	void yearlyAndDeletedTypesAreLeftAloneAndEachSchoolGetsItsOwn() {
		Monthly a = monthly("lc-org-a", 2.0, null);
		Long organisationA = TenantContext.getOrganisationId();
		Monthly b = monthly("lc-org-b", 3.0, null);
		LeaveType sick = hrService.createLeaveType("SICK", "Sick Leave", 6.0);
		runOn(b.start());
		assertThat(remaining(b)).isEqualTo(3.0);
		assertThat(hrService.getRemainingBalance(b.staff(), sick, b.year())).isZero();
		hrService.deleteLeaveType(leaveTypeRepository.findById(b.type().getId()).orElseThrow());
		runOn(b.start().plusMonths(1));
		assertThat(remaining(b)).isEqualTo(3.0);
		TenantContext.set(organisationA, null);
		assertThat(remaining(a)).isEqualTo(4.0);
	}

	@Test
	void takingEarnedLeaveUsesOnlyWhatIsCreditedSoFar() {
		Monthly m = monthly("lc-take", 2.0, null);
		runOn(m.start());
		LeaveRequest request = hrService.raiseLeaveRequest(m.staff(), m.type(), m.year(), m.start(), m.start().plusDays(9), 3.0, null);
		assertThatThrownBy(() -> hrService.approve(request, 99L)).hasMessageContaining("exceeds remaining balance of 2.0");

		runOn(m.start().plusMonths(1));
		hrService.approve(leaveRequestRepository.findById(request.getId()).orElseThrow(), 99L);
		runOn(m.start().plusMonths(2));

		var row = overviewService.forStaff(m.staff().getId(), m.year().getId());
		var earned = row.staff().get(0).balances().stream().filter(b -> b.leaveTypeId().equals(m.type().getId())).findFirst().orElseThrow();
		assertThat(earned.allocatedDays()).isEqualTo(6.0);
		assertThat(earned.usedDays()).isEqualTo(3.0);
		assertThat(earned.remainingDays()).isEqualTo(3.0);
	}

	@Test
	void applyingDefaultDaysSkipsEarnedLeave() {
		Monthly m = monthly("lc-defaults", 2.0, null);
		overviewService.applyDefaults(List.of(m.staff().getId()), m.year().getId());
		assertThat(leaveBalanceRepository.findByAcademicYearId(m.year().getId())).extracting(b -> b.getLeaveType().getCode()).containsExactly("CASUAL");
	}

	@Test
	void historyListsEachMonthAndWhatHrChanged() {
		Monthly m = monthly("lc-history", 2.0, null);
		hrService.allocateBalance(m.staff(), m.type(), m.year(), 1.0);
		runOn(m.start().plusMonths(1));

		var history = creditService.history(m.staff().getId(), m.type().getId(), m.year().getId());
		assertThat(history.allocatedDays()).isEqualTo(5.0);
		assertThat(history.otherDays()).isEqualTo(1.0);
		assertThat(history.credits()).extracting(c -> c.month()).containsExactly(m.start(), m.start().plusMonths(1));
		assertThat(history.credits()).extracting(c -> c.days()).containsExactly(2.0, 2.0);

		hrService.allocateBalance(m.staff(), m.type(), m.year(), 3.0);
		assertThat(creditService.history(m.staff().getId(), m.type().getId(), m.year().getId()).otherDays()).isEqualTo(-1.0);

		setUpFixture("lc-history-other");
		assertThatThrownBy(() -> creditService.history(m.staff().getId(), m.type().getId(), m.year().getId()))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void rolloverDoesNotCopyAMonthlyTotal() {
		Monthly m = monthly("lc-rollover", 2.0, null);
		runOn(m.start().plusMonths(4));
		AcademicYear next = academicYearRepository.save(new AcademicYear("Next", m.start().plusYears(1), m.start().plusYears(1).plusMonths(11).minusDays(1)));
		new LeaveAllocationRollover(leaveBalanceRepository).run(m.year(), next, null);
		assertThat(leaveBalanceRepository.findByAcademicYearId(next.getId())).isEmpty();
	}

	@Test
	void settingsAreChecked() {
		LocalDate month = LocalDate.now().withDayOfMonth(1);
		assertThatThrownBy(() -> new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, null, month, null)).hasMessageContaining("Days per month");
		assertThatThrownBy(() -> new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 0.0, month, null)).hasMessageContaining("Days per month");
		assertThatThrownBy(() -> new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 1.1, month, null)).hasMessageContaining("0.25");
		assertThatThrownBy(() -> new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 2.0, null, null)).hasMessageContaining("month to start");
		assertThatThrownBy(() -> new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 2.0, month, 0.0)).hasMessageContaining("Maximum balance");
		setUpFixture("lc-settings");
		assertThatThrownBy(() -> hrService.createLeaveType("EL", "Earned", null, false,
				new LeaveCreditSettings(LeaveCreditMethod.MONTHLY, 2.0, month.minusMonths(13), null))).hasMessageContaining("12 months back");
	}

	@Test
	void anEditThatDoesNotMentionCreditingKeepsIt() {
		Monthly m = monthly("lc-keep", 2.0, 30.0);
		LeaveType saved = hrService.updateLeaveType(m.type(), "Earned Leave (EL)", 12.0);
		assertThat(saved.isCreditedMonthly()).isTrue();
		assertThat(saved.getMaxBalance()).isEqualTo(30.0);
		assertThat(saved.getDefaultAnnualDays()).isNull();
	}
}
