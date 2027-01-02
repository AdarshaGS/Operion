package com.operion.hostel;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.Permission;
import com.operion.authorization.PermissionChecker;
import com.operion.authorization.PermissionRepository;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.finance.FeeCategory;
import com.operion.finance.FeeCategoryType;
import com.operion.finance.FeeChargeService;
import com.operion.finance.FeeService;
import com.operion.finance.FeeStructure;
import com.operion.finance.FeeStructureGroup;
import com.operion.finance.Invoice;
import com.operion.finance.InvoiceRepository;
import com.operion.finance.StudentFeeAssignment;
import com.operion.finance.StudentFeeAssignmentRepository;
import com.operion.finance.StudentFeeAssignmentStatus;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.modules.AppModule;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.AcademicYearStatus;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.student.Student;
import com.operion.student.StudentDocumentRepository;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentExitRepository;
import com.operion.student.StudentExitType;
import com.operion.student.StudentIdGenerator;
import com.operion.student.StudentRepository;
import com.operion.student.StudentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Hostel rules end to end at the service level: one bed per student, who may act where, fees, exit and tenancy. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, HostelSetupService.class, HostelStayService.class, HostelAccess.class, CampusScope.class,
		PermissionChecker.class, WorkingDayService.class, FeeService.class, FeeChargeService.class, ModuleAccessService.class, StudentIdGenerator.class,
		HostelStayServiceTest.Beans.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class HostelStayServiceTest {

	@TestConfiguration
	static class Beans {
		@Bean
		AuditLogService auditLogService(AuditLogRepository repository) {
			return new AuditLogService(repository, new ObjectMapper());
		}
	}

	private static final LocalDate START = LocalDate.now().minusDays(30);
	private static final LocalDate LATER = LocalDate.now().minusDays(10);

	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private StudentRepository studentRepository;
	@Autowired private StudentEnrollmentRepository enrollmentRepository;
	@Autowired private StudentDocumentRepository studentDocumentRepository;
	@Autowired private StudentExitRepository studentExitRepository;
	@Autowired private StudentIdGenerator studentIdGenerator;
	@Autowired private CustomFieldDefinitionRepository customFieldDefinitionRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private AuditLogService auditLogService;
	@Autowired private UserRepository userRepository;
	@Autowired private RoleRepository roleRepository;
	@Autowired private PermissionRepository permissionRepository;
	@Autowired private OrganisationMembershipRepository membershipRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private FeeService feeService;
	@Autowired private InvoiceRepository invoiceRepository;
	@Autowired private StudentFeeAssignmentRepository feeAssignmentRepository;
	@Autowired private ModuleAccessService moduleAccessService;
	@Autowired private PlatformTransactionManager transactionManager;
	@Autowired private HostelBedRepository bedRepository;
	@Autowired private HostelStayRepository stayRepository;
	@Autowired private HostelSetupService setup;
	@Autowired private HostelStayService stays;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private record Fixture(Long orgId, Long setupUser, Campus campus, Campus otherCampus, AcademicYear year, SchoolClass schoolClass,
			Section section, Section otherSection, Hostel hostel, HostelRoom room, List<HostelBed> beds) {
	}

	private Fixture fixture(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test Trust", slug));
		TenantContext.set(organisation.getId(), null);
		Campus campus = campusRepository.save(new Campus("Main", "MAIN"));
		Campus other = campusRepository.save(new Campus("North", "NORTH"));
		AcademicYear year = academicYearRepository.save(
				new AcademicYear("This year", LocalDate.now().minusDays(200), LocalDate.now().plusDays(160)));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(year, campus, grade, null));
		Section section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		Section otherSection = sectionRepository.save(new Section(schoolClassRepository.save(new SchoolClass(year, other, grade, null)), "A", 40, null));
		Long setupUser = user(slug + "-setup", null, null, Set.of("HOSTEL_SETUP"));
		TenantContext.set(organisation.getId(), setupUser);
		Hostel hostel = setup.create(campus.getId(), "Boys Hostel", HostelGenderPolicy.BOYS);
		HostelRoom room = setup.addRooms(hostel.getId(), "Ground", "101", null, 1, 3).get(0);
		return new Fixture(organisation.getId(), setupUser, campus, other, year, schoolClass, section, otherSection, hostel, room,
				bedRepository.findByHostel(hostel.getId()));
	}

	/** A signed-in user with exactly these permissions, limited to the campus when one is given. */
	private Long user(String name, Person person, Campus campus, Set<String> codes) {
		User user = userRepository.save(new User(name + "@example.test", null, "x"));
		Role role = new Role("Role " + name, null, false);
		codes.forEach(code -> role.grant(permissionRepository.findByCode(code)
				.orElseGet(() -> permissionRepository.save(new Permission(code, "hostel", code)))));
		membershipRepository.save(new OrganisationMembership(user, person != null ? person : personRepository.save(new Person("User", name)),
				roleRepository.save(role), campus));
		return user.getId();
	}

	private StudentService studentService() {
		return new StudentService(studentRepository, enrollmentRepository, studentDocumentRepository, studentExitRepository, sectionRepository,
				gradeLevelRepository, null, null, studentIdGenerator, auditLogService,
				new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper()));
	}

	private Student student(Section section, String admissionNumber, String gender) {
		Person person = new Person("Student", admissionNumber);
		ReflectionTestUtils.setField(person, "gender", gender);
		Student student = studentService().admit(personRepository.save(person), admissionNumber, LocalDate.now().minusDays(150), null, null, null,
				null, null, null, null, null, null, null, null);
		studentService().enroll(student, section.getSchoolClass().getAcademicYear(), section, null, LocalDate.now().minusDays(150));
		return student;
	}

	private FeeStructure fee(Fixture f, FeeCategoryType type) {
		FeeStructureGroup group = feeService.createFeeStructureGroup("Fees " + type, f.year(), f.schoolClass());
		FeeCategory category = feeService.createCategory(type.name(), type + " fee", null, type);
		return feeService.createFeeStructure(group, category, new BigDecimal("2000.00"),
				List.of(new FeeService.InstallmentInput(1, LocalDate.now().minusDays(20), new BigDecimal("500.00")),
						new FeeService.InstallmentInput(2, LocalDate.now().plusDays(60), new BigDecimal("700.00")),
						new FeeService.InstallmentInput(3, LocalDate.now().plusDays(120), new BigDecimal("800.00"))));
	}

	private List<Integer> invoicedInstallments(Student student) {
		StudentEnrollment enrollment = enrollmentRepository.findByStudentIdAndCurrentTrue(student.getId()).orElseThrow();
		return invoiceRepository.findByStudentFeeAssignment_StudentEnrollmentId(enrollment.getId()).stream()
				.map(Invoice::getFeeStructureInstallment).map(installment -> installment.getInstallmentNumber()).sorted().toList();
	}

	@Test
	void aBedHoldsOneStudentAndAStudentHoldsOneBed() {
		Fixture f = fixture("hostel-one-each");
		Student first = student(f.section(), "A1", "MALE");
		Student second = student(f.section(), "A2", "male");
		stays.allot(f.beds().get(0).getId(), first.getId(), START, null, false);

		assertThatThrownBy(() -> stays.allot(f.beds().get(0).getId(), second.getId(), START, null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already taken");
		assertThatThrownBy(() -> stays.allot(f.beds().get(1).getId(), first.getId(), START, null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already has a hostel bed");
	}

	@Test
	void twoPeopleAllottingTheSameBedAtOnceLeaveOneStay() throws Exception {
		Fixture f = fixture("hostel-race");
		List<Long> students = IntStream.range(0, 4).mapToObj(i -> student(f.section(), "R" + i, "Male").getId()).toList();
		CyclicBarrier barrier = new CyclicBarrier(students.size());
		ExecutorService pool = Executors.newFixedThreadPool(students.size());
		try {
			List<Future<Boolean>> results = students.stream().map(id -> pool.submit((Callable<Boolean>) () -> {
				TenantContext.set(f.orgId(), f.setupUser());
				try {
					barrier.await();
					stays.allot(f.beds().get(0).getId(), id, START, null, false);
					return true;
				} catch (RuntimeException refused) {
					return false;
				} finally {
					TenantContext.clear();
				}
			})).toList();
			int won = 0;
			for (Future<Boolean> result : results) {
				won += result.get() ? 1 : 0;
			}
			assertThat(won).isEqualTo(1);
		} finally {
			pool.shutdownNow();
		}
		assertThat(stayRepository.findResidents(f.hostel().getId())).hasSize(1);
	}

	@Test
	void severalRoomsAreNumberedUpwardsWithTheirBedsOrNotAtAll() {
		Fixture f = fixture("hostel-bulk-rooms");
		Long hostelId = f.hostel().getId();

		assertThat(setup.addRooms(hostelId, "1", "A-09", "Dormitory", 3, 4)).extracting(HostelRoom::getRoomNumber)
				.containsExactly("A-09", "A-10", "A-11");
		assertThat(bedRepository.findByHostel(hostelId)).hasSize(3 + 12);

		// 101 exists already, so 100 and 102 must not be created either.
		assertThatThrownBy(() -> setup.addRooms(hostelId, null, "100", null, 3, 2))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already has room 101");
		assertThat(bedRepository.findByHostel(hostelId)).hasSize(15);
		assertThatThrownBy(() -> setup.addRooms(hostelId, null, "Annex", null, 2, 2)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> setup.addRooms(hostelId, null, "500", null, 0, 2)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> setup.addRooms(hostelId, null, "500", null, 101, 2)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> setup.addRooms(hostelId, null, "500", null, 20, 51)).isInstanceOf(InvalidRequestException.class);
		assertThat(setup.addRooms(hostelId, null, "Annex", null, 1, 1)).extracting(HostelRoom::getRoomNumber).containsExactly("Annex");
	}

	@Test
	void manyStudentsFillTheFreeBedsInOrderOrNobodyIsAllotted() {
		Fixture f = fixture("hostel-bulk-allot");
		Long hostelId = f.hostel().getId();
		FeeStructure hostelFee = fee(f, FeeCategoryType.HOSTEL);
		Long feeId = hostelFee.getFeeCategory().getId();
		HostelRoom second = setup.addRooms(hostelId, null, "102", null, 1, 2).get(0);
		Long first = student(f.section(), "B1", "Male").getId();
		Long unknown = student(f.section(), "B2", null).getId();
		Long third = student(f.section(), "B3", "M").getId();
		Long girl = student(f.section(), "B4", "Female").getId();
		student(f.otherSection(), "B5", "Male");
		stays.allot(f.beds().get(0).getId(), first, START, null, false);

		assertThat(stays.candidates(hostelId)).extracting(e -> e.getStudent().getId()).containsExactlyInAnyOrder(unknown, third);

		// The refusal comes at the second student; the first must not keep a bed or a fee.
		assertThatThrownBy(() -> stays.allotMany(hostelId, null, null, List.of(third, girl), START, feeId, true))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("Student B4");
		assertThatThrownBy(() -> stays.allotMany(hostelId, null, null, List.of(third, unknown), START, feeId, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("gender is not recorded");
		assertThatThrownBy(() -> stays.allotMany(hostelId, null, null, List.of(third, third), START, null, false)).isInstanceOf(InvalidRequestException.class);
		assertThat(stayRepository.findResidents(hostelId)).hasSize(1);
		assertThat(feeAssignmentRepository.findAll()).noneMatch(a -> a.getFeeStructure().getId().equals(hostelFee.getId()));

		List<HostelStay> allotted = stays.allotMany(hostelId, null, null, List.of(third, unknown), START, feeId, true);
		assertThat(allotted).extracting(stay -> stay.getBed().getId()).containsExactly(f.beds().get(1).getId(), f.beds().get(2).getId());
		assertThat(allotted).allMatch(stay -> stay.getStudentFeeAssignment().getFeeStructure().getId().equals(hostelFee.getId()));

		Long fourth = student(f.section(), "B6", "Male").getId();
		assertThatThrownBy(() -> stays.allotMany(hostelId, f.room().getId(), null, List.of(fourth), START, null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("Only 0 beds are free");
		assertThat(stays.allotMany(hostelId, second.getId(), null, List.of(fourth), START, null, false).get(0).getBed().getRoom().getId())
				.isEqualTo(second.getId());
	}

	@Test
	void theChosenHostelFeeIsGivenAtTheAmountOfTheStudentsClass() {
		Fixture f = fixture("hostel-fee-choice");
		Long hostelId = f.hostel().getId();
		FeeStructure priced = fee(f, FeeCategoryType.HOSTEL);
		fee(f, FeeCategoryType.GENERAL);
		FeeCategory unpriced = feeService.createCategory("HOSTEL_AC", "AC room fee", null, FeeCategoryType.HOSTEL);
		Long boy = student(f.section(), "F1", "Male").getId();
		Long other = student(f.section(), "F2", "Male").getId();
		Long lastBed = f.beds().get(2).getId();

		List<HostelStayService.HostelFee> fees = stays.hostelFees(hostelId);
		assertThat(fees).extracting(fee -> fee.category().getId()).containsExactlyInAnyOrder(priced.getFeeCategory().getId(), unpriced.getId());
		assertThat(fees).filteredOn(fee -> fee.category().getId().equals(unpriced.getId())).allMatch(fee -> fee.amountByClass().isEmpty());
		assertThat(fees).filteredOn(fee -> !fee.category().getId().equals(unpriced.getId()))
				.allMatch(fee -> fee.amountByClass().get(f.schoolClass().getId()).compareTo(new BigDecimal("2000.00")) == 0);

		assertThatThrownBy(() -> stays.allotMany(hostelId, null, null, List.of(boy), START, unpriced.getId(), false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("No amount is set");
		assertThatThrownBy(() -> stays.allotMany(hostelId, null, lastBed, List.of(boy, other), START, null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("One bed holds one student");
		assertThat(stayRepository.findResidents(hostelId)).isEmpty();

		HostelStay stay = stays.allotMany(hostelId, null, lastBed, List.of(boy), START, priced.getFeeCategory().getId(), false).get(0);
		assertThat(stay.getBed().getId()).isEqualTo(lastBed);
		assertThat(stay.getStudentFeeAssignment().getFeeStructure().getId()).isEqualTo(priced.getId());
		assertThatThrownBy(() -> stays.allotMany(hostelId, null, lastBed, List.of(other), START, null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("no longer free");

		TenantContext.set(f.orgId(), user("hostel-fee-north", null, f.otherCampus(), Set.of("HOSTEL_SETUP")));
		assertThatThrownBy(() -> stays.hostelFees(hostelId)).isInstanceOf(IllegalArgumentException.class);
		Fixture theirs = fixture("hostel-fee-choice-b");
		assertThatThrownBy(() -> stays.hostelFees(hostelId)).isInstanceOf(IllegalArgumentException.class);
		assertThat(stays.hostelFees(theirs.hostel().getId())).isEmpty();
		assertThatThrownBy(() -> stays.allotMany(theirs.hostel().getId(), null, lastBed, List.of(boy), START, null, false))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void manyStudentsCannotBeAllottedInAnotherCampusOrSchoolsHostel() {
		Fixture f = fixture("hostel-bulk-scope");
		Long boy = student(f.section(), "S1", "Male").getId();
		TenantContext.set(f.orgId(), user("hostel-bulk-north", null, f.otherCampus(), Set.of("HOSTEL_SETUP")));
		assertThatThrownBy(() -> stays.candidates(f.hostel().getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> stays.allotMany(f.hostel().getId(), null, null, List.of(boy), START, null, false)).isInstanceOf(IllegalArgumentException.class);

		Fixture theirs = fixture("hostel-bulk-scope-b");
		assertThatThrownBy(() -> stays.candidates(f.hostel().getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> stays.allotMany(f.hostel().getId(), null, null, List.of(boy), START, null, false)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> stays.allotMany(theirs.hostel().getId(), null, null, List.of(boy), START, null, false)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void genderPolicyCampusAndDatesAreChecked() {
		Fixture f = fixture("hostel-rules");
		Long bed = f.beds().get(0).getId();

		assertThatThrownBy(() -> stays.allot(bed, student(f.section(), "G1", "Female").getId(), START, null, true))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("recorded gender");
		assertThatThrownBy(() -> stays.allot(bed, student(f.otherSection(), "G2", "Male").getId(), START, null, false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("different campus");
		Student boy = student(f.section(), "G3", "Male");
		assertThatThrownBy(() -> stays.allot(bed, boy.getId(), LocalDate.now().plusDays(3), null, false)).isInstanceOf(InvalidRequestException.class);

		Student unknown = student(f.section(), "G4", null);
		assertThatThrownBy(() -> stays.allot(bed, unknown.getId(), START, null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("gender is not recorded");
		HostelStay stay = stays.allot(bed, unknown.getId(), START, null, true);
		assertThat(auditLogRepository.findAll()).anyMatch(log -> "HOSTEL_BED_ALLOTTED".equals(log.getAction()) && stay.getId().equals(log.getEntityId()));

		stays.vacate(stay.getId(), LATER, "Went home");
		assertThatThrownBy(() -> stays.allot(bed, boy.getId(), LATER.minusDays(1), null, false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("in use until");
		stays.allot(bed, boy.getId(), LATER, null, false);
	}

	@Test
	void changingBedKeepsTheFeeAndVacatingStopsOnlyWhatIsNotInvoiced() {
		Fixture f = fixture("hostel-fee");
		FeeStructure hostelFee = fee(f, FeeCategoryType.HOSTEL);
		FeeStructure tuition = fee(f, FeeCategoryType.GENERAL);
		Student student = student(f.section(), "F1", "Male");
		assertThat(stays.feeOptions(student.getId())).extracting(FeeStructure::getId).containsExactly(hostelFee.getId());
		assertThatThrownBy(() -> stays.allot(f.beds().get(0).getId(), student.getId(), START, tuition.getId(), false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("hostel fee");

		HostelStay stay = stays.allot(f.beds().get(0).getId(), student.getId(), START, hostelFee.getId(), false);
		HostelStay moved = stays.changeBed(stay.getId(), f.beds().get(1).getId(), LATER, false);
		assertThat(stayRepository.findById(stay.getId()).orElseThrow().getStatus()).isEqualTo(HostelStayStatus.ENDED);
		assertThat(moved.getStudentFeeAssignment().getId()).isEqualTo(stay.getStudentFeeAssignment().getId());

		StudentFeeAssignment assignment = feeAssignmentRepository.findById(stay.getStudentFeeAssignment().getId()).orElseThrow();
		// What is due and the next one are invoiced at once; changing bed adds nothing.
		assertThat(invoicedInstallments(student)).containsExactly(1, 2);
		// A revision after invoicing replaces the row the stay points at; vacating must still end the live one.
		StudentFeeAssignment revised = feeService.reviseAssignment(assignment, new BigDecimal("100.00"), "Sibling", 1L);
		assertThat(revised.getId()).isNotEqualTo(assignment.getId());

		stays.vacate(moved.getId(), LocalDate.now(), "Went home");

		assertThat(feeAssignmentRepository.findById(revised.getId()).orElseThrow().getStatus()).isEqualTo(StudentFeeAssignmentStatus.ENDED);
		assertThat(stays.openInvoices(moved.getId())).hasSize(2);
		assertThatThrownBy(() -> stays.vacate(moved.getId(), LocalDate.now(), "Again")).isInstanceOf(IllegalStateException.class);

		// Back in the same year: the same fee carries on, and nothing already invoiced is charged again.
		HostelStay back = stays.allot(f.beds().get(0).getId(), student.getId(), LocalDate.now(), hostelFee.getId(), false);
		assertThat(back.getStudentFeeAssignment().getId()).isEqualTo(revised.getId());
		assertThat(feeAssignmentRepository.findById(revised.getId()).orElseThrow().getStatus()).isEqualTo(StudentFeeAssignmentStatus.ACTIVE);
		assertThat(invoicedInstallments(student)).containsExactly(1, 2);
	}

	@Test
	void leavingTheSchoolFreesTheBedEvenWithTheModuleOff() {
		Fixture f = fixture("hostel-exit");
		assertThat(moduleAccessService.isEnabled(f.orgId(), AppModule.HOSTEL)).isFalse();
		Student student = student(f.section(), "E1", "Male");
		HostelStay stay = stays.allot(f.beds().get(0).getId(), student.getId(), START, null, false);
		StudentService students = studentService();
		ReflectionTestUtils.setField(students, "exitListeners", List.of(stays));

		// An exit dated before the stay started cannot give the stay a negative length.
		inTransaction(() -> students.recordExit(student, StudentExitType.WITHDRAWAL, START.minusDays(5), "Moved", null, null));

		HostelStay ended = stayRepository.findById(stay.getId()).orElseThrow();
		assertThat(ended.getStatus()).isEqualTo(HostelStayStatus.ENDED);
		assertThat(ended.getToDate()).isEqualTo(START);
		assertThat(stayRepository.existsByBedIdAndStatus(f.beds().get(0).getId(), HostelStayStatus.ACTIVE)).isFalse();
	}

	/** Whichever goes first, a student who left must not keep a bed or a running hostel fee. */
	@Test
	void leavingWhileABedIsBeingAllottedLeavesNoBedAndNoRunningFee() throws Exception {
		Fixture f = fixture("hostel-exit-race");
		FeeStructure hostelFee = fee(f, FeeCategoryType.HOSTEL);
		StudentService students = studentService();
		ReflectionTestUtils.setField(students, "exitListeners", List.of(stays));
		TransactionTemplate transaction = new TransactionTemplate(transactionManager);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			for (int i = 0; i < 10; i++) {
				Student student = student(f.section(), "X" + i, "Male");
				CyclicBarrier barrier = new CyclicBarrier(2);
				Future<?> allotting = pool.submit(() -> as(f, barrier,
						() -> stays.allot(f.beds().get(0).getId(), student.getId(), LocalDate.now(), hostelFee.getId(), false)));
				Future<?> leaving = pool.submit(() -> as(f, barrier, () -> transaction.execute(
						status -> students.recordExit(student, StudentExitType.WITHDRAWAL, LocalDate.now(), "Moved", null, null))));
				try {
					allotting.get();
				} catch (ExecutionException refused) {
					assertThat(refused.getCause()).isInstanceOf(IllegalStateException.class).hasMessageContaining("active student");
				}
				leaving.get();
				assertThat(stayRepository.existsByStudentIdAndStatus(student.getId(), HostelStayStatus.ACTIVE)).isFalse();
			}
		} finally {
			pool.shutdownNow();
		}
		assertThat(feeAssignmentRepository.findAll()).noneMatch(assignment -> assignment.getStatus() == StudentFeeAssignmentStatus.ACTIVE);
	}

	/** The service here is built by hand, without the proxy that would start its transaction. */
	private void inTransaction(Runnable action) {
		new TransactionTemplate(transactionManager).executeWithoutResult(status -> action.run());
	}

	private static Object as(Fixture f, CyclicBarrier barrier, Callable<?> action) throws Exception {
		TenantContext.set(f.orgId(), f.setupUser());
		try {
			barrier.await();
			return action.call();
		} finally {
			TenantContext.clear();
		}
	}

	@Test
	void setupChangesAndTheFeeGivenAreAudited() {
		Fixture f = fixture("hostel-audit");
		FeeStructure hostelFee = fee(f, FeeCategoryType.HOSTEL);
		setup.updateRoom(f.room().getId(), "1", "101A", null);
		setup.addBed(f.room().getId(), "Window");
		stays.allot(f.beds().get(0).getId(), student(f.section(), "AU1", "Male").getId(), START, hostelFee.getId(), false);

		assertThat(auditLogRepository.findAll()).extracting(AuditLog::getAction).contains("HOSTEL_ROOM_UPDATED", "HOSTEL_BED_ADDED");
		assertThat(auditLogRepository.findAll()).filteredOn(entry -> entry.getAction().equals("HOSTEL_BED_ALLOTTED"))
				.anySatisfy(entry -> assertThat(entry.getAfterValue().replaceAll("[\\\\ ]", "")).contains("\"feeStructureId\":" + hostelFee.getId(), "invoiceIds"));
	}

	@Test
	void aClassWithTwoAmountsForAHostelFeeIsShownWithoutOneAndRefused() {
		Fixture f = fixture("hostel-two-amounts");
		FeeStructure first = fee(f, FeeCategoryType.HOSTEL);
		FeeStructureGroup group = feeService.createFeeStructureGroup("More fees", f.year(), f.schoolClass());
		feeService.createFeeStructure(group, first.getFeeCategory(), new BigDecimal("900.00"),
				List.of(new FeeService.InstallmentInput(1, LocalDate.now(), new BigDecimal("900.00"))));
		Long boy = student(f.section(), "T1", "Male").getId();

		assertThat(stays.hostelFees(f.hostel().getId())).allMatch(fee -> fee.amountByClass().isEmpty());
		assertThatThrownBy(() -> stays.allotMany(f.hostel().getId(), null, null, List.of(boy), START, first.getFeeCategory().getId(), false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("more than one amount");
	}

	@Test
	void aBedCannotStartBeforeAdmissionOrGoToSomeoneWhoLeft() {
		Fixture f = fixture("hostel-left");
		Student student = student(f.section(), "L1", "Male");
		Long bed = f.beds().get(0).getId();
		assertThatThrownBy(() -> stays.allot(bed, student.getId(), LocalDate.now().minusDays(151), null, false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("admitted");
		stays.allot(bed, student.getId(), START, null, false);
		StudentService students = studentService();
		ReflectionTestUtils.setField(students, "exitListeners", List.of(stays));

		// Recorded ahead of its date: the bed is free from today, not from the future exit date.
		inTransaction(() -> students.recordExit(student, StudentExitType.WITHDRAWAL, LocalDate.now().plusDays(20), "Moving", null, null));

		assertThat(stayRepository.lastDayOfBed(bed)).isEqualTo(LocalDate.now());
		assertThatThrownBy(() -> stays.allot(bed, student.getId(), LocalDate.now(), null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("active student");
	}

	@Test
	void aPromotedBoarderCanChangeBedAndStillHasTheirFeeEnded() {
		Fixture f = fixture("hostel-promoted");
		FeeStructure hostelFee = fee(f, FeeCategoryType.HOSTEL);
		Student student = student(f.section(), "P1", "Male");
		HostelStay stay = stays.allot(f.beds().get(0).getId(), student.getId(), START, hostelFee.getId(), false);
		AcademicYear next = academicYearRepository.save(
				new AcademicYear("Next year", LocalDate.now().plusDays(161), LocalDate.now().plusDays(500)));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 6", 6, null));
		Section nextSection = sectionRepository.save(
				new Section(schoolClassRepository.save(new SchoolClass(next, f.campus(), grade, null)), "A", 40, null));
		StudentEnrollment old = enrollmentRepository.findByStudentIdAndCurrentTrue(student.getId()).orElseThrow();
		ReflectionTestUtils.setField(old, "current", false);
		ReflectionTestUtils.setField(old, "currentMarker", null);
		enrollmentRepository.saveAndFlush(old);
		StudentEnrollment promoted = studentService().enroll(student, next, nextSection, null, LocalDate.now());
		AcademicYear closed = academicYearRepository.findById(f.year().getId()).orElseThrow();
		ReflectionTestUtils.setField(closed, "status", AcademicYearStatus.CLOSED);
		academicYearRepository.saveAndFlush(closed);

		HostelStay moved = stays.changeBed(stay.getId(), f.beds().get(1).getId(), LocalDate.now(), false);
		assertThat(moved.getStudentEnrollment().getId()).isEqualTo(promoted.getId());

		stays.vacate(moved.getId(), LocalDate.now(), "Went home");
		assertThat(feeAssignmentRepository.findById(stay.getStudentFeeAssignment().getId()).orElseThrow().getStatus())
				.isEqualTo(StudentFeeAssignmentStatus.ENDED);
	}

	@Test
	void nothingOccupiedCanBeClosedOrRepurposed() {
		Fixture f = fixture("hostel-occupied");
		HostelBed bed = f.beds().get(0);
		HostelStay stay = stays.allot(bed.getId(), student(f.section(), "O1", "Male").getId(), START, null, false);
		Long hostelId = f.hostel().getId();

		assertThatThrownBy(() -> setup.changeBedStatus(bed.getId(), HostelBedStatus.RETIRED)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> setup.changeRoomStatus(f.room().getId(), HostelStatus.INACTIVE)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> setup.changeStatus(hostelId, HostelStatus.INACTIVE)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> setup.update(hostelId, "Boys Hostel", HostelGenderPolicy.GIRLS)).isInstanceOf(IllegalStateException.class);

		stays.vacate(stay.getId(), LocalDate.now(), "Left");
		setup.changeStatus(hostelId, HostelStatus.INACTIVE);
		assertThatThrownBy(() -> stays.allot(f.beds().get(1).getId(), student(f.section(), "O2", "Male").getId(), LocalDate.now(), null, false))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("not in use");
	}

	@Test
	void aWardenSeesOnlyTheirOwnHostelAndOnlyWhileOnDuty() {
		Fixture f = fixture("hostel-warden");
		Hostel other = setup.create(f.campus().getId(), "Second Hostel", HostelGenderPolicy.MIXED);
		HostelStay stay = stays.allot(f.beds().get(0).getId(), student(f.section(), "W1", "Male").getId(), START, null, false);
		Person person = personRepository.save(new Person("Asha", "Rao"));
		StaffProfile staff = staffProfileRepository.save(new StaffProfile(person, f.campus(), "W-1",
				designationRepository.save(new Designation("Warden")), null, START, EmploymentType.PERMANENT));
		Long warden = user("hostel-warden-user", person, f.campus(), Set.of("HOSTEL_VIEW", "HOSTEL_ALLOCATE"));

		TenantContext.set(f.orgId(), warden);
		assertThat(setup.list(null)).isEmpty();
		assertThatThrownBy(() -> stays.vacate(stay.getId(), LocalDate.now(), "No")).isInstanceOf(IllegalArgumentException.class);

		TenantContext.set(f.orgId(), f.setupUser());
		HostelWarden duty = setup.addWarden(f.hostel().getId(), staff.getId(), HostelWardenRole.WARDEN, START);
		assertThatThrownBy(() -> setup.addWarden(f.hostel().getId(), staff.getId(), HostelWardenRole.ASSISTANT, START))
				.isInstanceOf(IllegalStateException.class);

		TenantContext.set(f.orgId(), warden);
		assertThat(setup.list(null)).extracting(Hostel::getId).containsExactly(f.hostel().getId());
		assertThatThrownBy(() -> setup.get(other.getId())).isInstanceOf(IllegalArgumentException.class);
		assertThat(stays.history(stay.getStudent().getId())).hasSize(1);

		TenantContext.set(f.orgId(), f.setupUser());
		setup.endWarden(duty.getId(), LocalDate.now().minusDays(1));
		TenantContext.set(f.orgId(), warden);
		assertThat(setup.list(null)).isEmpty();
		assertThat(stays.history(stay.getStudent().getId())).isEmpty();
	}

	@Test
	void setupHolderOfAnotherCampusCannotReachTheHostel() {
		Fixture f = fixture("hostel-campus");
		Long north = user("hostel-north", null, f.otherCampus(), Set.of("HOSTEL_SETUP"));
		TenantContext.set(f.orgId(), north);

		assertThat(setup.list(null)).isEmpty();
		assertThatThrownBy(() -> setup.get(f.hostel().getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> setup.addBed(f.room().getId(), "X")).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> setup.changeBedStatus(f.beds().get(0).getId(), HostelBedStatus.RETIRED)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> setup.create(f.campus().getId(), "Sneaky", HostelGenderPolicy.MIXED)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void anotherSchoolCannotReachAnything() {
		Fixture mine = fixture("hostel-tenant-a");
		HostelStay stay = stays.allot(mine.beds().get(0).getId(), student(mine.section(), "T1", "Male").getId(), START, null, false);
		Fixture theirs = fixture("hostel-tenant-b");
		Student theirStudent = student(theirs.section(), "T2", "Male");

		assertThat(setup.list(null)).extracting(Hostel::getId).containsExactly(theirs.hostel().getId());
		assertThatThrownBy(() -> setup.get(mine.hostel().getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> stays.allot(mine.beds().get(1).getId(), theirStudent.getId(), START, null, false)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> stays.vacate(stay.getId(), LocalDate.now(), "No")).isInstanceOf(IllegalArgumentException.class);
		assertThat(stayRepository.findResidents(mine.hostel().getId())).isEmpty();
	}
}
