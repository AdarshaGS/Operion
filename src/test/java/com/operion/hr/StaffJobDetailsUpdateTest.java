package com.operion.hr;

import com.operion.academic.WorkingCalendarEntryRepository;
import com.operion.calendar.WorkingDayService;
import com.operion.organisation.OrganisationConfigurationRepository;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;

import com.operion.attendance.StaffAttendanceRepository;
import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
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
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Job-details edit: code, type, joining date and manager in place; placement changes via transfer. HrService is built by hand. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class StaffJobDetailsUpdateTest {

	private HrService hrService;

	@Autowired
	private WorkingCalendarEntryRepository workingCalendarEntryRepository;

	@Autowired
	private OrganisationConfigurationRepository organisationConfigurationRepository;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private CampusRepository campusRepository;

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
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Campus campus;
	private Designation designation;
	private Department department;

	private StaffProfile setUp(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", slug));
		TenantContext.set(organisation.getId(), null);
		campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		designation = designationRepository.save(new Designation("Teacher"));
		department = departmentRepository.save(new Department("Science"));
		return newStaff("Ravi", "EMP-001");
	}

	private StaffProfile newStaff(String name, String code) {
		Person person = personRepository.save(new Person(name, "Menon"));
		return hrService.createStaffProfile(person, campus, code, designation, department, LocalDate.of(2020, 6, 1), EmploymentType.PERMANENT);
	}

	private StaffProfile update(StaffProfile s, String code, LocalDate joining, Long managerId, Campus c, LocalDate effective) {
		return hrService.updateJobDetails(s, code, EmploymentType.CONTRACT, joining, managerId, c, department, designation, effective);
	}

	private StaffProfile reload(StaffProfile s) {
		return staffProfileRepository.findById(s.getId()).orElseThrow();
	}

	@Test
	void updatesCodeTypeJoiningDateAndManagerAndAudits() {
		StaffProfile staff = setUp("jd-success");
		StaffProfile boss = newStaff("Boss", "EMP-002");

		update(staff, "  EMP-100 ", LocalDate.of(2020, 7, 1), boss.getId(), campus, null);

		StaffProfile saved = reload(staff);
		assertThat(saved.getEmployeeCode()).isEqualTo("EMP-100");
		assertThat(saved.getEmploymentType()).isEqualTo(EmploymentType.CONTRACT);
		assertThat(saved.getDateOfJoining()).isEqualTo(LocalDate.of(2020, 7, 1));
		assertThat(saved.getReportingManager().getId()).isEqualTo(boss.getId());
		assertThat(auditLogRepository.findByOrganisationId(saved.getOrganisationId(), Pageable.unpaged()).stream().map(AuditLog::getAction))
				.contains("JOB_DETAILS_UPDATE");
	}

	@Test
	void duplicateCodeRejectedAndOwnCodeKept() {
		StaffProfile staff = setUp("jd-dup");
		newStaff("Other", "EMP-002");

		assertThatThrownBy(() -> update(staff, "EMP-002", staff.getDateOfJoining(), null, campus, null))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("EMP-002");
		update(staff, "EMP-001", staff.getDateOfJoining(), null, campus, null);
		assertThat(reload(staff).getEmploymentType()).isEqualTo(EmploymentType.CONTRACT);
	}

	@Test
	void selfAndCyclicManagersRejectedAndManagerCanBeCleared() {
		StaffProfile a = setUp("jd-cycle");
		StaffProfile b = newStaff("B", "EMP-002");
		StaffProfile c = newStaff("C", "EMP-003");

		assertThatThrownBy(() -> update(a, "EMP-001", a.getDateOfJoining(), a.getId(), campus, null))
				.isInstanceOf(InvalidRequestException.class);
		update(b, "EMP-002", b.getDateOfJoining(), a.getId(), campus, null);
		update(c, "EMP-003", c.getDateOfJoining(), b.getId(), campus, null);
		assertThatThrownBy(() -> update(a, "EMP-001", a.getDateOfJoining(), c.getId(), campus, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(reload(a).getReportingManager()).isNull();

		update(c, "EMP-003", c.getDateOfJoining(), null, campus, null);
		assertThat(reload(c).getReportingManager()).isNull();
	}

	@Test
	void joiningDateMovesTheFirstAssignment() {
		StaffProfile staff = setUp("jd-joining");

		update(staff, "EMP-001", LocalDate.of(2020, 5, 1), null, campus, null);

		List<StaffAssignment> history = staffAssignmentRepository.findByStaffProfileIdOrderByStartDateDesc(staff.getId());
		assertThat(history).hasSize(1);
		assertThat(history.get(0).getStartDate()).isEqualTo(LocalDate.of(2020, 5, 1));
	}

	@Test
	void joiningDateAfterLeavingDateRejectedButOtherCorrectionsAllowedForLeaver() {
		StaffProfile staff = setUp("jd-left");
		hrService.recordExit(staff, StaffExitType.RESIGNATION, LocalDate.of(2021, 1, 1), null, 5L);

		assertThatThrownBy(() -> update(staff, "EMP-001", LocalDate.of(2021, 2, 1), null, campus, null))
				.isInstanceOf(InvalidRequestException.class);
		update(staff, "EMP-009", LocalDate.of(2020, 6, 1), null, campus, null);
		assertThat(reload(staff).getEmployeeCode()).isEqualTo("EMP-009");
	}

	@Test
	void campusChangeNeedsEffectiveDateAndCreatesExactlyOneAssignment() {
		StaffProfile staff = setUp("jd-campus");
		Campus north = campusRepository.save(new Campus("North Campus", "NORTH"));

		assertThatThrownBy(() -> update(staff, "EMP-001", staff.getDateOfJoining(), null, north, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(staffAssignmentRepository.findByStaffProfileIdOrderByStartDateDesc(staff.getId())).hasSize(1);

		update(staff, "EMP-001", staff.getDateOfJoining(), null, north, LocalDate.of(2026, 2, 1));
		assertThat(staffAssignmentRepository.findByStaffProfileIdOrderByStartDateDesc(staff.getId())).hasSize(2);
		assertThat(reload(staff).getCampus().getId()).isEqualTo(north.getId());
	}

	@Test
	void noPlacementChangeWritesNoAssignmentRowEvenWithEffectiveDate() {
		StaffProfile staff = setUp("jd-noassign");

		update(staff, "EMP-777", staff.getDateOfJoining(), null, campus, LocalDate.of(2026, 2, 1));

		assertThat(staffAssignmentRepository.findByStaffProfileIdOrderByStartDateDesc(staff.getId())).hasSize(1);
	}

	@Test
	void failingTransferPartLeavesNothingElseSaved() {
		StaffProfile staff = setUp("jd-atomic");
		Campus north = campusRepository.save(new Campus("North Campus", "NORTH"));
		TransactionTemplate template = new TransactionTemplate(transactionManager);

		// Joining moves to 2020-07-01 but the effective date 2020-06-15 is then before it, so the transfer part is refused.
		assertThatThrownBy(() -> template.executeWithoutResult(status ->
				update(staff, "EMP-555", LocalDate.of(2020, 7, 1), null, north, LocalDate.of(2020, 6, 15))))
				.isInstanceOf(InvalidRequestException.class);

		StaffProfile saved = reload(staff);
		assertThat(saved.getEmployeeCode()).isEqualTo("EMP-001");
		assertThat(saved.getDateOfJoining()).isEqualTo(LocalDate.of(2020, 6, 1));
		assertThat(saved.getCampus().getId()).isEqualTo(campus.getId());
		List<StaffAssignment> history = staffAssignmentRepository.findByStaffProfileIdOrderByStartDateDesc(staff.getId());
		assertThat(history).hasSize(1);
		assertThat(history.get(0).getStartDate()).isEqualTo(LocalDate.of(2020, 6, 1));
	}
}
