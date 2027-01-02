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
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.learning.SyllabusService.SummaryRow;
import com.operion.learning.SyllabusService.SyllabusView;
import com.operion.learning.SyllabusService.TopicInput;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Syllabus tracker: topic maintenance, per-section progress, authorisation, campus limits and the summary. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, SyllabusService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SyllabusServiceTest extends LearningTestBase {

	private static final LocalDate PAST = LocalDate.now().minusDays(10);

	@Autowired private SyllabusService service;
	@Autowired private SyllabusTopicRepository topicRepository;

	private Section otherClassSection;

	@BeforeEach
	void setUpOtherClass() {
		SchoolClass other = schoolClassRepository.save(new SchoolClass(year, schoolClass.getCampus(),
				gradeLevelRepository.save(new com.operion.academic.GradeLevel("Grade 6", 6, null)), null));
		otherClassSection = sectionRepository.save(new Section(other, "A", 40, null));
		classSubjectRepository.save(new ClassSubject(other, maths));
	}

	private SyllabusView addTwo() {
		return service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of(
				new TopicInput("Fractions", "Adding", PAST), new TopicInput("Fractions", "Subtracting", null)));
	}

	private List<Long> ids(SyllabusView view) {
		return view.topics().stream().map(t -> t.topic().getId()).toList();
	}

	@Test
	void topicsAreAppendedEditedReorderedAndArchived() {
		SyllabusView view = addTwo();
		assertThat(view.canEdit()).isTrue();
		assertThat(view.topics()).extracting(t -> t.topic().getTitle()).containsExactly("Adding", "Subtracting");
		assertThat(view.topics()).extracting(t -> t.topic().getOrdinal()).containsExactly(1, 2);

		view = service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of(new TopicInput(" Decimals ", " Place value ", null)));
		assertThat(view.topics().get(2).topic().getChapter()).isEqualTo("Decimals");
		assertThat(view.topics().get(2).topic().getOrdinal()).isEqualTo(3);

		List<Long> ids = ids(view);
		view = service.updateTopic(admin, ids.get(0), new TopicInput("Fractions 1", "Adding like fractions", null));
		assertThat(view.topics().get(0).topic().getTitle()).isEqualTo("Adding like fractions");
		assertThat(view.topics().get(0).topic().getPlannedDate()).isNull();

		view = service.reorder(admin, schoolClass.getId(), maths.getId(), List.of(ids.get(2), ids.get(0), ids.get(1)));
		assertThat(ids(view)).containsExactly(ids.get(2), ids.get(0), ids.get(1));

		view = service.archive(admin, ids.get(0));
		assertThat(ids(view)).containsExactly(ids.get(2), ids.get(1));
		assertThat(topicRepository.findById(ids.get(0)).orElseThrow().getStatus()).isEqualTo(SyllabusTopicStatus.ARCHIVED);
		assertThatThrownBy(() -> service.updateTopic(admin, ids.get(0), new TopicInput("a", "b", null)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void topicInputIsValidated() {
		assertThatThrownBy(() -> service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of()))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of(new TopicInput("c", " ", null))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of(new TopicInput("c", "x".repeat(251), null))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of(new TopicInput("c".repeat(201), "t", null))))
				.isInstanceOf(InvalidRequestException.class);
		List<TopicInput> many = java.util.Collections.nCopies(201, new TopicInput("c", "t", null));
		assertThatThrownBy(() -> service.addTopics(admin, schoolClass.getId(), maths.getId(), many)).isInstanceOf(InvalidRequestException.class);
		// A subject the class does not take.
		classSubjectRepository.findBySchoolClassIdAndSubjectId(schoolClass.getId(), science.getId()).ifPresent(cs -> {
			cs.changeStatus(com.operion.academic.ClassSubjectStatus.INACTIVE);
			classSubjectRepository.save(cs);
		});
		assertThatThrownBy(() -> service.addTopics(admin, schoolClass.getId(), science.getId(), List.of(new TopicInput("c", "t", null))))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void reorderMustListExactlyTheActiveTopicsOnce() {
		List<Long> ids = ids(addTwo());
		assertThatThrownBy(() -> service.reorder(admin, schoolClass.getId(), maths.getId(), List.of(ids.get(0))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.reorder(admin, schoolClass.getId(), maths.getId(), List.of(ids.get(0), ids.get(0))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.reorder(admin, schoolClass.getId(), maths.getId(), List.of(ids.get(0), ids.get(1), 99999L)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void progressIsSetOverwrittenAndCleared() {
		Long topicId = ids(addTwo()).get(0);
		LocalDate yesterday = LocalDate.now().minusDays(1);

		SyllabusView view = service.setProgress(ashaTeachesMathsInA, topicId, sectionA.getId(), yesterday);
		var progress = view.topics().get(0).progress();
		assertThat(progress).hasSize(1);
		assertThat(progress.get(0).getSection().getId()).isEqualTo(sectionA.getId());
		assertThat(progress.get(0).getCompletedOn()).isEqualTo(yesterday);
		assertThat(progress.get(0).getMarkedBy().getId()).isEqualTo(asha.getId());

		view = service.setProgress(ashaTeachesMathsInA, topicId, sectionA.getId(), LocalDate.now());
		assertThat(view.topics().get(0).progress()).extracting(SyllabusProgress::getCompletedOn).containsExactly(LocalDate.now());

		view = service.setProgress(ashaTeachesMathsInA, topicId, sectionA.getId(), null);
		assertThat(view.topics().get(0).progress()).isEmpty();
	}

	@Test
	void progressRejectsFutureDatesAndSectionsOfAnotherClass() {
		Long topicId = ids(addTwo()).get(0);
		assertThatThrownBy(() -> service.setProgress(admin, topicId, sectionA.getId(), LocalDate.now().plusDays(1)))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.setProgress(admin, topicId, otherClassSection.getId(), LocalDate.now()))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.setProgress(admin, topicId, 99999L, LocalDate.now())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void aTeacherOfAnotherSubjectOrSectionIsRefused() {
		Long topicId = ids(addTwo()).get(0);
		// Bala teaches science in B: no maths topics to edit and no maths progress to mark.
		assertThatThrownBy(() -> service.addTopics(balaTeachesScienceInB, schoolClass.getId(), maths.getId(), List.of(new TopicInput("c", "t", null))))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.updateTopic(balaTeachesScienceInB, topicId, new TopicInput("c", "t", null)))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.archive(balaTeachesScienceInB, topicId)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.setProgress(balaTeachesScienceInB, topicId, sectionB.getId(), LocalDate.now()))
				.isInstanceOf(AuthorizationDeniedException.class);
		// Asha teaches maths in A only, so she cannot mark B.
		assertThatThrownBy(() -> service.setProgress(ashaTeachesMathsInA, topicId, sectionB.getId(), LocalDate.now()))
				.isInstanceOf(AuthorizationDeniedException.class);
		// A teacher of maths in the class may edit its topics; the other subject's teacher still may read it.
		assertThat(service.get(ashaTeachesMathsInA, schoolClass.getId(), maths.getId()).canEdit()).isTrue();
		assertThat(service.get(balaTeachesScienceInB, schoolClass.getId(), maths.getId()).canEdit()).isFalse();
		service.updateTopic(ashaTeachesMathsInA, topicId, new TopicInput("Fractions", "Renamed", null));
		// No access to the class at all.
		LearningActor stranger = new LearningActor(50L, asha.getId(), false, false, false,
				List.of(new LearningActor.Teaching(otherClassSection.getId(), maths.getId())));
		assertThatThrownBy(() -> service.get(stranger, schoolClass.getId(), maths.getId())).isInstanceOf(AuthorizationDeniedException.class);
	}

	@Test
	void campusRestrictedCallerSeesAndWritesOnlyAllowedSections() {
		Long topicId = ids(addTwo()).get(0);
		service.setProgress(admin, topicId, sectionA.getId(), LocalDate.now());
		service.setProgress(admin, topicId, sectionB.getId(), LocalDate.now());
		LearningActor onlyA = new LearningActor(10L, admin.personId(), true, true, true, List.of(), Set.of(sectionA.getId()));

		SyllabusView view = service.get(onlyA, schoolClass.getId(), maths.getId());
		assertThat(view.canEdit()).isTrue();
		assertThat(view.topics().get(0).progress()).extracting(p -> p.getSection().getId()).containsExactly(sectionA.getId());
		assertThat(service.summary(onlyA)).extracting(r -> r.section().getId()).containsOnly(sectionA.getId());
		service.setProgress(onlyA, topicId, sectionA.getId(), null);
		assertThatThrownBy(() -> service.setProgress(onlyA, topicId, sectionB.getId(), null)).isInstanceOf(AuthorizationDeniedException.class);

		// No allowed section in the class: neither read nor edit.
		LearningActor elsewhere = new LearningActor(11L, admin.personId(), true, true, true, List.of(), Set.of(otherClassSection.getId()));
		assertThatThrownBy(() -> service.get(elsewhere, schoolClass.getId(), maths.getId())).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.addTopics(elsewhere, schoolClass.getId(), maths.getId(), List.of(new TopicInput("c", "t", null))))
				.isInstanceOf(AuthorizationDeniedException.class);
	}

	@Test
	void viewerCanReadButNotEdit() {
		addTwo();
		LearningActor viewer = new LearningActor(12L, admin.personId(), false, true, false, List.of());
		assertThat(service.get(viewer, schoolClass.getId(), maths.getId()).canEdit()).isFalse();
		assertThatThrownBy(() -> service.addTopics(viewer, schoolClass.getId(), maths.getId(), List.of(new TopicInput("c", "t", null))))
				.isInstanceOf(AuthorizationDeniedException.class);
	}

	@Test
	void summaryCountsCompletedAndBehindPerSectionAndSubject() {
		// Adding (planned in the past) and Subtracting (no date) in maths; one future topic and one archived past topic.
		SyllabusView view = service.addTopics(admin, schoolClass.getId(), maths.getId(), List.of(
				new TopicInput("F", "Adding", PAST), new TopicInput("F", "Subtracting", null),
				new TopicInput("F", "Future", LocalDate.now().plusDays(5)), new TopicInput("F", "Old", PAST)));
		List<Long> ids = ids(view);
		service.archive(admin, ids.get(3));
		service.setProgress(admin, ids.get(1), sectionA.getId(), LocalDate.now());

		List<SummaryRow> rows = service.summary(admin);
		SummaryRow a = rows.stream().filter(r -> r.section().getId().equals(sectionA.getId())).findFirst().orElseThrow();
		SummaryRow b = rows.stream().filter(r -> r.section().getId().equals(sectionB.getId())).findFirst().orElseThrow();
		assertThat(a.total()).isEqualTo(3);
		assertThat(a.completed()).isEqualTo(1);
		assertThat(a.behind()).isEqualTo(1);
		assertThat(b.completed()).isZero();
		assertThat(b.behind()).isEqualTo(1);
		// Sections of the other class have no topics, and science has none: only maths rows for A and B.
		assertThat(rows).hasSize(2);
		assertThat(rows).allMatch(r -> r.subject().getId().equals(maths.getId()));

		// Completing the overdue topic removes it from behind.
		service.setProgress(admin, ids.get(0), sectionA.getId(), LocalDate.now());
		assertThat(service.summary(admin).stream().filter(r -> r.section().getId().equals(sectionA.getId())).findFirst().orElseThrow().behind()).isZero();

		// A teacher sees only their own section.
		assertThat(service.summary(ashaTeachesMathsInA)).extracting(r -> r.section().getId()).containsOnly(sectionA.getId());
	}
}
