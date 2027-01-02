package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;

import com.operion.academic.GradeLevel;
import com.operion.academic.SchoolClass;
import com.operion.academic.Section;
import com.operion.academic.SectionStatus;
import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentType;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.identity.Person;
import com.operion.learning.LearningOverviewService.Overview;
import com.operion.learning.LearningOverviewService.TeacherWithoutHomework;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.Campus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** The principal's overview: access, campus limits and each of its figures. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, LearningOverviewService.class, SyllabusService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LearningOverviewServiceTest extends LearningTestBase {

	private static final LocalDate TODAY = LocalDate.now();

	@Autowired private LearningOverviewService service;
	@Autowired private TeacherAssignmentRepository assignmentRepository;
	@Autowired private HomeworkRepository homeworkRepository;
	@Autowired private LessonPlanRepository lessonPlanRepository;
	@Autowired private SyllabusTopicRepository topicRepository;
	@Autowired private JdbcTemplate jdbc;

	private Campus secondCampus;
	private Section campus2Section;

	@BeforeEach
	void setUpSecondCampus() {
		secondCampus = campusRepository.save(new Campus("Second Campus", "SEC"));
		SchoolClass other = schoolClassRepository.save(new SchoolClass(year, secondCampus,
				gradeLevelRepository.save(new GradeLevel("Grade 6", 6, null)), null));
		campus2Section = sectionRepository.save(new Section(other, "C", 30, null));
	}

	private void teach(Person teacher, Section section) {
		assignmentRepository.save(new TeacherAssignment(year, section, maths, teacher, TeacherAssignmentType.SUBJECT, LocalDate.of(2025, 6, 1)));
	}

	private Homework homework(Section section, Person by, int daysAgo) {
		Homework h = homeworkRepository.save(new Homework(section, maths, "HW", null, TODAY.plusDays(3), null, by));
		jdbc.update("update homework set created_at = ? where id = ?",
				java.sql.Timestamp.from(TODAY.minusDays(daysAgo).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant()), h.getId());
		return h;
	}

	private LessonPlan submittedPlan(Section section) {
		LessonPlan plan = new LessonPlan(section, maths, TODAY, "Plan", "o", "a", null, asha);
		plan.submit(java.time.Instant.now());
		return lessonPlanRepository.save(plan);
	}

	private SyllabusTopic behindTopic(SchoolClass c, String title, LocalDate planned) {
		return topicRepository.save(new SyllabusTopic(c, maths, "Ch", title, 1, planned));
	}

	@Test
	void onlyManagersAndViewersMaySeeIt() {
		assertThatThrownBy(() -> service.overview(ashaTeachesMathsInA, null, null)).isInstanceOf(AuthorizationDeniedException.class);
		LearningActor reviewerOnly = new LearningActor(9L, asha.getId(), false, false, true, List.of());
		assertThatThrownBy(() -> service.overview(reviewerOnly, null, null)).isInstanceOf(AuthorizationDeniedException.class);
		LearningActor viewer = new LearningActor(9L, asha.getId(), false, true, false, List.of());
		assertThat(service.overview(viewer, null, null).homeworkDays()).isEqualTo(14);
		assertThat(service.overview(admin, null, null).homeworkDays()).isEqualTo(14);
	}

	@Test
	void plansAwaitingReviewCountsOnlySubmittedPlansInScope() {
		submittedPlan(sectionA);
		submittedPlan(campus2Section);
		lessonPlanRepository.save(new LessonPlan(sectionA, maths, TODAY, "Draft", "o", "a", null, asha));
		assertThat(service.overview(admin, null, null).plansAwaitingReview()).isEqualTo(2);
		assertThat(service.overview(admin, secondCampus.getId(), null).plansAwaitingReview()).isEqualTo(1);
		assertThat(service.overview(admin, sectionA.getSchoolClass().getCampus().getId(), null).plansAwaitingReview()).isEqualTo(1);
	}

	@Test
	void plansOfAClosedYearAreNotAwaitingReview() {
		submittedPlan(sectionA);
		year.close();
		academicYearRepository.save(year);
		assertThat(service.overview(admin, null, null).plansAwaitingReview()).isZero();
	}

	@Test
	void campusLimitAndCampusFilterLimitEveryFigure() {
		submittedPlan(sectionA);
		submittedPlan(campus2Section);
		teach(asha, sectionA);
		teach(bala, campus2Section);
		behindTopic(sectionA.getSchoolClass(), "Late A", TODAY.minusDays(5));
		behindTopic(campus2Section.getSchoolClass(), "Late C", TODAY.minusDays(5));
		LearningActor onlyMain = new LearningActor(9L, admin.personId(), true, true, true, List.of(), Set.of(sectionA.getId(), sectionB.getId()));

		Overview limited = service.overview(onlyMain, null, null);
		assertThat(limited.plansAwaitingReview()).isEqualTo(1);
		assertThat(limited.syllabusBehind()).extracting(r -> r.section().getId()).containsExactlyInAnyOrder(sectionA.getId(), sectionB.getId());
		assertThat(limited.teachersWithoutHomework()).extracting(TeacherWithoutHomework::personId).containsExactly(asha.getId());

		Overview outside = service.overview(onlyMain, secondCampus.getId(), null);
		assertThat(outside.plansAwaitingReview()).isZero();
		assertThat(outside.syllabusBehind()).isEmpty();
		assertThat(outside.teachersWithoutHomework()).isEmpty();

		Overview filtered = service.overview(admin, secondCampus.getId(), null);
		assertThat(filtered.plansAwaitingReview()).isEqualTo(1);
		assertThat(filtered.syllabusBehind()).extracting(r -> r.section().getId()).containsExactly(campus2Section.getId());
		assertThat(filtered.teachersWithoutHomework()).extracting(TeacherWithoutHomework::personId).containsExactly(bala.getId());
		assertThat(service.overview(admin, null, null).teachersWithoutHomework()).hasSize(2);
	}

	@Test
	void academicYearFilterLimitsEveryFigure() {
		AcademicYear nextYear = academicYearRepository.save(new AcademicYear("2026-27", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 4, 30)));
		Section nextSection = sectionRepository.save(new Section(schoolClassRepository.save(new SchoolClass(nextYear, secondCampus,
				gradeLevelRepository.save(new GradeLevel("Grade 7", 7, null)), null)), "D", 30, null));
		submittedPlan(sectionA);
		submittedPlan(nextSection);
		teach(asha, sectionA);
		teach(bala, nextSection);
		behindTopic(sectionA.getSchoolClass(), "Late A", TODAY.minusDays(5));
		behindTopic(nextSection.getSchoolClass(), "Late D", TODAY.minusDays(5));

		Overview next = service.overview(admin, null, nextYear.getId());
		assertThat(next.plansAwaitingReview()).isEqualTo(1);
		assertThat(next.syllabusBehind()).extracting(r -> r.section().getId()).containsExactly(nextSection.getId());
		assertThat(next.teachersWithoutHomework()).extracting(TeacherWithoutHomework::personId).containsExactly(bala.getId());

		assertThat(service.overview(admin, null, year.getId()).teachersWithoutHomework())
				.extracting(TeacherWithoutHomework::personId).containsExactly(asha.getId());
		assertThat(service.overview(admin, null, null).plansAwaitingReview()).isEqualTo(2);
	}

	@Test
	void teachersWithoutRecentHomeworkAreListedNeverAssignedFirstThenOldest() {
		Person chitra = personRepository.save(new Person("Chitra", "Nair"));
		Person dev = personRepository.save(new Person("Dev", "Shah"));
		teach(asha, sectionA);   // recent homework - not listed
		teach(bala, sectionA);   // homework 30 days ago
		teach(bala, sectionB);
		teach(chitra, sectionB); // never
		teach(dev, sectionB);    // homework 20 days ago
		homework(sectionA, asha, 3);
		homework(sectionA, bala, 40);
		homework(sectionA, bala, 30);
		homework(sectionB, dev, 20);
		Homework cancelledRecent = homework(sectionB, chitra, 1);
		cancelledRecent.cancel();
		homeworkRepository.save(cancelledRecent);

		List<TeacherWithoutHomework> rows = service.overview(admin, null, null).teachersWithoutHomework();
		assertThat(rows).extracting(TeacherWithoutHomework::personId).containsExactly(chitra.getId(), bala.getId(), dev.getId());
		assertThat(rows.get(0).lastAssignedOn()).isNull();
		assertThat(rows.get(1).lastAssignedOn()).isEqualTo(TODAY.minusDays(30));
		assertThat(rows.get(1).sections()).containsExactly("Grade 5 \u2013 A", "Grade 5 \u2013 B");
		assertThat(rows.get(1).name()).isEqualTo("Bala Iyer");
		assertThat(rows.get(2).lastAssignedOn()).isEqualTo(TODAY.minusDays(20));
	}

	@Test
	void homeworkInAnySectionOfScopeCountsAndInactiveSectionsAndEndedAssignmentsDoNot() {
		teach(asha, sectionA);
		homework(sectionB, asha, 2);
		assertThat(service.overview(admin, null, null).teachersWithoutHomework()).isEmpty();

		teach(bala, sectionB);
		sectionB.changeStatus(SectionStatus.INACTIVE);
		sectionRepository.save(sectionB);
		assertThat(service.overview(admin, null, null).teachersWithoutHomework()).isEmpty();

		sectionB.changeStatus(SectionStatus.ACTIVE);
		sectionRepository.save(sectionB);
		assertThat(service.overview(admin, null, null).teachersWithoutHomework()).extracting(TeacherWithoutHomework::personId)
				.containsExactly(bala.getId());
		List<TeacherAssignment> balas = assignmentRepository.findByTeacherPersonId(bala.getId());
		balas.forEach(a -> a.end(TODAY));
		assignmentRepository.saveAll(balas);
		assertThat(service.overview(admin, null, null).teachersWithoutHomework()).isEmpty();
	}

	@Test
	void teachersInAClosedYearAreNotListed() {
		teach(asha, sectionA);
		year.close();
		academicYearRepository.save(year);
		assertThat(service.overview(admin, null, null).teachersWithoutHomework()).isEmpty();
	}

	@Test
	void syllabusBehindListsOnlySectionsBehindMostBehindFirst() {
		behindTopic(schoolClass, "Late 1", TODAY.minusDays(9));
		topicRepository.save(new SyllabusTopic(schoolClass, maths, "Ch", "Late 2", 2, TODAY.minusDays(8)));
		topicRepository.save(new SyllabusTopic(schoolClass, science, "Ch", "Sci late", 1, TODAY.minusDays(8)));
		topicRepository.save(new SyllabusTopic(schoolClass, science, "Ch", "Sci future", 2, TODAY.plusDays(8)));
		behindTopic(campus2Section.getSchoolClass(), "Other class on time", TODAY.plusDays(1));

		List<SyllabusService.SummaryRow> rows = service.overview(admin, null, null).syllabusBehind();
		// 2 sections x (maths 2 behind, science 1 behind); nothing for the class that is on time
		assertThat(rows).hasSize(4);
		assertThat(rows).extracting(SyllabusService.SummaryRow::behind).containsExactly(2, 2, 1, 1);
		assertThat(rows).extracting(r -> r.subject().getName()).containsExactly("Maths", "Maths", "Science", "Science");
	}

	@Test
	void syllabusSummaryLeavesOutArchivedSectionsInactiveClassesAndClosedYears() {
		behindTopic(schoolClass, "Late", TODAY.minusDays(5));
		assertThat(summaryFor(admin)).containsExactlyInAnyOrder(sectionA.getId(), sectionB.getId());

		sectionB.changeStatus(SectionStatus.INACTIVE);
		sectionRepository.save(sectionB);
		assertThat(summaryFor(admin)).containsExactly(sectionA.getId());
		assertThat(summaryFor(ashaTeachesMathsInA)).containsExactly(sectionA.getId());

		schoolClass.changeStatus(com.operion.academic.SchoolClassStatus.INACTIVE);
		schoolClassRepository.save(schoolClass);
		assertThat(summaryFor(admin)).isEmpty();
		schoolClass.changeStatus(com.operion.academic.SchoolClassStatus.ACTIVE);
		schoolClassRepository.save(schoolClass);
		assertThat(summaryFor(admin)).containsExactly(sectionA.getId());

		year.close();
		academicYearRepository.save(year);
		assertThat(summaryFor(admin)).isEmpty();
		assertThat(summaryFor(ashaTeachesMathsInA)).isEmpty();
	}

	@Autowired private SyllabusService syllabusService;

	private List<Long> summaryFor(LearningActor actor) {
		return syllabusService.summary(actor).stream().map(r -> r.section().getId()).distinct().toList();
	}
}
