package com.operion.search;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.authorization.CampusScope;
import com.operion.authorization.PermissionChecker;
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
import com.operion.modules.AppModule;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.parent.Guardian;
import com.operion.parent.GuardianRelationshipType;
import com.operion.parent.GuardianRepository;
import com.operion.parent.StudentGuardian;
import com.operion.parent.StudentGuardianRepository;
import com.operion.search.api.SearchResultResponse;
import com.operion.student.Student;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentRepository;
import com.operion.student.StudentStatus;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** What the top-bar search finds, and what it must hide: other organisations, other campuses for a campus-limited
 * caller, kinds the caller has no permission or module for, former records, and full phone numbers. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class GlobalSearchServiceTest {

	private static int orgSequence;

	@Autowired private GlobalSearchRepository searchRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private StudentRepository studentRepository;
	@Autowired private StudentEnrollmentRepository enrollmentRepository;
	@Autowired private GuardianRepository guardianRepository;
	@Autowired private StudentGuardianRepository studentGuardianRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private DesignationRepository designationRepository;

	private final Set<String> permissions = new HashSet<>(Set.of("STUDENT_VIEW", "GUARDIAN_VIEW", "HR_VIEW", "CLASS_VIEW"));
	private final Set<AppModule> disabledModules = EnumSet.noneOf(AppModule.class);
	private final CampusScope campusScope = mock(CampusScope.class);
	private GlobalSearchService service;

	private Campus main;
	private Campus branch;
	private AcademicYear year;
	private Section mainFiveA;
	private Student anaya;
	private Student vikram;

	@BeforeEach
	void setUp() {
		PermissionChecker permissionChecker = mock(PermissionChecker.class);
		when(permissionChecker.holdsAny(any(), any())).thenAnswer(call -> {
			Collection<String> codes = call.getArgument(1);
			return codes.stream().anyMatch(permissions::contains);
		});
		ModuleAccessService modules = mock(ModuleAccessService.class);
		when(modules.disabledModules(anyLong())).thenReturn(disabledModules);
		when(campusScope.isUnrestricted()).thenReturn(true);
		when(campusScope.campusIdsForQuery()).thenReturn(Set.of(-1L));
		service = new GlobalSearchService(searchRepository, enrollmentRepository, academicYearRepository, permissionChecker,
				modules, campusScope);

		enterNewOrganisation();
		year = new AcademicYear("2026-2027", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 4, 30));
		year.markCurrent();
		year = academicYearRepository.save(year);
		main = campusRepository.save(new Campus("Main Campus", "MAIN"));
		branch = campusRepository.save(new Campus("Branch Campus", "BRANCH"));
		GradeLevel grade5 = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		mainFiveA = section(year, main, grade5, "A");
		Section branchFiveB = section(year, branch, grade5, "B");
		anaya = student("Anaya", "Rao", "ADM-1", mainFiveA);
		vikram = student("Vikram", "Rao", "ADM-2", branchFiveB);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void findsStudentsOnEveryCampusAndNamesTheCampus() {
		assertThat(find("rao", SearchResultType.STUDENT)).containsExactly(
				new SearchResultResponse(SearchResultType.STUDENT, anaya.getId(), null, "Anaya Rao", "ADM-1 · Grade 5 A · Main Campus"),
				new SearchResultResponse(SearchResultType.STUDENT, vikram.getId(), null, "Vikram Rao", "ADM-2 · Grade 5 B · Branch Campus"));
	}

	@Test
	void matchesFullNameAdmissionNumberAndStudentId() {
		assertThat(labels("  ANAYA   rao ")).containsExactly("Anaya Rao");
		assertThat(labels("rao anaya")).containsExactly("Anaya Rao");
		assertThat(labels("ana ra")).containsExactly("Anaya Rao");
		assertThat(labels("adm-2")).containsExactly("Vikram Rao");
		assertThat(labels("sid-adm-1")).containsExactly("Anaya Rao");
	}

	@Test
	void namesStartingWithTheTextComeFirst() {
		student("Aarav", "Gopal", "ADM-3", mainFiveA);
		student("Zed", null, "ADM-4", mainFiveA);
		student("Pal", "Zutshi", "ADM-5", mainFiveA);
		assertThat(labels("pal")).containsExactly("Pal Zutshi", "Aarav Gopal");
		assertThat(labels("zed")).containsExactly("Zed");
	}

	@Test
	void wildcardsAreMatchedLiterally() {
		assertThat(service.search("%%", null)).isEmpty();
		assertThat(service.search("__", null)).isEmpty();
		assertThat(service.search("!!", null)).isEmpty();
		student("Odd", "50%_!x", "ADM-6", mainFiveA);
		assertThat(labels("50%_!")).containsExactly("Odd 50%_!x");
	}

	@Test
	void formerStudentsAndStaffAreLeftOut() {
		anaya.activate();
		anaya.exit(StudentStatus.GRADUATED);
		studentRepository.save(anaya);
		guardian("Meera", "Iyer", "9876543210", anaya);
		StaffProfile left = staff("Asha", "Pillai", "EMP-1", main);
		left.changeStatus(StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(left);

		assertThat(service.search("anaya", null)).isEmpty();
		assertThat(service.search("meera", null)).isEmpty();
		assertThat(service.search("asha", null)).isEmpty();
	}

	@Test
	void guardianOpensTheChildAndShowsOnlyTheLastFourDigits() {
		guardian("Meera", "Iyer", "+91 98765-43210", anaya);
		SearchResultResponse expected = new SearchResultResponse(SearchResultType.GUARDIAN, anaya.getId(), null, "Meera Iyer",
				"Mother of Anaya Rao · ••••••3210");

		assertThat(service.search("meera", null)).containsExactly(expected);
		assertThat(service.search("98765 43210", null)).containsExactly(expected);
		assertThat(service.search("09876543210", null)).containsExactly(expected);
		assertThat(service.search("3210", null)).containsExactly(expected);
		assertThat(service.search("321", null)).isEmpty();
	}

	@Test
	void guardianLinkThatWasRemovedIsLeftOut() {
		StudentGuardian link = guardian("Meera", "Iyer", "9876543210", anaya);
		link.deactivate();
		studentGuardianRepository.save(link);
		assertThat(service.search("meera", null)).isEmpty();
	}

	@Test
	void findsStaffByNameAndEmployeeCode() {
		StaffProfile asha = staff("Asha", "Pillai", "EMP-77", branch);
		SearchResultResponse expected = new SearchResultResponse(SearchResultType.STAFF, asha.getId(), null, "Asha Pillai",
				"EMP-77 · Teacher · Branch Campus");
		assertThat(service.search("asha", null)).containsExactly(expected);
		assertThat(service.search("emp-77", null)).containsExactly(expected);
	}

	@Test
	void findsClassesThenSectionsHoweverTheyAreTyped() {
		Long classId = mainFiveA.getSchoolClass().getId();
		SearchResultResponse fiveA = new SearchResultResponse(SearchResultType.SECTION, mainFiveA.getId(), classId, "Grade 5 A",
				"Main Campus");
		assertThat(service.search("5A", null)).containsExactly(fiveA);
		assertThat(service.search("5 a", null)).containsExactly(fiveA);
		assertThat(service.search("5-A", null)).containsExactly(fiveA);
		assertThat(service.search("grade 5", null)).extracting(SearchResultResponse::type).containsExactly(
				SearchResultType.CLASS, SearchResultType.CLASS, SearchResultType.SECTION, SearchResultType.SECTION);
	}

	@Test
	void classesComeFromTheRequestedYearOnly() {
		AcademicYear next = academicYearRepository
				.save(new AcademicYear("2027-2028", LocalDate.of(2027, 6, 1), LocalDate.of(2028, 4, 30)));
		Section nursery = section(next, main, gradeLevelRepository.save(new GradeLevel("Nursery", 1, null)), "A");
		assertThat(service.search("nursery", null)).isEmpty();
		assertThat(service.search("nursery", next.getId())).extracting(SearchResultResponse::id)
				.containsExactly(nursery.getSchoolClass().getId(), nursery.getId());
	}

	@Test
	void campusLimitedCallerSeesOnlyTheirCampus() {
		guardian("Meera", "Iyer", "9876543210", vikram);
		staff("Asha", "Pillai", "EMP-1", branch);
		StaffProfile everywhere = staff("Asha", "Menon", "EMP-2", null);
		when(campusScope.isUnrestricted()).thenReturn(false);
		when(campusScope.campusIdsForQuery()).thenReturn(Set.of(main.getId()));

		assertThat(labels("rao")).containsExactly("Anaya Rao");
		assertThat(service.search("meera", null)).isEmpty();
		assertThat(service.search("9876543210", null)).isEmpty();
		assertThat(service.search("asha", null)).extracting(SearchResultResponse::id).containsExactly(everywhere.getId());
		assertThat(labels("grade 5")).containsExactly("Grade 5", "Grade 5 A");
	}

	@Test
	void eachKindNeedsItsOwnPermission() {
		guardian("Raoji", null, "9876543210", anaya);
		staff("Raoul", null, "EMP-1", main);
		permissions.clear();
		assertThat(service.search("rao", null)).isEmpty();
		assertThat(service.search("grade 5", null)).isEmpty();

		permissions.add("GUARDIAN_VIEW"); // not enough alone: the row names the child
		assertThat(service.search("rao", null)).isEmpty();
		permissions.add("STUDENT_VIEW");
		assertThat(types("rao")).containsExactlyInAnyOrder(SearchResultType.STUDENT, SearchResultType.GUARDIAN);
		permissions.remove("GUARDIAN_VIEW");
		assertThat(types("rao")).containsExactly(SearchResultType.STUDENT);
		permissions.add("HR_VIEW");
		assertThat(types("rao")).containsExactlyInAnyOrder(SearchResultType.STUDENT, SearchResultType.STAFF);
	}

	@Test
	void switchedOffModulesAreLeftOut() {
		guardian("Raoji", null, "9876543210", anaya);
		staff("Raoul", null, "EMP-1", main);
		disabledModules.addAll(Set.of(AppModule.STUDENTS, AppModule.ACADEMICS));
		assertThat(types("rao")).containsExactly(SearchResultType.STAFF);
		assertThat(service.search("grade 5", null)).isEmpty();
		disabledModules.add(AppModule.HR);
		assertThat(service.search("rao", null)).isEmpty();
	}

	@Test
	void anotherOrganisationFindsNothing() {
		guardian("Meera", "Iyer", "9876543210", anaya);
		staff("Asha", "Pillai", "EMP-1", main);
		Long otherOrganisationsYear = year.getId();
		TenantContext.clear();
		enterNewOrganisation();
		for (String query : List.of("rao", "meera", "9876543210", "asha", "grade 5")) {
			assertThat(service.search(query, otherOrganisationsYear)).as(query).isEmpty();
		}
	}

	@Test
	void returnsAtMostFiveOfAKind() {
		for (int i = 10; i < 18; i++) {
			student("Kiran", "K" + i, "ADM-" + i, mainFiveA);
		}
		assertThat(find("kiran", SearchResultType.STUDENT)).hasSize(5);
	}

	@Test
	void tooShortIsEmptyAndTooLongIsRefused() {
		assertThat(service.search(" a ", null)).isEmpty();
		assertThatThrownBy(() -> service.search("a".repeat(101), null)).isInstanceOf(InvalidRequestException.class);
	}

	private List<SearchResultResponse> find(String query, SearchResultType type) {
		return service.search(query, null).stream().filter(row -> row.type() == type).toList();
	}

	private List<String> labels(String query) {
		return service.search(query, null).stream().map(SearchResultResponse::label).distinct().toList();
	}

	private Set<SearchResultType> types(String query) {
		Set<SearchResultType> types = EnumSet.noneOf(SearchResultType.class);
		service.search(query, null).forEach(row -> types.add(row.type()));
		return types;
	}

	private void enterNewOrganisation() {
		Organisation organisation = organisationRepository
				.save(new Organisation("Test School", "Test School Trust", "global-search-school-" + ++orgSequence));
		TenantContext.set(organisation.getId(), null);
	}

	private Section section(AcademicYear academicYear, Campus campus, GradeLevel grade, String name) {
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(academicYear, campus, grade, null));
		return sectionRepository.save(new Section(schoolClass, name, null, null));
	}

	private Student student(String firstName, String lastName, String admissionNumber, Section section) {
		Person person = personRepository.save(new Person(firstName, lastName));
		Student student = studentRepository.save(new Student(person, "SID-" + admissionNumber, admissionNumber,
				LocalDate.of(2026, 6, 1), null, null, null, null, null, null, null, null, null, null, null, null));
		enrollmentRepository.save(new StudentEnrollment(student, section.getSchoolClass().getAcademicYear(), section, null,
				LocalDate.of(2026, 6, 1)));
		return student;
	}

	private StudentGuardian guardian(String firstName, String lastName, String phone, Student child) {
		Person person = new Person(firstName, lastName);
		person.setPhone(phone);
		Guardian guardian = guardianRepository.save(new Guardian(personRepository.save(person), null));
		return studentGuardianRepository.save(
				new StudentGuardian(child, guardian, GuardianRelationshipType.MOTHER, true, false, true, true, 1));
	}

	private StaffProfile staff(String firstName, String lastName, String employeeCode, Campus campus) {
		Designation designation = designationRepository.save(new Designation("Teacher"));
		return staffProfileRepository.save(new StaffProfile(personRepository.save(new Person(firstName, lastName)), campus,
				employeeCode, designation, null, LocalDate.of(2026, 6, 1), EmploymentType.values()[0]));
	}
}
