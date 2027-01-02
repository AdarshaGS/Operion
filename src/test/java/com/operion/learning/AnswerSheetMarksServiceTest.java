package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.examination.Exam;
import com.operion.examination.ExamRepository;
import com.operion.examination.ExamSchedule;
import com.operion.examination.ExamScheduleRepository;
import com.operion.examination.ExamType;
import com.operion.examination.ExaminationService;
import com.operion.examination.ExaminationSettingsRepository;
import com.operion.examination.GradingScaleBandRepository;
import com.operion.examination.GradingScaleRepository;
import com.operion.examination.MarksEntryRegisterRepository;
import com.operion.examination.MarksEntryRepository;
import com.operion.examination.ReportCardRepository;
import com.operion.modules.ModuleAccessService;
import com.operion.student.AdmissionFeeClearanceMode;
import com.operion.student.AdmissionFeeGate;
import com.operion.student.AdmissionSettings;
import com.operion.student.AdmissionSettingsRepository;
import com.operion.student.FeeClearanceStatus;
import com.operion.student.StudentEnrollment;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Copying marked answer sheet totals into the exam's marks register. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, AnswerSheetService.class, AdmissionFeeGate.class, ModuleAccessService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AnswerSheetMarksServiceTest extends LearningTestBase {

	@Autowired private AnswerSheetService sheetService;
	@Autowired private ExamRepository examRepository;
	@Autowired private ExamScheduleRepository scheduleRepository;
	@Autowired private GradingScaleRepository gradingScaleRepository;
	@Autowired private GradingScaleBandRepository bandRepository;
	@Autowired private MarksEntryRepository marksRepository;
	@Autowired private MarksEntryRegisterRepository registerRepository;
	@Autowired private ReportCardRepository reportCardRepository;
	@Autowired private ExaminationSettingsRepository examinationSettingsRepository;
	@Autowired private AdmissionFeeGate admissionFeeGate;
	@Autowired private AdmissionSettingsRepository admissionSettingsRepository;

	private ExaminationService examinationService;
	private AnswerSheetMarksService marksService;
	private ExamSchedule mathsSchedule;

	@BeforeEach
	void setUpExam() {
		examinationService = new ExaminationService(examRepository, scheduleRepository, gradingScaleRepository, bandRepository,
				marksRepository, registerRepository, reportCardRepository, examinationSettingsRepository, mock(AuditLogService.class),
				admissionFeeGate);
		marksService = new AnswerSheetMarksService(sheetService, examinationService, scheduleRepository, registerRepository);
		Exam exam = examRepository.save(new Exam(year, "Term 1", ExamType.UNIT_TEST));
		mathsSchedule = scheduleRepository.save(new ExamSchedule(exam, schoolClass, maths, LocalDate.of(2025, 9, 1), 50.0, 20.0));
	}

	private AnswerSheet marked(StudentEnrollment enrollment, double total) {
		AnswerSheet sheet = sheetService.upload(ashaTeachesMathsInA, mathsSchedule.getId(), enrollment.getId(), List.of("r1"));
		sheetService.mark(ashaTeachesMathsInA, sheet.getId(), List.of(), total, null, Instant.now());
		return sheet;
	}

	private Double registerMark(StudentEnrollment enrollment) {
		return marksRepository.findByExamScheduleIdAndStudentEnrollmentId(mathsSchedule.getId(), enrollment.getId()).orElseThrow().getMarksObtained();
	}

	@Test
	void copiesMarkedTotalsAndShowsThemOnTheRoster() {
		marked(raviEnrollment, 41.5);
		var result = marksService.post(ashaTeachesMathsInA, mathsSchedule.getId());
		assertThat(result).isEqualTo(new AnswerSheetMarksService.PostResult(1, 0, 0, 1));
		assertThat(registerMark(raviEnrollment)).isEqualTo(41.5);
		assertThat(sheetService.roster(ashaTeachesMathsInA, mathsSchedule.getId()))
				.extracting(r -> r.registerEntry() != null).containsExactly(true, false);
		LearningActor viewer = new LearningActor(9L, asha.getId(), false, true, false, List.of());
		assertThat(sheetService.roster(viewer, mathsSchedule.getId())).hasSize(2)
				.allMatch(r -> r.registerEntry() == null && !r.feeBlocked());
	}

	@Test
	void neverChangesAMarkAlreadyInTheRegister() {
		marked(raviEnrollment, 41.5);
		marked(sitaEnrollment, 30);
		examinationService.enterMarks(mathsSchedule, List.of(new ExaminationService.MarkInput(raviEnrollment, 12.0, false, null)));

		assertThat(marksService.post(ashaTeachesMathsInA, mathsSchedule.getId()))
				.isEqualTo(new AnswerSheetMarksService.PostResult(1, 1, 0, 0));
		assertThat(registerMark(raviEnrollment)).isEqualTo(12.0);
		assertThat(registerMark(sitaEnrollment)).isEqualTo(30.0);
		assertThatThrownBy(() -> marksService.post(ashaTeachesMathsInA, mathsSchedule.getId()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("no new marked");
	}

	@Test
	void aSubmittedRegisterTakesNoMoreMarks() {
		marked(raviEnrollment, 41.5);
		examinationService.submitMarksRegister(mathsSchedule);
		assertThatThrownBy(() -> marksService.post(ashaTeachesMathsInA, mathsSchedule.getId()))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("already been submitted");
		assertThat(marksRepository.findByExamScheduleId(mathsSchedule.getId())).isEmpty();
	}

	@Test
	void onlySomeoneWhoMayWriteTheSubjectCanCopy() {
		marked(raviEnrollment, 41.5);
		var viewer = new LearningActor(9L, admin.personId(), false, true, false, List.of());
		var managerOfB = new LearningActor(8L, admin.personId(), true, true, true, List.of(), java.util.Set.of(sectionB.getId()));
		for (LearningActor denied : List.of(balaTeachesScienceInB, viewer, managerOfB)) {
			assertThatThrownBy(() -> marksService.post(denied, mathsSchedule.getId())).isInstanceOf(AuthorizationDeniedException.class);
		}
		assertThat(marksRepository.findByExamScheduleId(mathsSchedule.getId())).isEmpty();
	}

	@Test
	void aStudentWithAnUnpaidAdmissionFeeIsLeftOutAndTheRestAreCopied() {
		marked(raviEnrollment, 41.5);
		marked(sitaEnrollment, 30);
		AdmissionSettings settings = admissionSettingsRepository.findByOrganisationId(TenantContext.getOrganisationId()).orElseGet(AdmissionSettings::new);
		settings.setFeeClearanceMode(AdmissionFeeClearanceMode.BLOCK);
		admissionSettingsRepository.save(settings);
		StudentEnrollment stored = enrollmentRepository.findById(raviEnrollment.getId()).orElseThrow();
		stored.changeFeeClearanceStatus(FeeClearanceStatus.PENDING);
		enrollmentRepository.save(stored);

		assertThat(marksService.post(ashaTeachesMathsInA, mathsSchedule.getId()))
				.isEqualTo(new AnswerSheetMarksService.PostResult(1, 0, 1, 0));
		assertThat(registerMark(sitaEnrollment)).isEqualTo(30.0);
	}
}
