package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Lesson plan lifecycle, review permission, draft privacy and calendar feed (#229). */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, LessonPlanService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LessonPlanServiceTest extends LearningTestBase {

	private static final LocalDate DAY = LocalDate.of(2026, 3, 10);

	@Autowired private LessonPlanService planService;
	@Autowired private LessonPlanRepository planRepository;
	@Autowired private SyllabusTopicRepository topicRepository;

	private LessonPlan draft() {
		return planService.create(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), DAY, "Fractions", "obj", "act", null);
	}

	@Test
	void approvedPlanIsLockedAndAppearsOnTheCalendarForTeacherAndGuardian() {
		LessonPlan plan = draft();
		planService.submit(ashaTeachesMathsInA, plan.getId());
		assertThat(planService.calendar(admin, DAY, DAY)).isEmpty();

		planService.approve(reviewer, plan.getId(), "Good");

		assertThat(planService.calendar(ashaTeachesMathsInA, DAY, DAY)).hasSize(1);
		assertThat(planService.calendarForChild(raviEnrollment, DAY, DAY)).hasSize(1);
		assertThat(planService.calendar(balaTeachesScienceInB, DAY, DAY)).isEmpty();
		assertThatThrownBy(() -> planService.edit(ashaTeachesMathsInA, plan.getId(), DAY, "New", null, null, null))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void onlyReviewersReviewAndRejectionNeedsANoteThenResubmits() {
		LessonPlan plan = draft();
		planService.submit(ashaTeachesMathsInA, plan.getId());

		assertThatThrownBy(() -> planService.approve(ashaTeachesMathsInA, plan.getId(), null))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> planService.reject(reviewer, plan.getId(), " ")).isInstanceOf(InvalidRequestException.class);

		planService.reject(reviewer, plan.getId(), "Add objectives");
		assertThat(planRepository.findById(plan.getId()).orElseThrow().getStatus()).isEqualTo(LessonPlanStatus.REJECTED);
		planService.edit(ashaTeachesMathsInA, plan.getId(), DAY, "Fractions v2", "objectives", "act", null);
		planService.submit(ashaTeachesMathsInA, plan.getId());
		LessonPlan reloaded = planRepository.findById(plan.getId()).orElseThrow();
		assertThat(reloaded.getStatus()).isEqualTo(LessonPlanStatus.SUBMITTED);
		assertThat(reloaded.getReviewNote()).isNull();
	}

	@Test
	void draftsArePrivateToTheirAuthorAndOthersCannotChangeThem() {
		LessonPlan plan = draft();

		assertThat(planService.list(ashaTeachesMathsInA, null, null)).hasSize(1);
		assertThat(planService.list(reviewer, null, null)).isEmpty();
		assertThat(planService.list(admin, null, null)).extracting(LessonPlan::getId).doesNotContain(plan.getId());
		assertThatThrownBy(() -> planService.submit(balaTeachesScienceInB, plan.getId()))
				.isInstanceOf(AuthorizationDeniedException.class);

		planService.submit(ashaTeachesMathsInA, plan.getId());
		assertThat(planService.list(reviewer, null, LessonPlanStatus.SUBMITTED)).hasSize(1);
	}

	@Test
	void teacherCannotPlanForASectionTheyDoNotTeach() {
		assertThatThrownBy(() -> planService.create(ashaTeachesMathsInA, sectionB.getId(), maths.getId(), DAY, "X", null, null, null))
				.isInstanceOf(AuthorizationDeniedException.class);
	}

	private SyllabusTopic topic(com.operion.academic.SchoolClass forClass, com.operion.academic.Subject subject, String title) {
		return topicRepository.save(new SyllabusTopic(forClass, subject, "Ch", title, 1, null));
	}

	@Test
	void planLinksOnlyToAnActiveTopicOfItsClassAndSubject() {
		SyllabusTopic mathsTopic = topic(schoolClass, maths, "Adding");
		SyllabusTopic scienceTopic = topic(schoolClass, science, "Plants");
		SyllabusTopic archived = topic(schoolClass, maths, "Old");
		archived.archive();
		topicRepository.save(archived);

		LessonPlan plan = planService.create(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), DAY, "Fractions", null, null, null,
				mathsTopic.getId());
		assertThat(plan.getSyllabusTopic().getId()).isEqualTo(mathsTopic.getId());
		assertThatThrownBy(() -> planService.create(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), DAY, "X", null, null, null,
				scienceTopic.getId())).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> planService.create(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), DAY, "X", null, null, null,
				archived.getId())).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> planService.create(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), DAY, "X", null, null, null, 99999L))
				.isInstanceOf(InvalidRequestException.class);

		// The topic is archived later: the unchanged link stays savable, a switch to it does not, and clearing works.
		mathsTopic.archive();
		topicRepository.save(mathsTopic);
		planService.edit(ashaTeachesMathsInA, plan.getId(), DAY, "Fractions v2", null, null, null, mathsTopic.getId());
		assertThat(planRepository.findById(plan.getId()).orElseThrow().getSyllabusTopic().getId()).isEqualTo(mathsTopic.getId());
		planService.edit(ashaTeachesMathsInA, plan.getId(), DAY, "Fractions v3", null, null, null);
		assertThat(planRepository.findById(plan.getId()).orElseThrow().getSyllabusTopic().getId()).isEqualTo(mathsTopic.getId());
		planService.edit(ashaTeachesMathsInA, plan.getId(), DAY, "Fractions v4", null, null, null, null);
		assertThat(planRepository.findById(plan.getId()).orElseThrow().getSyllabusTopic()).isNull();
	}

	@Test
	void copyMakesADraftForTheCallerAndKeepsTheTopicOnlyWithinTheClass() {
		SyllabusTopic mathsTopic = topic(schoolClass, maths, "Adding");
		LessonPlan source = planService.create(admin, sectionA.getId(), maths.getId(), DAY, "Fractions", "obj", "act", "res", mathsTopic.getId());
		planService.submit(admin, source.getId());
		planService.approve(reviewer, source.getId(), "ok");
		LearningActor mathsInBoth = new LearningActor(7L, asha.getId(), false, false, false, java.util.List.of(
				new LearningActor.Teaching(sectionA.getId(), maths.getId()), new LearningActor.Teaching(sectionB.getId(), maths.getId())));

		LessonPlan sameClass = planService.copy(mathsInBoth, source.getId(), sectionB.getId(), DAY.plusDays(7));
		assertThat(sameClass.getId()).isNotEqualTo(source.getId());
		assertThat(sameClass.getStatus()).isEqualTo(LessonPlanStatus.DRAFT);
		assertThat(sameClass.getAuthor().getId()).isEqualTo(asha.getId());
		assertThat(sameClass.getSection().getId()).isEqualTo(sectionB.getId());
		assertThat(sameClass.getPlanDate()).isEqualTo(DAY.plusDays(7));
		assertThat(sameClass.getTitle()).isEqualTo("Fractions");
		assertThat(sameClass.getResources()).isEqualTo("res");
		assertThat(sameClass.getSyllabusTopic().getId()).isEqualTo(mathsTopic.getId());

		com.operion.academic.SchoolClass other = schoolClassRepository.save(new com.operion.academic.SchoolClass(year,
				schoolClass.getCampus(), gradeLevelRepository.save(new com.operion.academic.GradeLevel("Grade 6", 6, null)), null));
		com.operion.academic.Section otherSection = sectionRepository.save(new com.operion.academic.Section(other, "A", 40, null));
		LessonPlan otherClass = planService.copy(admin, source.getId(), otherSection.getId(), DAY);
		assertThat(otherClass.getSyllabusTopic()).isNull();
		assertThat(otherClass.getSubject().getId()).isEqualTo(maths.getId());
		assertThat(otherClass.getStatus()).isEqualTo(LessonPlanStatus.DRAFT);
	}

	@Test
	void copyNeedsAVisibleSourceAndAWritableTarget() {
		LessonPlan draftOfAsha = draft();
		// Another teacher cannot see Asha's draft, and Asha cannot write section B.
		assertThatThrownBy(() -> planService.copy(balaTeachesScienceInB, draftOfAsha.getId(), sectionB.getId(), DAY))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> planService.copy(ashaTeachesMathsInA, draftOfAsha.getId(), sectionB.getId(), DAY))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThat(planService.copy(ashaTeachesMathsInA, draftOfAsha.getId(), sectionA.getId(), DAY.plusDays(1)).getStatus())
				.isEqualTo(LessonPlanStatus.DRAFT);
		assertThatThrownBy(() -> planService.copy(ashaTeachesMathsInA, draftOfAsha.getId(), sectionA.getId(), null))
				.isInstanceOf(InvalidRequestException.class);
	}
}
