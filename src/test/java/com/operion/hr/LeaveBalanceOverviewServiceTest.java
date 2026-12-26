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

import com.operion.attendance.AttendanceStatus;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Proves HrService's leave approval rules: approving within the allocated balance
 * succeeds and reduces the live-computed remaining balance, approving beyond it (or
 * with no LeaveBalance row at all) is rejected, and approve/reject/cancel are one-way
 * transitions off PENDING.
 *
 * HrService is constructed by hand rather than @Import'd - see StaffAttendanceTest for why.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LeaveBalanceOverviewServiceTest {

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
	private PlatformTransactionManager transactionManager;

	@BeforeEach
	void setUpHrService() {
		hrService = new HrService(staffProfileRepository, leaveTypeRepository, leaveBalanceRepository, leaveRequestRepository,
				staffDocumentRepository, jobApplicationRepository, organisationRepository, staffAssignmentRepository,
				staffExitRepository, staffBankDetailRepository, staffAttendanceRepository,
				new WorkingDayService(workingCalendarEntryRepository, organisationConfigurationRepository),
				new AuditLogService(auditLogRepository, new ObjectMapper()));
		overviewService = new LeaveBalanceOverviewService(hrService, staffProfileRepository, leaveTypeRepository,
				leaveBalanceRepository, leaveRequestRepository, academicYearRepository);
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

	private StaffProfile addStaff(String code, String first, Department department, Fixture f) {
		Person person = personRepository.save(new Person(first, "Test"));
		Designation designation = designationRepository.findAll().get(0);
		return hrService.createStaffProfile(person, campusRepository.findAll().get(0), code, designation, department,
				LocalDate.of(2020, 6, 1), EmploymentType.PERMANENT);
	}

	@Test
	void overviewReturnsEveryTypeIncludingZeroAllocatedWithUsedPendingAndRemaining() {
		Fixture f = setUpFixture("lb-overview");
		LeaveType sick = hrService.createLeaveType("SICK", "Sick Leave", 6.0);
		hrService.allocateBalance(f.staffProfile(), f.leaveType(), f.academicYear(), 12.0);
		LeaveRequest approved = hrService.raiseLeaveRequest(f.staffProfile(), f.leaveType(), f.academicYear(),
				LocalDate.of(2026, 1, 5), LocalDate.of(2026, 1, 7), 3.0, null);
		hrService.approve(approved, 99L);
		hrService.raiseLeaveRequest(f.staffProfile(), f.leaveType(), f.academicYear(), LocalDate.of(2026, 2, 5), LocalDate.of(2026, 2, 5), 1.0, null);

		var response = overviewService.overview(f.academicYear().getId(), null);

		assertThat(response.leaveTypes()).hasSize(2);
		var balances = response.staff().get(0).balances();
		assertThat(balances).hasSize(2);
		var casual = balances.stream().filter(b -> b.leaveTypeId().equals(f.leaveType().getId())).findFirst().orElseThrow();
		assertThat(casual.allocatedDays()).isEqualTo(12.0);
		assertThat(casual.usedDays()).isEqualTo(3.0);
		assertThat(casual.pendingDays()).isEqualTo(1.0);
		assertThat(casual.remainingDays()).isEqualTo(9.0);
		var sickBalance = balances.stream().filter(b -> b.leaveTypeId().equals(sick.getId())).findFirst().orElseThrow();
		assertThat(sickBalance.allocatedDays()).isZero();
		assertThat(sickBalance.remainingDays()).isZero();
		assertThat(casual.remainingDays()).isEqualTo(hrService.getRemainingBalance(f.staffProfile(), f.leaveType(), f.academicYear()));
	}

	@Test
	void overviewFiltersByDepartmentAndDefaultsToCurrentYear() {
		Fixture f = setUpFixture("lb-dept");
		Department arts = departmentRepository.save(new Department("Arts"));
		StaffProfile artist = addStaff("EMP-002", "Asha", arts, f);

		assertThat(overviewService.overview(null, null).staff()).hasSize(2);
		var arts1 = overviewService.overview(f.academicYear().getId(), arts.getId());
		assertThat(arts1.staff()).extracting(r -> r.staffProfileId()).containsExactly(artist.getId());
	}

	@Test
	void forStaffReturnsOneRow() {
		Fixture f = setUpFixture("lb-one");
		addStaff("EMP-003", "Zed", null, f);

		var response = overviewService.forStaff(f.staffProfile().getId(), f.academicYear().getId());

		assertThat(response.staff()).hasSize(1);
		assertThat(response.staff().get(0).employeeCode()).isEqualTo("EMP-001");
	}

	@Test
	void overviewIsTenantIsolated() {
		Fixture a = setUpFixture("lb-tenant-a");
		hrService.allocateBalance(a.staffProfile(), a.leaveType(), a.academicYear(), 5.0);
		Fixture b = setUpFixture("lb-tenant-b");

		var response = overviewService.overview(b.academicYear().getId(), null);

		assertThat(response.staff()).hasSize(1);
		assertThat(response.staff().get(0).staffProfileId()).isEqualTo(b.staffProfile().getId());
		assertThat(response.staff().get(0).balances().get(0).allocatedDays()).isZero();
		assertThat(response.leaveTypes()).hasSize(1);
	}

	@Test
	void bulkAllocateAppliesToAllAndIsAllOrNothing() {
		Fixture f = setUpFixture("lb-bulk");
		StaffProfile second = addStaff("EMP-004", "Bea", null, f);

		var ok = overviewService.bulkAllocate(List.of(f.staffProfile().getId(), second.getId()), f.leaveType().getId(), f.academicYear().getId(), 10.0);
		assertThat(ok.allocatedCount()).isEqualTo(2);
		assertThat(hrService.getRemainingBalance(second, f.leaveType(), f.academicYear())).isEqualTo(10.0);

		// 1.25 is not a half-day multiple: the rule rejects it and nothing from the batch may persist.
		assertThatThrownBy(() -> overviewService.bulkAllocate(List.of(f.staffProfile().getId(), second.getId()),
				f.leaveType().getId(), f.academicYear().getId(), 1.25)).isInstanceOf(InvalidRequestException.class);
		assertThat(hrService.getRemainingBalance(second, f.leaveType(), f.academicYear())).isEqualTo(10.0);
	}

	@Test
	void applyDefaultsFillsOnlyWhatIsMissing() {
		Fixture f = setUpFixture("lb-defaults");
		LeaveType sick = hrService.createLeaveType("SICK", "Sick Leave", 6.0);
		LeaveType noDefault = hrService.createLeaveType("LWP", "Leave without pay", null, true);
		StaffProfile joiner = addStaff("EMP-005", "Nia", null, f);
		hrService.allocateBalance(f.staffProfile(), f.leaveType(), f.academicYear(), 15.0);
		hrService.allocateBalance(f.staffProfile(), sick, f.academicYear(), 0.0);

		var result = overviewService.applyDefaults(List.of(f.staffProfile().getId(), joiner.getId()), f.academicYear().getId());

		assertThat(result.staffUpdated()).isEqualTo(1);
		assertThat(result.allocationsAdded()).isEqualTo(2);
		assertThat(hrService.getRemainingBalance(f.staffProfile(), f.leaveType(), f.academicYear())).isEqualTo(15.0);
		assertThat(hrService.getRemainingBalance(f.staffProfile(), sick, f.academicYear())).isZero();
		assertThat(hrService.getRemainingBalance(joiner, f.leaveType(), f.academicYear())).isEqualTo(12.0);
		assertThat(hrService.getRemainingBalance(joiner, sick, f.academicYear())).isEqualTo(6.0);
		var joinerBalances = overviewService.forStaff(joiner.getId(), f.academicYear().getId()).staff().get(0).balances();
		assertThat(joinerBalances).filteredOn(b -> b.leaveTypeId().equals(noDefault.getId())).extracting(b -> b.allocationSet()).containsExactly(false);
		var zeroSick = overviewService.forStaff(f.staffProfile().getId(), f.academicYear().getId()).staff().get(0).balances();
		assertThat(zeroSick).filteredOn(b -> b.leaveTypeId().equals(sick.getId())).extracting(b -> b.allocationSet()).containsExactly(true);

		var again = overviewService.applyDefaults(List.of(joiner.getId()), f.academicYear().getId());
		assertThat(again.allocationsAdded()).isZero();
	}

	@Test
	void applyDefaultsIsAllOrNothingAndCannotReachAnotherOrganisation() {
		Fixture other = setUpFixture("lb-defaults-other");
		Fixture f = setUpFixture("lb-defaults-own");

		// The service is built by hand here, so its @Transactional has no proxy: open the transaction the same way Spring would.
		TransactionTemplate transaction = new TransactionTemplate(transactionManager);
		assertThatThrownBy(() -> transaction.executeWithoutResult(
				status -> overviewService.applyDefaults(List.of(f.staffProfile().getId(), Long.MAX_VALUE), f.academicYear().getId())))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> overviewService.applyDefaults(List.of(other.staffProfile().getId()), f.academicYear().getId()))
				.isInstanceOf(IllegalArgumentException.class);
		assertThat(leaveBalanceRepository.findByAcademicYearId(f.academicYear().getId())).isEmpty();
	}

	@Test
	void applyDefaultsNeedsAnOpenYearAndADefault() {
		Fixture f = setUpFixture("lb-defaults-guard");
		hrService.updateLeaveType(f.leaveType(), "Casual Leave", null);
		assertThatThrownBy(() -> overviewService.applyDefaults(List.of(f.staffProfile().getId()), f.academicYear().getId()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("No leave type has default annual days");

		f.academicYear().close();
		academicYearRepository.save(f.academicYear());
		assertThatThrownBy(() -> overviewService.applyDefaults(List.of(f.staffProfile().getId()), f.academicYear().getId()))
				.hasMessageContaining("applying default leave days");
	}

	@Test
	void everyAllocationChangeIsLoggedOnce() {
		Fixture f = setUpFixture("lb-audit");
		LeaveBalance balance = hrService.allocateBalance(f.staffProfile(), f.leaveType(), f.academicYear(), 10.0);
		hrService.allocateBalance(f.staffProfile(), f.leaveType(), f.academicYear(), 10.0);
		hrService.allocateBalance(f.staffProfile(), f.leaveType(), f.academicYear(), 14.0);

		var logs = auditLogRepository.findAll().stream()
				.filter(l -> "LeaveBalance".equals(l.getEntityType()) && balance.getId().equals(l.getEntityId())).toList();
		assertThat(logs).hasSize(2);
		assertThat(logs.get(0).getBeforeValue()).isNull();
		assertThat(logs.get(1).getBeforeValue()).contains("10.0");
		assertThat(logs.get(1).getAfterValue()).contains("14.0");
	}

	@Test
	void deletingAnUnusedLeaveTypeRemovesIt() {
		setUpFixture("lt-delete-unused");
		LeaveType sick = hrService.createLeaveType("SICK", "Sick Leave", 6.0);

		hrService.deleteLeaveType(sick);

		assertThat(leaveTypeRepository.findById(sick.getId())).isEmpty();
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "LeaveType".equals(l.getEntityType()) && "DELETE".equals(l.getAction())
				&& sick.getId().equals(l.getEntityId()));
	}

	@Test
	void deletingAUsedLeaveTypeKeepsItsHistoryAndAddingTheCodeAgainRestoresIt() {
		Fixture f = setUpFixture("lt-delete-used");
		LeaveType sick = hrService.createLeaveType("SICK", "Sick Leave", 6.0);
		hrService.allocateBalance(f.staffProfile(), sick, f.academicYear(), 6.0);
		hrService.allocateBalance(f.staffProfile(), f.leaveType(), f.academicYear(), 12.0);
		hrService.approve(hrService.raiseLeaveRequest(f.staffProfile(), f.leaveType(), f.academicYear(),
				LocalDate.of(2026, 1, 5), LocalDate.of(2026, 1, 7), 3.0, null), 99L);

		hrService.deleteLeaveType(sick);
		hrService.deleteLeaveType(f.leaveType());

		LeaveType casual = leaveTypeRepository.findById(f.leaveType().getId()).orElseThrow();
		assertThat(casual.getStatus()).isEqualTo(LeaveTypeStatus.INACTIVE);
		// Casual leave was taken this year so its column stays; sick leave was only allocated.
		assertThat(overviewService.overview(f.academicYear().getId(), null).leaveTypes()).extracting(t -> t.code()).containsExactly("CASUAL");
		assertThat(hrService.getRemainingBalance(f.staffProfile(), casual, f.academicYear())).isEqualTo(9.0);
		assertThatThrownBy(() -> hrService.allocateBalance(f.staffProfile(), casual, f.academicYear(), 20.0))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("deleted");
		AcademicYear next = academicYearRepository.save(new AcademicYear("2026-2027", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 4, 30)));
		new LeaveAllocationRollover(leaveBalanceRepository).run(f.academicYear(), next, null);
		assertThat(leaveBalanceRepository.findByAcademicYearId(next.getId())).isEmpty();

		LeaveType restored = hrService.createLeaveType("casual", "Casual", 10.0);
		assertThat(restored.getId()).isEqualTo(casual.getId());
		assertThat(restored.getStatus()).isEqualTo(LeaveTypeStatus.ACTIVE);
		assertThat(restored.getName()).isEqualTo("Casual");
	}

	@Test
	void aLeaveTypeWithPendingRequestsCannotBeDeleted() {
		Fixture f = setUpFixture("lt-delete-pending");
		hrService.raiseLeaveRequest(f.staffProfile(), f.leaveType(), f.academicYear(), LocalDate.of(2026, 2, 5), LocalDate.of(2026, 2, 5), 1.0, null);

		assertThatThrownBy(() -> hrService.deleteLeaveType(f.leaveType()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("1 pending");
		assertThat(leaveTypeRepository.findById(f.leaveType().getId()).orElseThrow().getStatus()).isEqualTo(LeaveTypeStatus.ACTIVE);
	}

	@Test
	void deletingALeaveTypeCannotReachAnotherOrganisation() {
		Fixture other = setUpFixture("lt-delete-other");
		setUpFixture("lt-delete-own");
		var controller = new com.operion.hr.api.LeaveTypeController(hrService, leaveTypeRepository);

		assertThatThrownBy(() -> controller.delete(other.leaveType().getId())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void defaultDaysFollowTheAllocationLimits() {
		Fixture f = setUpFixture("lb-default-limits");
		assertThatThrownBy(() -> hrService.createLeaveType("ODD", "Odd", 1.25)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> hrService.updateLeaveType(f.leaveType(), "Casual Leave", 4000.0)).isInstanceOf(InvalidRequestException.class);
	}
}
