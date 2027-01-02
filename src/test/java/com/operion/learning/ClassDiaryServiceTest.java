package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import com.operion.academic.ClassSubject;
import com.operion.academic.ClassSubjectStatus;
import com.operion.academic.Subject;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.learning.ClassDiaryService.DiaryView;
import com.operion.learning.ClassDiaryService.EntryView;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Class diary: saving, clearing, validation, authorisation, the homework shown per day and the topic link rules. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, ClassDiaryService.class, SyllabusService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ClassDiaryServiceTest extends LearningTestBase {

	private static final LocalDate TODAY = LocalDate.now();

	@Autowired private ClassDiaryService service;
	@Autowired private SyllabusService syllabusService;
	@Autowired private ClassDiaryEntryRepository entryRepository;
	@Autowired private HomeworkRepository homeworkRepository;
	@Autowired private SyllabusTopicRepository topicRepository;
	@Autowired private SyllabusProgressRepository progressRepository;
	@Autowired private JdbcTemplate jdbc;

	private EntryView entryOf(DiaryView view, Subject subject) {
		return view.entries().stream().filter(e -> e.subject().getId().equals(subject.getId())).findFirst().orElseThrow();
	}

	private SyllabusTopic topic(Subject subject, String title) {
		return topicRepository.save(new SyllabusTopic(schoolClass, subject, "Ch", title, 1, null));
	}

	@Test
	void listsEveryActiveClassSubjectByNameAndFlagsWhatTheCallerMayWrite() {
		DiaryView view = service.get(ashaTeachesMathsInA, sectionA.getId(), TODAY);
		assertThat(view.entries()).extracting(e -> e.subject().getName()).containsExactly("Maths", "Science");
		assertThat(entryOf(view, maths).canWrite()).isTrue();
		assertThat(entryOf(view, science).canWrite()).isFalse();
		assertThat(entryOf(view, maths).entry()).isNull();
		assertThat(service.get(admin, sectionA.getId(), TODAY).entries()).allMatch(EntryView::canWrite);
	}

	@Test
	void savedEntryIsEditedAndCleared() {
		DiaryView view = service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "  Fractions intro  ", null);
		assertThat(entryOf(view, maths).entry().getTaught()).isEqualTo("Fractions intro");
		assertThat(entryOf(view, maths).entry().getWrittenBy().getId()).isEqualTo(asha.getId());

		view = service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "Fractions, part 2", null);
		assertThat(entryOf(view, maths).entry().getTaught()).isEqualTo("Fractions, part 2");
		assertThat(entryRepository.count()).isEqualTo(1);

		view = service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "   ", null);
		assertThat(entryOf(view, maths).entry()).isNull();
		assertThat(entryRepository.count()).isZero();
		// clearing something that is not there is fine
		service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, null, null);
	}

	@Test
	void dateAndLengthAreValidated() {
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY.plusDays(1), "x", null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), null, "x", null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "x".repeat(2001), null))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "x".repeat(2000), null)).isNotNull();
	}

	@Test
	void subjectMustBeTakenByTheClass() {
		Subject art = subjectRepository.save(new Subject("Art", "ART"));
		assertThatThrownBy(() -> service.save(admin, sectionA.getId(), art.getId(), TODAY, "x", null))
				.isInstanceOf(InvalidRequestException.class);
		ClassSubject inactive = classSubjectRepository.findBySchoolClassIdAndSubjectId(schoolClass.getId(), science.getId()).orElseThrow();
		inactive.changeStatus(ClassSubjectStatus.INACTIVE);
		classSubjectRepository.save(inactive);
		assertThatThrownBy(() -> service.save(admin, sectionA.getId(), science.getId(), TODAY, "x", null))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void anInactiveSubjectStillShowsWhenItHasADiaryRowThatDay() {
		service.save(admin, sectionA.getId(), science.getId(), TODAY, "Plants", null);
		ClassSubject cs = classSubjectRepository.findBySchoolClassIdAndSubjectId(schoolClass.getId(), science.getId()).orElseThrow();
		cs.changeStatus(ClassSubjectStatus.INACTIVE);
		classSubjectRepository.save(cs);
		assertThat(service.get(admin, sectionA.getId(), TODAY).entries()).extracting(e -> e.subject().getName())
				.containsExactly("Maths", "Science");
		assertThat(service.get(admin, sectionA.getId(), TODAY.minusDays(1)).entries()).extracting(e -> e.subject().getName())
				.containsExactly("Maths");
	}

	@Test
	void aTeacherOfAnotherSubjectOrSectionIsDeniedAndCannotReadOtherSections() {
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), science.getId(), TODAY, "x", null))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionB.getId(), maths.getId(), TODAY, "x", null))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.get(ashaTeachesMathsInA, sectionB.getId(), TODAY))
				.isInstanceOf(AuthorizationDeniedException.class);
		LearningActor viewer = new LearningActor(9L, asha.getId(), false, true, false, List.of());
		assertThat(service.get(viewer, sectionB.getId(), TODAY).entries()).noneMatch(EntryView::canWrite);
		assertThatThrownBy(() -> service.save(viewer, sectionB.getId(), maths.getId(), TODAY, "x", null))
				.isInstanceOf(AuthorizationDeniedException.class);
	}

	@Test
	void homeworkAppearsOnlyOnItsDayAndNotWhenCancelled() {
		Homework active = homeworkRepository.save(new Homework(sectionA, maths, "Page 10", "Do it", TODAY.plusDays(2), null, asha));
		Homework cancelled = homeworkRepository.save(new Homework(sectionA, maths, "Cancelled", null, TODAY.plusDays(2), null, asha));
		cancelled.cancel();
		homeworkRepository.save(cancelled);
		homeworkRepository.save(new Homework(sectionB, maths, "Other section", null, TODAY.plusDays(2), null, asha));
		Homework yesterday = homeworkRepository.save(new Homework(sectionA, science, "Old", null, TODAY, null, bala));
		backdate(yesterday, 1);

		DiaryView view = service.get(admin, sectionA.getId(), TODAY);
		assertThat(entryOf(view, maths).homework()).extracting(Homework::getId).containsExactly(active.getId());
		assertThat(entryOf(view, science).homework()).isEmpty();
		assertThat(entryOf(service.get(admin, sectionA.getId(), TODAY.minusDays(1)), science).homework())
				.extracting(Homework::getTitle).containsExactly("Old");
		assertThat(entryOf(service.get(admin, sectionA.getId(), TODAY.minusDays(1)), maths).homework()).isEmpty();
	}

	@Test
	void topicLinkRules() {
		SyllabusTopic mathsTopic = topic(maths, "Adding");
		SyllabusTopic scienceTopic = topic(science, "Plants");
		DiaryView view = service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, null, mathsTopic.getId());
		// a topic alone is a valid entry
		assertThat(entryOf(view, maths).entry().getSyllabusTopic().getId()).isEqualTo(mathsTopic.getId());
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "x", scienceTopic.getId()))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "x", 999_999L))
				.isInstanceOf(InvalidRequestException.class);

		// an archived topic cannot be newly linked, but the existing link may be kept
		SyllabusTopic other = topic(maths, "Subtracting");
		other.archive();
		topicRepository.save(other);
		assertThatThrownBy(() -> service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "x", other.getId()))
				.isInstanceOf(InvalidRequestException.class);
		mathsTopic.archive();
		topicRepository.save(mathsTopic);
		view = service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "Edited", mathsTopic.getId());
		assertThat(entryOf(view, maths).entry().getSyllabusTopic().getId()).isEqualTo(mathsTopic.getId());
		assertThat(entryOf(view, maths).entry().getTaught()).isEqualTo("Edited");

		// blank text and no topic deletes even when a topic was linked
		view = service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, " ", null);
		assertThat(entryOf(view, maths).entry()).isNull();
	}

	@Test
	void savingADiaryDoesNotMarkSyllabusProgress() {
		SyllabusTopic t = topic(maths, "Adding");
		service.save(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), TODAY, "Taught adding", t.getId());
		assertThat(progressRepository.count()).isZero();
		assertThat(syllabusService.get(admin, schoolClass.getId(), maths.getId()).topics().get(0).progress()).isEmpty();
	}

	@Test
	void writingIntoAClosedYearIsRefused() {
		year.close();
		academicYearRepository.save(year);
		assertThatThrownBy(() -> service.save(admin, sectionA.getId(), maths.getId(), TODAY, "x", null))
				.isInstanceOf(RuntimeException.class).hasMessageContaining("closed");
	}

	private void backdate(Homework homework, int days) {
		jdbc.update("update homework set created_at = ? where id = ?",
				java.sql.Timestamp.from(TODAY.minusDays(days).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant()), homework.getId());
	}
}
