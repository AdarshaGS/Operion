package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import com.operion.academic.AcademicService;
import com.operion.academic.ClassSectionImportService;
import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.api.ClassSectionImportController;
import com.operion.academic.api.CreateSchoolClassRequest;
import com.operion.academic.api.SchoolClassController;
import com.operion.academic.api.SchoolClassResponse;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.CampusScope;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.PermissionChecker;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.customfield.CustomFieldService;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.parent.StudentGuardianRepository;
import com.operion.academic.StudentEnrolmentImportService;
import com.operion.student.StudentPromotionService.Action;
import com.operion.student.StudentPromotionService.Decision;
import com.operion.student.api.EnrollStudentRequest;
import com.operion.student.api.PromotionController;
import com.operion.student.api.StudentController;
import com.operion.student.api.StudentEnrollmentController;
import com.operion.student.api.StudentEnrolmentImportController;
import com.operion.student.api.StudentExportResponse;
import com.operion.student.api.StudentListRowResponse;
import com.operion.student.api.StudentResponse;
import com.operion.student.api.TransferRequestController;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.HandlerMapping;

/** A caller tied to campus A sees campus A's students and classes only, in single reads, lists, exports and writes. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class StudentCampusScopeTest {

	private static final AtomicInteger UNIQUE = new AtomicInteger();

	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private UserRepository userRepository;
	@Autowired
	private PersonRepository personRepository;
	@Autowired
	private RoleRepository roleRepository;
	@Autowired
	private OrganisationMembershipRepository membershipRepository;
	@Autowired
	private CampusRepository campusRepository;
	@Autowired
	private AcademicYearRepository academicYearRepository;
	@Autowired
	private GradeLevelRepository gradeLevelRepository;
	@Autowired
	private SchoolClassRepository schoolClassRepository;
	@Autowired
	private SectionRepository sectionRepository;
	@Autowired
	private StudentRepository studentRepository;
	@Autowired
	private StudentEnrollmentRepository enrollmentRepository;
	@Autowired
	private StudentGuardianRepository studentGuardianRepository;
	@Autowired
	private TransferRequestRepository transferRequestRepository;

	private User user;
	private CampusScope scope;
	private StudentCampusAccess access;
	private CampusScopeInterceptor interceptor;
	private StudentController students;
	private Campus campusA;
	private Campus campusB;
	private Campus campusC;
	private AcademicYear oldYear;
	private AcademicYear year;
	private Section sectionA;
	private Section sectionB;
	private Section oldSectionA;
	private Section oldSectionB;
	private Student atA;
	private Student atB;
	private Student unplaced;
	private Student leftA;
	private Student leftB;
	private Student movedToB;

	@BeforeEach
	void setUp() {
		int n = UNIQUE.incrementAndGet();
		Organisation org = organisationRepository.save(new Organisation("Campus School", "Trust", "campus-school-" + n));
		user = userRepository.save(new User("campus" + n + "@example.com", null, "hash"));
		TenantContext.set(org.getId(), user.getId());
		campusA = campusRepository.save(new Campus("A", "A"));
		campusB = campusRepository.save(new Campus("B", "B"));
		campusC = campusRepository.save(new Campus("C", "C"));
		Role role = roleRepository.save(new Role("Office", "r", false, false, false));
		membershipRepository.save(new OrganisationMembership(user, personRepository.save(new Person("Office", "User")), role, campusA, null, false));

		scope = new CampusScope(membershipRepository);
		access = new StudentCampusAccess(scope, studentRepository, sectionRepository);
		interceptor = new CampusScopeInterceptor(scope, access, schoolClassRepository);
		students = new StudentController(mock(StudentService.class), studentRepository, personRepository,
				mock(StudentImportService.class), enrollmentRepository, studentGuardianRepository,
				mock(CustomFieldService.class), scope, access);

		oldYear = academicYearRepository.save(new AcademicYear("2024-25", LocalDate.of(2024, 4, 1), LocalDate.of(2025, 3, 31)));
		year = academicYearRepository.save(new AcademicYear("2025-26", LocalDate.of(2025, 4, 1), LocalDate.of(2026, 3, 31)));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 1", 1, "PRIMARY"));
		sectionA = section(year, campusA, grade);
		sectionB = section(year, campusB, grade);
		oldSectionA = section(oldYear, campusA, grade);
		oldSectionB = section(oldYear, campusB, grade);

		atA = student("atA");
		enrol(atA, year, sectionA);
		atB = student("atB");
		enrol(atB, year, sectionB);
		unplaced = student("unplaced");
		leftA = student("leftA");
		past(leftA, oldSectionA);
		leftB = student("leftB");
		past(leftB, oldSectionB);
		movedToB = student("movedToB");
		past(movedToB, oldSectionA);
		enrol(movedToB, year, sectionB);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Section section(AcademicYear in, Campus campus, GradeLevel grade) {
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(in, campus, grade, "Grade 1 " + campus.getName()));
		return sectionRepository.save(new Section(schoolClass, "S", 40, null));
	}

	private Student student(String admissionNumber) {
		Person person = personRepository.save(new Person(admissionNumber, "Pupil"));
		return studentRepository.save(new Student(person, "ID-" + admissionNumber, admissionNumber, LocalDate.of(2024, 4, 1),
				null, null, null, null, null, null, null, null, null, null, null, null));
	}

	private StudentEnrollment enrol(Student student, AcademicYear in, Section section) {
		return enrollmentRepository.save(new StudentEnrollment(student, in, section, null, in.getStartDate()));
	}

	private void past(Student student, Section section) {
		StudentEnrollment enrollment = enrol(student, oldYear, section);
		enrollment.close(StudentEnrollmentStatus.PROMOTED, oldYear.getEndDate());
		enrollmentRepository.save(enrollment);
	}

	private void makeOrganisationWide() {
		OrganisationMembership wide = new OrganisationMembership(user,
				personRepository.save(new Person("Wide", "Member")),
				roleRepository.save(new Role("Wide", "r", false, false, false)), null, null, false);
		membershipRepository.save(wide);
	}

	private boolean open(String variable, Object id) {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/x");
		request.setAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE, Map.of(variable, String.valueOf(id)));
		return interceptor.preHandle(request, new MockHttpServletResponse(), new Object());
	}

	@Test
	void aSingleRecordOnAnotherCampusLooksMissing() {
		assertThat(open("studentId", atA.getId())).isTrue();
		assertThat(open("sectionId", sectionA.getId())).isTrue();
		assertThat(open("classId", sectionA.getSchoolClass().getId())).isTrue();

		assertThatThrownBy(() -> open("studentId", atB.getId()))
				.isInstanceOf(IllegalArgumentException.class).hasMessage("No student with id " + atB.getId());
		assertThatThrownBy(() -> open("sectionId", sectionB.getId())).hasMessage("No section with id " + sectionB.getId());
		assertThatThrownBy(() -> open("classId", sectionB.getSchoolClass().getId())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void currentPlacementDecidesThenPastPlacementAndUnplacedStudentsAreOpen() {
		assertThat(open("studentId", unplaced.getId())).isTrue();
		assertThat(open("studentId", leftA.getId())).isTrue();
		assertThatThrownBy(() -> open("studentId", leftB.getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> open("studentId", movedToB.getId())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void noOtherSpellingOfAnIdGetsRoundTheCheck() {
		String hex = Long.toHexString(atB.getId());
		for (String spelling : List.of("0x" + hex, "#" + hex, " " + atB.getId(), "+" + atB.getId())) {
			assertThatThrownBy(() -> open("studentId", spelling)).as(spelling).isInstanceOf(IllegalArgumentException.class);
		}
	}

	@Test
	void idsThatDoNotExistOrDoNotParseAreLeftToTheController() {
		assertThat(open("studentId", 999_999_999L)).isTrue();
		assertThat(open("sectionId", 999_999_999L)).isTrue();
		assertThat(open("classId", "abc")).isTrue();
	}

	@Test
	void listAndExportAndSearchLeaveOutOtherCampuses() {
		String[] visible = { "atA", "unplaced", "leftA" };
		assertThat(students.list()).extracting(StudentResponse::admissionNumber).containsExactlyInAnyOrder(visible);
		assertThat(students.export()).extracting(StudentExportResponse::admissionNumber).containsExactlyInAnyOrder(visible);

		var firstPage = students.search(null, null, null, null, null, null, null, PageRequest.of(0, 2, Sort.by("id")));
		assertThat(firstPage.content()).hasSize(2);
		assertThat(firstPage.totalElements()).isEqualTo(3);
		var all = students.search(null, null, null, null, null, null, null, PageRequest.of(0, 25, Sort.by("id")));
		assertThat(all.content()).extracting(StudentListRowResponse::admissionNumber).containsExactlyInAnyOrder(visible);
		// Asking for the other campus by id does not get round the limit.
		assertThat(students.search(null, null, null, null, campusB.getId(), null, null, PageRequest.of(0, 25, Sort.by("id")))
				.totalElements()).isZero();
	}

	@Test
	void anOrganisationWideMembershipSeesEveryone() {
		makeOrganisationWide();
		assertThat(open("studentId", atB.getId())).isTrue();
		assertThat(students.list()).hasSize(6);
		assertThat(students.search(null, null, null, null, null, null, null, PageRequest.of(0, 25, Sort.by("id"))).totalElements())
				.isEqualTo(6);
	}

	@Test
	void enrollingIntoAnotherCampusSectionIsRefused() {
		AdmissionEnrollmentPort port = mock(AdmissionEnrollmentPort.class);
		StudentEnrollmentController controller = new StudentEnrollmentController(mock(StudentService.class), port,
				studentRepository, enrollmentRepository, academicYearRepository, sectionRepository, access);
		assertThatThrownBy(() -> controller.enroll(unplaced.getId(),
				new EnrollStudentRequest(year.getId(), sectionB.getId(), null, year.getStartDate())))
				.isInstanceOf(IllegalArgumentException.class).hasMessage("No section with id " + sectionB.getId());
		verifyNoInteractions(port);
	}

	@Test
	void aPromotionRunNamingAnotherCampusIsRefusedBeforeAnythingIsApplied() {
		StudentPromotionService service = mock(StudentPromotionService.class);
		PromotionController controller = new PromotionController(service, mock(StudentPromotionPreviewService.class),
				mock(PermissionChecker.class), access, scope, schoolClassRepository);
		LocalDate date = year.getStartDate();
		assertThatThrownBy(() -> controller.promote(new PromotionController.PromotionRequest(year.getId(), date,
				List.of(new Decision(atA.getId(), Action.PROMOTE, sectionA.getId(), null),
						new Decision(atB.getId(), Action.PROMOTE, sectionA.getId(), null)))))
				.hasMessage("No student with id " + atB.getId());
		assertThatThrownBy(() -> controller.promote(new PromotionController.PromotionRequest(year.getId(), date,
				List.of(new Decision(atA.getId(), Action.PROMOTE, sectionB.getId(), null)))))
				.hasMessage("No section with id " + sectionB.getId());
		verifyNoInteractions(service);
	}

	@Test
	void classesAndSectionsListOnlyTheCallersCampusAndCannotBeCreatedElsewhere() {
		AcademicService academicService = mock(AcademicService.class);
		SchoolClassController classes = new SchoolClassController(academicService, schoolClassRepository,
				academicYearRepository, campusRepository, gradeLevelRepository, enrollmentRepository, scope);
		assertThat(classes.list(year.getId(), null)).extracting(SchoolClassResponse::id)
				.containsExactly(sectionA.getSchoolClass().getId());
		assertThat(classes.list(year.getId(), campusB.getId())).isEmpty();
		assertThatThrownBy(() -> classes.create(new CreateSchoolClassRequest(year.getId(), campusB.getId(),
				sectionB.getSchoolClass().getGradeLevel().getId(), "New"))).hasMessage("No campus with id " + campusB.getId());
		verifyNoInteractions(academicService);

		ClassSectionImportService importService = mock(ClassSectionImportService.class);
		ClassSectionImportController sections = new ClassSectionImportController(importService, sectionRepository, scope);
		assertThat(sections.export()).hasSize(2); // campus A, this year and last
		assertThatThrownBy(() -> sections.importFile(null, false)).isInstanceOf(AuthorizationDeniedException.class);
		verifyNoInteractions(importService);
	}

	@Test
	void enrolmentImportIsRefusedAndItsExportLeavesOutHiddenStudents() {
		StudentEnrolmentImportService importService = mock(StudentEnrolmentImportService.class);
		StudentEnrolmentImportController controller = new StudentEnrolmentImportController(importService, enrollmentRepository, access);
		assertThatThrownBy(() -> controller.importFile(null, true)).isInstanceOf(AuthorizationDeniedException.class);
		verifyNoInteractions(importService);
		assertThat(controller.export()).hasSize(2); // atA and leftA
	}

	@Test
	void transferRequestsAreSeenByTheSendingAndReceivingCampusOnly() {
		Long actor = TenantContext.getActorId();
		TransferRequest incoming = transferRequestRepository.save(new TransferRequest(atB, campusB, campusA, null, actor));
		TransferRequest unrelated = transferRequestRepository.save(new TransferRequest(atB, campusB, campusC, null, actor));
		TransferRequestController controller = new TransferRequestController(mock(TransferRequestService.class),
				studentRepository, enrollmentRepository, transferRequestRepository, campusRepository, scope);
		assertThat(controller.list(null, "PENDING")).hasSize(1).first()
				.satisfies(found -> assertThat(found.id()).isEqualTo(incoming.getId()));
		assertThatThrownBy(() -> controller.approve(unrelated.getId())).hasMessage("No transfer request with id " + unrelated.getId());
		assertThatThrownBy(() -> controller.reject(unrelated.getId())).isInstanceOf(IllegalArgumentException.class);
	}
}
