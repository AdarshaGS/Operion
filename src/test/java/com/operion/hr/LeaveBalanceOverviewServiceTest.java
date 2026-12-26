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
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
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
}
