package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import com.operion.academic.ClassSubject;
import com.operion.academic.SchoolClass;
import com.operion.academic.Section;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.Campus;
import com.operion.student.AdmissionFeeGate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Campus limits (LearningActor.allowedSectionIds): a manager, viewer or reviewer restricted to the main campus
 * cannot list, read, write or approve anything on the other campus; an unrestricted one can; a teacher keeps their
 * own section whatever the limit says.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, HomeworkService.class, LessonPlanService.class, LearningMaterialService.class,
		LearningScopeService.class, AdmissionFeeGate.class, ModuleAccessService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LearningCampusLimitTest extends LearningTestBase {

	private static final LocalDate DAY = LocalDate.of(2026, 3, 10);

	@Autowired private HomeworkService homeworkService;
	@Autowired private LessonPlanService planService;
	@Autowired private LearningMaterialService materialService;
	@Autowired private LearningScopeService scopeService;

	private Section sectionC;
	private SchoolClass classC;
	private Homework homeworkInC;
	private LessonPlan planInC;
	private LearningActor mainManager;
	private LearningActor mainViewer;
	private LearningActor mainReviewer;
	private LearningActor teacherInCLimitedElsewhere;

	@BeforeEach
	void setUpOtherCampus() {
		Campus other = campusRepository.save(new Campus("North Campus", "NORTH"));
		classC = schoolClassRepository.save(new SchoolClass(year, other, schoolClass.getGradeLevel(), null));
		sectionC = sectionRepository.save(new Section(classC, "C", 40, null));
		classSubjectRepository.save(new ClassSubject(classC, maths));

		homeworkInC = homeworkService.assign(admin, sectionC.getId(), maths.getId(), "North homework", null, LocalDate.now().plusDays(3), null);
		planInC = planService.create(admin, sectionC.getId(), maths.getId(), DAY, "North plan", "obj", "act", null);
		planService.submit(admin, planInC.getId());
		materialService.add(admin, classC.getId(), null, "North notes", null, MaterialKind.LINK, null, "https://example.com/n");
		materialService.add(admin, schoolClass.getId(), null, "Main notes", null, MaterialKind.LINK, null, "https://example.com/m");

		Set<Long> main = Set.of(sectionA.getId(), sectionB.getId());
		mainManager = new LearningActor(10L, admin.personId(), true, true, true, List.of(), main);
		mainViewer = new LearningActor(11L, admin.personId(), false, true, false, List.of(), main);
		mainReviewer = new LearningActor(12L, admin.personId(), false, false, true, List.of(), main);
		// Teaches section C but the limit only names the main campus: the assignment still counts.
		teacherInCLimitedElsewhere = new LearningActor(13L, asha.getId(), false, false, false,
				List.of(new LearningActor.Teaching(sectionC.getId(), maths.getId())), main);
	}

	@Test
	void restrictedManagerAndViewerCannotReadOrListTheOtherCampus() {
		for (LearningActor actor : List.of(mainManager, mainViewer)) {
			assertThat(actor.canReadSection(sectionA.getId())).isTrue();
			assertThat(actor.canReadSection(sectionC.getId())).isFalse();
			assertThatThrownBy(() -> homeworkService.list(actor, sectionC.getId())).isInstanceOf(AuthorizationDeniedException.class);
			assertThat(homeworkService.list(actor, null)).extracting(v -> v.homework().getId()).doesNotContain(homeworkInC.getId());
			assertThat(materialService.list(actor, null)).extracting(LearningMaterial::getTitle).containsExactly("Main notes");
			assertThat(planService.list(actor, null, null)).extracting(LessonPlan::getId).doesNotContain(planInC.getId());
			assertThat(planService.calendar(actor, DAY, DAY)).isEmpty();
			assertThat(scopeService.scopeFor(actor).sections()).extracting(s -> s.section().getId())
					.containsExactlyInAnyOrder(sectionA.getId(), sectionB.getId());
		}
	}

	@Test
	void restrictedManagerCannotWriteToTheOtherCampus() {
		assertThat(mainManager.canWrite(sectionA.getId(), maths.getId())).isTrue();
		assertThat(mainManager.canWrite(sectionC.getId(), maths.getId())).isFalse();
		assertThatThrownBy(() -> homeworkService.assign(mainManager, sectionC.getId(), maths.getId(), "X", null, LocalDate.now(), null))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> materialService.add(mainManager, classC.getId(), null, "X", null, MaterialKind.LINK, null, "https://example.com/x"))
				.isInstanceOf(AuthorizationDeniedException.class);
		materialService.add(mainManager, schoolClass.getId(), null, "Fine", null, MaterialKind.LINK, null, "https://example.com/f");
	}

	@Test
	void restrictedManagerWhoTeachesOnTheOtherCampusGetsOnlyTeacherRightsThere() {
		LearningActor managerTeachingInC = new LearningActor(14L, admin.personId(), true, true, true,
				List.of(new LearningActor.Teaching(sectionC.getId(), maths.getId())), Set.of(sectionA.getId(), sectionB.getId()));
		assertThat(managerTeachingInC.canWrite(sectionC.getId(), maths.getId())).isTrue();
		assertThat(managerTeachingInC.canWrite(sectionC.getId(), maths.getId() + 1000)).isFalse();
		assertThat(managerTeachingInC.managesSection(sectionC.getId())).isFalse();
		assertThat(managerTeachingInC.managesSection(sectionA.getId())).isTrue();
	}

	@Test
	void restrictedReviewerCannotReviewOrSeeThePlansOfTheOtherCampus() {
		assertThatThrownBy(() -> planService.approve(mainReviewer, planInC.getId(), "ok")).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> planService.reject(mainReviewer, planInC.getId(), "no")).isInstanceOf(IllegalArgumentException.class);
		assertThat(planService.list(mainReviewer, null, null)).extracting(LessonPlan::getId).doesNotContain(planInC.getId());
	}

	@Test
	void unrestrictedActorsStillSeeAndReviewEverything() {
		assertThat(homeworkService.list(admin, null)).extracting(v -> v.homework().getId()).contains(homeworkInC.getId());
		assertThat(materialService.list(admin, null)).hasSize(2);
		assertThat(scopeService.scopeFor(admin).sections()).extracting(s -> s.section().getId()).contains(sectionC.getId());
		assertThat(planService.list(reviewer, null, null)).extracting(LessonPlan::getId).contains(planInC.getId());
		planService.approve(reviewer, planInC.getId(), "ok");
		assertThat(planService.calendar(admin, DAY, DAY)).hasSize(1);
	}

	@Test
	void aTeacherKeepsTheirOwnSectionWhateverTheLimitSays() {
		assertThat(teacherInCLimitedElsewhere.canReadSection(sectionC.getId())).isTrue();
		assertThat(teacherInCLimitedElsewhere.canWrite(sectionC.getId(), maths.getId())).isTrue();
		assertThat(homeworkService.list(teacherInCLimitedElsewhere, null)).extracting(v -> v.homework().getId()).containsExactly(homeworkInC.getId());
		assertThat(scopeService.scopeFor(teacherInCLimitedElsewhere).sections()).extracting(s -> s.section().getId()).containsExactly(sectionC.getId());
	}

	@Test
	void sectionRepositoryResolvesTheSectionsOfAnAllowedCampus() {
		assertThat(sectionRepository.findIdsByCampusIds(Set.of(classC.getCampus().getId()))).containsExactly(sectionC.getId());
	}
}
