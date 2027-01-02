package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.modules.ModuleAccessService;
import com.operion.student.AdmissionFeeGate;
import com.operion.student.Student;
import com.operion.student.StudentEnrollment;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Homework assignment scope, submission/late/review rules and tracking (#226). */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, HomeworkService.class, AdmissionFeeGate.class, ModuleAccessService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class HomeworkServiceTest extends LearningTestBase {

	@Autowired private HomeworkService homeworkService;

	@Test
	void teacherCanAssignOnlyForTheirOwnSectionAndSubject() {
		Homework ok = homeworkService.assign(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), "Fractions", "p.12",
				LocalDate.now().plusDays(2), null);
		assertThat(ok.getStatus()).isEqualTo(HomeworkStatus.ACTIVE);

		assertThatThrownBy(() -> homeworkService.assign(ashaTeachesMathsInA, sectionB.getId(), maths.getId(), "X", null,
				LocalDate.now(), null)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> homeworkService.assign(ashaTeachesMathsInA, sectionA.getId(), science.getId(), "X", null,
				LocalDate.now(), null)).isInstanceOf(AuthorizationDeniedException.class);
		// A manager may assign anywhere.
		assertThat(homeworkService.assign(admin, sectionB.getId(), science.getId(), "Plants", null, LocalDate.now(), null))
				.isNotNull();
	}

	@Test
	void listIsScopedToTheTeachersSectionsButAdminSeesAll() {
		homeworkService.assign(admin, sectionA.getId(), maths.getId(), "A-hw", null, LocalDate.now(), null);
		homeworkService.assign(admin, sectionB.getId(), science.getId(), "B-hw", null, LocalDate.now(), null);

		assertThat(homeworkService.list(ashaTeachesMathsInA, null)).extracting(v -> v.homework().getTitle())
				.containsExactly("A-hw");
		assertThat(homeworkService.list(admin, null)).hasSize(2);
		assertThatThrownBy(() -> homeworkService.list(ashaTeachesMathsInA, sectionB.getId()))
				.isInstanceOf(AuthorizationDeniedException.class);
	}

	@Test
	void guardianSubmissionIsTrackedAndReviewLocksIt() {
		Homework hw = homeworkService.assign(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), "Fractions", null,
				LocalDate.now().plusDays(1), null);
		var guardian = guardianOf(raviEnrollment);

		HomeworkSubmission submission = homeworkService.submitForChild(guardian, hw.getId(), "done", null);
		assertThat(submission.isLate()).isFalse();
		// Resubmitting before review replaces in place - still one row per (homework, student).
		homeworkService.submitForChild(guardian, hw.getId(), "done v2", null);

		var view = homeworkService.list(ashaTeachesMathsInA, sectionA.getId()).get(0);
		assertThat(view.enrolled()).isEqualTo(2);
		assertThat(view.submitted()).isEqualTo(1);

		var tracking = homeworkService.tracking(ashaTeachesMathsInA, hw.getId());
		assertThat(tracking).extracting(r -> r.submission() != null).containsExactly(true, false);

		homeworkService.review(ashaTeachesMathsInA, submission.getId(), "Good");
		assertThatThrownBy(() -> homeworkService.submitForChild(guardian, hw.getId(), "again", null))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void lateSubmissionIsFlaggedAndOtherSectionsHomeworkIsNotFound() {
		Homework overdue = homeworkService.assign(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), "Old", null,
				LocalDate.now().minusDays(3), null);
		assertThat(homeworkService.submitForChild(guardianOf(raviEnrollment), overdue.getId(), "late", null).isLate()).isTrue();

		Homework other = homeworkService.assign(admin, sectionB.getId(), science.getId(), "B", null, LocalDate.now(), null);
		assertThatThrownBy(() -> homeworkService.submitForChild(guardianOf(raviEnrollment), other.getId(), "x", null))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> homeworkService.submitForChild(guardianOf(raviEnrollment), overdue.getId(), " ", null))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void cancelledHomeworkIsHiddenFromGuardiansAndNotSubmittable() {
		Homework hw = homeworkService.assign(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), "Gone", null,
				LocalDate.now(), null);
		homeworkService.cancel(ashaTeachesMathsInA, hw.getId());

		assertThat(homeworkService.forChild(raviEnrollment)).isEmpty();
		assertThatThrownBy(() -> homeworkService.submitForChild(guardianOf(raviEnrollment), hw.getId(), "x", null))
				.isInstanceOf(IllegalStateException.class);
	}

	private Homework activeInA() {
		return homeworkService.assign(ashaTeachesMathsInA, sectionA.getId(), maths.getId(), "Fractions", null,
				LocalDate.now().plusDays(1), null);
	}

	private static HomeworkService.CheckInput check(Student student, HomeworkCheckResult result, String note) {
		return new HomeworkService.CheckInput(student.getId(), result, note);
	}

	@Test
	void markChangeAndClearACheckWithCounts() {
		Homework hw = activeInA();
		var rows = homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(),
				List.of(check(ravi, HomeworkCheckResult.DONE, "  neat  "), check(sita, HomeworkCheckResult.NOT_DONE, null)));
		assertThat(rows).hasSize(2);
		assertThat(rows.get(0).check().getResult()).isEqualTo(HomeworkCheckResult.DONE);
		assertThat(rows.get(0).check().getNote()).isEqualTo("neat");
		var view = homeworkService.list(ashaTeachesMathsInA, sectionA.getId()).get(0);
		assertThat(view.done()).isEqualTo(1);
		assertThat(view.lateDone()).isZero();
		assertThat(view.notDone()).isEqualTo(1);
		assertThat(view.enrolled()).isEqualTo(2);

		// Change ravi to LATE, clear sita.
		rows = homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(),
				List.of(check(ravi, HomeworkCheckResult.LATE, null), check(sita, null, "ignored")));
		assertThat(rows.get(0).check().getResult()).isEqualTo(HomeworkCheckResult.LATE);
		assertThat(rows.get(0).check().getNote()).isNull();
		assertThat(rows.get(1).check()).isNull();
		view = homeworkService.list(ashaTeachesMathsInA, sectionA.getId()).get(0);
		assertThat(view.done()).isZero();
		assertThat(view.lateDone()).isEqualTo(1);
		assertThat(view.notDone()).isZero();
	}

	@Test
	void aStudentFromAnotherSectionRejectsTheWholeBatch() {
		Homework hw = activeInA();
		Student outsider = newStudent("Out", "Sider", "S-9");
		enrollmentRepository.save(new StudentEnrollment(outsider, year, sectionB, 1, LocalDate.of(2025, 6, 2)));
		assertThatThrownBy(() -> homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(),
				List.of(check(ravi, HomeworkCheckResult.DONE, null), check(outsider, HomeworkCheckResult.DONE, null))))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(homeworkService.tracking(ashaTeachesMathsInA, hw.getId())).allMatch(r -> r.check() == null);
	}

	@Test
	void duplicateStudentsTooManyChecksAndLongNotesAreRejected() {
		Homework hw = activeInA();
		assertThatThrownBy(() -> homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(),
				List.of(check(ravi, HomeworkCheckResult.DONE, null), check(ravi, HomeworkCheckResult.LATE, null))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("more than once");
		assertThatThrownBy(() -> homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(),
				List.of(check(ravi, HomeworkCheckResult.DONE, "x".repeat(201))))).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(), null))
				.isInstanceOf(InvalidRequestException.class);
		List<HomeworkService.CheckInput> many = java.util.Collections.nCopies(201, check(ravi, HomeworkCheckResult.DONE, null));
		assertThatThrownBy(() -> homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(), many))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("at most");
	}

	@Test
	void cancelledHomeworkRejectsChecksAndEdits() {
		Homework hw = activeInA();
		homeworkService.cancel(ashaTeachesMathsInA, hw.getId());
		assertThatThrownBy(() -> homeworkService.saveChecks(ashaTeachesMathsInA, hw.getId(),
				List.of(check(ravi, HomeworkCheckResult.DONE, null)))).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> homeworkService.update(ashaTeachesMathsInA, hw.getId(), "New", null, LocalDate.now(), null))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void checksAreDeniedToTeachersOfOtherSectionsAndSubjectsAndCampusRestrictedManagers() {
		Homework hw = activeInA();
		var input = List.of(check(ravi, HomeworkCheckResult.DONE, null));
		assertThatThrownBy(() -> homeworkService.saveChecks(balaTeachesScienceInB, hw.getId(), input))
				.isInstanceOf(AuthorizationDeniedException.class);
		var scienceInA = new LearningActor(5L, bala.getId(), false, false, false,
				List.of(new LearningActor.Teaching(sectionA.getId(), science.getId())));
		assertThatThrownBy(() -> homeworkService.saveChecks(scienceInA, hw.getId(), input))
				.isInstanceOf(AuthorizationDeniedException.class);
		var restricted = new LearningActor(6L, admin.personId(), true, true, true, List.of(), java.util.Set.of(sectionB.getId()));
		assertThatThrownBy(() -> homeworkService.saveChecks(restricted, hw.getId(), input))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> homeworkService.update(restricted, hw.getId(), "New", null, LocalDate.now(), null))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThat(homeworkService.saveChecks(admin, hw.getId(), input)).hasSize(2);
	}

	@Test
	void multiSectionAssignIsAllOrNothing() {
		var views = homeworkService.assignToSections(admin, List.of(sectionA.getId(), sectionB.getId(), sectionA.getId()),
				maths.getId(), "Both", null, LocalDate.now(), null);
		assertThat(views).hasSize(2);

		long before = homeworkService.list(admin, null).size();
		// Asha may write in A only: the whole batch fails, nothing is created in A either.
		assertThatThrownBy(() -> homeworkService.assignToSections(ashaTeachesMathsInA,
				List.of(sectionA.getId(), sectionB.getId()), maths.getId(), "Nope", null, LocalDate.now(), null))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThat(homeworkService.list(admin, null)).hasSize((int) before);
		assertThatThrownBy(() -> homeworkService.assignToSections(admin, List.of(), maths.getId(), "X", null, LocalDate.now(), null))
				.isInstanceOf(InvalidRequestException.class);
		List<Long> tooMany = java.util.stream.LongStream.rangeClosed(1, 51).boxed().toList();
		assertThatThrownBy(() -> homeworkService.assignToSections(admin, tooMany, maths.getId(), "X", null, LocalDate.now(), null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("at most");
	}

	@Test
	void editChangesOnlyActiveHomeworkAndValidatesLengths() {
		Homework hw = activeInA();
		Homework edited = homeworkService.update(ashaTeachesMathsInA, hw.getId(), "  Decimals ", " ", LocalDate.now().plusDays(5), null);
		assertThat(edited.getTitle()).isEqualTo("Decimals");
		assertThat(edited.getDescription()).isNull();
		assertThatThrownBy(() -> homeworkService.update(ashaTeachesMathsInA, hw.getId(), "x".repeat(251), null, LocalDate.now(), null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> homeworkService.update(ashaTeachesMathsInA, hw.getId(), "ok", "d".repeat(4001), LocalDate.now(), null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> homeworkService.assign(admin, sectionA.getId(), maths.getId(), "x".repeat(251), null, LocalDate.now(), null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> homeworkService.update(ashaTeachesMathsInA, hw.getId(), " ", null, LocalDate.now(), null))
				.isInstanceOf(InvalidRequestException.class);
	}
}
