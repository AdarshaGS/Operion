package com.operion.timetable;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;

import com.operion.academic.AcademicService;
import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.academic.TeacherAssignmentType;
import com.operion.academic.WorkingCalendarEntry;
import com.operion.academic.WorkingCalendarEntryRepository;
import com.operion.academic.WorkingCalendarEntryType;
import com.operion.calendar.NonWorkingDay;
import com.operion.calendar.WorkingDayService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationConfiguration;
import com.operion.organisation.OrganisationConfigurationRepository;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** The portal week shows holidays and weekly offs (per campus) and carries nothing scheduled on them. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, TimetableService.class, TimetablePortalService.class, WorkingDayService.class,
		AcademicService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class TimetablePortalServiceTest {

	// 2025-06-02 is a Monday, inside the 2025-2026 academic year.
	private static final LocalDate MONDAY = LocalDate.of(2025, 6, 2);

	@Autowired private TimetablePortalService portalService;
	@Autowired private TimetableService timetableService;
	@Autowired private AcademicService academicService;
	@Autowired private TimetableSubstitutionRepository substitutionRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private OrganisationConfigurationRepository configurationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private SubjectRepository subjectRepository;
	@Autowired private WorkingCalendarEntryRepository calendarEntryRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;

	private AcademicYear year;
	private Campus campus;
	private Section section;
	private Person asha;
	private Person bala;
	private Period period1;
	private TimetableEntry monday;
	private TimetableEntry tuesday;

	@BeforeEach
	void setUp() {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", "portal-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		year = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(year, campus, grade, null));
		section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		Subject maths = subjectRepository.save(new Subject("Maths", "MATH"));
		asha = teacher("Asha", "Rao");
		bala = teacher("Bala", "Iyer");
		academicService.assignTeacher(section, maths, asha, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 6, 1));
		period1 = timetableService.createPeriod(1, "Period 1", LocalTime.of(9, 0), LocalTime.of(9, 45), false);
		monday = timetableService.setEntry(section, maths, asha, DayOfWeek.MONDAY, period1);
		tuesday = timetableService.setEntry(section, maths, asha, DayOfWeek.TUESDAY, period1);
		timetableService.publish(section);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Person teacher(String first, String last) {
		Person person = personRepository.save(new Person(first, last));
		Designation designation = designationRepository.findAll().stream().findFirst().orElseGet(() -> designationRepository.save(new Designation("Teacher")));
		staffProfileRepository.save(new StaffProfile(person, null, "EMP-" + person.getId(), designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
		return person;
	}

	@Test
	void aHolidayInTheWeekIsListedAndItsSlotsAndCoversAreDropped() {
		substitutionRepository.save(new TimetableSubstitution(monday, MONDAY, asha, bala, "leave"));
		substitutionRepository.save(new TimetableSubstitution(tuesday, MONDAY.plusDays(1), asha, bala, "leave"));
		calendarEntryRepository.save(new WorkingCalendarEntry(year, campus, MONDAY, "Founders day", WorkingCalendarEntryType.HOLIDAY));

		TimetablePortalService.View view = portalService.forSection(section, MONDAY);

		assertThat(view.daysOff()).extracting(TimetablePortalService.DayOff::date, TimetablePortalService.DayOff::label,
				TimetablePortalService.DayOff::kind, TimetablePortalService.DayOff::campusId)
				.containsExactly(org.assertj.core.groups.Tuple.tuple(MONDAY, "Founders day", NonWorkingDay.Kind.HOLIDAY, campus.getId()),
						org.assertj.core.groups.Tuple.tuple(MONDAY.plusDays(6), "Weekly off", NonWorkingDay.Kind.WEEKLY_OFF, campus.getId()));
		assertThat(view.entries()).extracting(TimetableEntry::getId).containsExactly(tuesday.getId());
		assertThat(view.covers()).extracting(c -> c.substitution().getDate()).containsExactly(MONDAY.plusDays(1));
	}

	@Test
	void aWeeklyOffIsListed() {
		OrganisationConfiguration configuration = new OrganisationConfiguration(TenantContext.getOrganisationId(), "UTC");
		configuration.setWorkingDaysMask(0b0111101); // Tuesday is the weekly off
		configurationRepository.save(configuration);

		TimetablePortalService.View view = portalService.forSection(section, MONDAY);

		assertThat(view.daysOff()).filteredOn(d -> d.kind() == NonWorkingDay.Kind.WEEKLY_OFF).extracting(TimetablePortalService.DayOff::date)
				.contains(MONDAY.plusDays(1));
		assertThat(view.entries()).extracting(TimetableEntry::getId).containsExactly(monday.getId());
	}

	@Test
	void anotherCampusHolidayDoesNotAffectThisSection() {
		Campus north = campusRepository.save(new Campus("North Campus", "NORTH"));
		calendarEntryRepository.save(new WorkingCalendarEntry(year, north, MONDAY, "North only", WorkingCalendarEntryType.HOLIDAY));

		TimetablePortalService.View view = portalService.forSection(section, MONDAY);

		assertThat(view.daysOff()).extracting(TimetablePortalService.DayOff::label).doesNotContain("North only");
		assertThat(view.entries()).hasSize(2);
	}
}
