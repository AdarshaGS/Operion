package com.operion.academic;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;

import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.common.InvalidRequestException;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Proves the insert-only teacher-reassignment logic in AcademicService.assignTeacher:
 * the previous ACTIVE row for a (section, subject, type) slot is ended, never mutated
 * in place, per ai-context/erp-system-plan.md §2.1.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, AcademicService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class TeacherAssignmentReassignmentTest {

	@Autowired
	private AcademicService academicService;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private CampusRepository campusRepository;

	@Autowired
	private AcademicYearRepository academicYearRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private GradeLevelRepository gradeLevelRepository;

	@Autowired
	private SchoolClassRepository schoolClassRepository;

	@Autowired
	private SectionRepository sectionRepository;

	@Autowired
	private TeacherAssignmentRepository teacherAssignmentRepository;

	@Autowired
	private SubjectRepository subjectRepository;

	@Autowired
	private DesignationRepository designationRepository;

	@Autowired
	private StaffProfileRepository staffProfileRepository;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Section section;
	private Subject maths;

	private Designation designation() {
		return designationRepository.findAll().stream().findFirst()
				.orElseGet(() -> designationRepository.save(new Designation("Teacher")));
	}

	private Person staff(String first, String last) {
		Person person = personRepository.save(new Person(first, last));
		staffProfileRepository.save(new StaffProfile(person, null, "EMP-" + person.getId(), designation(), null,
				LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
		return person;
	}

	private void setUpSection() {
		Organisation organisation = organisationRepository.save(
				new Organisation("Test School", "Test School Trust", "test-school-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		AcademicYear academicYear = academicYearRepository.save(
				new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel gradeLevel = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(academicYear, campus, gradeLevel, null));
		section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		maths = subjectRepository.save(new Subject("Maths", "MATH"));
	}

	@Test
	void reassigningASubjectTeacherEndsThePreviousRowAndStartsANewOne() {
		setUpSection();
		Person firstTeacher = staff("Asha", "Rao");
		Person secondTeacher = staff("Bala", "Iyer");

		TeacherAssignment first = academicService.assignTeacher(
				section, maths, firstTeacher, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 6, 1));
		TeacherAssignment second = academicService.assignTeacher(
				section, maths, secondTeacher, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 12, 1));

		TeacherAssignment reloadedFirst = teacherAssignmentRepository.findById(first.getId()).orElseThrow();
		assertThat(reloadedFirst.getStatus()).isEqualTo(TeacherAssignmentStatus.ENDED);
		assertThat(reloadedFirst.getEndDate()).isEqualTo(LocalDate.of(2025, 12, 1));
		assertThat(reloadedFirst.getTeacherPerson().getId()).isEqualTo(firstTeacher.getId());
		assertThat(second.getStatus()).isEqualTo(TeacherAssignmentStatus.ACTIVE);
	}

	@Test
	void secondHomeroomAssignmentIsRejectedUntilTheFirstIsEnded() {
		setUpSection();
		Person firstTeacher = staff("Asha", "Rao");
		Person secondTeacher = staff("Bala", "Iyer");
		TeacherAssignment first = academicService.assignTeacher(
				section, null, firstTeacher, TeacherAssignmentType.HOMEROOM, LocalDate.of(2025, 6, 1));

		assertThatThrownBy(() -> academicService.assignTeacher(
				section, null, secondTeacher, TeacherAssignmentType.HOMEROOM, LocalDate.of(2025, 12, 1)))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already has a class teacher (Asha Rao)");
		assertThatThrownBy(() -> academicService.assignTeacher(
				section, null, firstTeacher, TeacherAssignmentType.HOMEROOM, LocalDate.of(2025, 12, 1)))
				.isInstanceOf(IllegalStateException.class);

		academicService.endTeacherAssignment(first, LocalDate.of(2025, 12, 1));
		TeacherAssignment second = academicService.assignTeacher(
				section, null, secondTeacher, TeacherAssignmentType.HOMEROOM, LocalDate.of(2025, 12, 1));
		assertThat(second.getStatus()).isEqualTo(TeacherAssignmentStatus.ACTIVE);
	}

	@Test
	void exactDuplicateSubjectAssignmentIsRejected() {
		setUpSection();
		Person teacher = staff("Asha", "Rao");
		academicService.assignTeacher(section, maths, teacher, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 6, 1));

		assertThatThrownBy(() -> academicService.assignTeacher(
				section, maths, teacher, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 7, 1)))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already assigned");
		assertThat(teacherAssignmentRepository.findBySectionId(section.getId())).hasSize(1);
	}

	@Test
	void nonStaffPersonCannotBeAssigned() {
		setUpSection();
		Person student = personRepository.save(new Person("Stu", "Dent"));

		assertThatThrownBy(() -> academicService.assignTeacher(
				section, maths, student, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 6, 1)))
				.isInstanceOf(InvalidRequestException.class)
				.hasMessage("Only staff members can be assigned to teach");
	}

	@Test
	void resignedStaffCannotBeAssigned() {
		setUpSection();
		Person person = personRepository.save(new Person("Old", "Hand"));
		StaffProfile profile = staffProfileRepository.save(new StaffProfile(person, null, "EMP-OLD", designation(), null,
				LocalDate.of(2020, 6, 1), EmploymentType.PERMANENT));
		profile.changeStatus(StaffProfileStatus.RESIGNED);
		staffProfileRepository.save(profile);

		assertThatThrownBy(() -> academicService.assignTeacher(
				section, null, person, TeacherAssignmentType.HOMEROOM, LocalDate.of(2025, 6, 1)))
				.isInstanceOf(InvalidRequestException.class);
	}
}
