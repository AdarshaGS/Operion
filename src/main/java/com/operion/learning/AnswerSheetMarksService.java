package com.operion.learning;

import java.util.ArrayList;
import java.util.List;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.examination.ExamSchedule;
import com.operion.examination.ExamScheduleRepository;
import com.operion.examination.ExaminationService;
import com.operion.examination.ExaminationService.MarkInput;
import com.operion.examination.MarksEntryRegisterRepository;
import com.operion.examination.MarksEntryRegisterStatus;
import com.operion.learning.AnswerSheetService.RosterRow;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Copies marked answer sheet totals into the exam's marks register, through ExaminationService so every rule of ordinary
 * marks entry still applies. Only adds marks: a student who already has an entry (a mark or an absence) is left alone,
 * and corrections stay in the marks register. The caller needs MARKS_ENTER (checked at the controller) and write access
 * to the section and subject.
 */
@Service
public class AnswerSheetMarksService {

	/** How many students were copied, and how many were left out for each reason. */
	public record PostResult(int posted, int alreadyEntered, int feeBlocked, int notMarked) {
	}

	private final AnswerSheetService sheetService;
	private final ExaminationService examinationService;
	private final ExamScheduleRepository scheduleRepository;
	private final MarksEntryRegisterRepository registerRepository;

	public AnswerSheetMarksService(AnswerSheetService sheetService, ExaminationService examinationService,
			ExamScheduleRepository scheduleRepository, MarksEntryRegisterRepository registerRepository) {
		this.sheetService = sheetService;
		this.examinationService = examinationService;
		this.scheduleRepository = scheduleRepository;
		this.registerRepository = registerRepository;
	}

	@Transactional
	public PostResult post(LearningActor actor, Long scheduleId) {
		ExamSchedule schedule = scheduleRepository.findById(scheduleId)
				.orElseThrow(() -> new IllegalArgumentException("Exam schedule not found: " + scheduleId));
		// The roster can hold sections the caller may only read, so each one is checked for write access here.
		List<RosterRow> rows = sheetService.roster(actor, scheduleId).stream()
				.filter(r -> actor.canWrite(r.enrollment().getSection().getId(), schedule.getSubject().getId())).toList();
		if (rows.isEmpty()) {
			throw new AuthorizationDeniedException("You have no students to enter marks for in this exam schedule");
		}
		registerRepository.findByExamScheduleId(scheduleId)
				.filter(register -> register.getRegisterStatus() != MarksEntryRegisterStatus.DRAFT)
				.ifPresent(register -> {
					throw new IllegalStateException("The marks register for this exam has already been submitted, so marks can no longer be copied into it");
				});
		List<MarkInput> marks = new ArrayList<>();
		int alreadyEntered = 0;
		int feeBlocked = 0;
		int notMarked = 0;
		for (RosterRow row : rows) {
			if (row.registerEntry() != null) {
				alreadyEntered++;
			} else if (row.sheet() == null || row.sheet().getTotalMarks() == null) {
				notMarked++;
			} else if (row.feeBlocked()) {
				feeBlocked++;
			} else {
				marks.add(new MarkInput(row.enrollment(), row.sheet().getTotalMarks(), false, null));
			}
		}
		if (marks.isEmpty()) {
			throw new InvalidRequestException("There are no new marked answer sheets to copy");
		}
		examinationService.enterMarks(schedule, marks);
		return new PostResult(marks.size(), alreadyEntered, feeBlocked, notMarked);
	}
}
