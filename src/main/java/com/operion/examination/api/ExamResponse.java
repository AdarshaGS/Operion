package com.operion.examination.api;

import com.operion.examination.Exam;

public record ExamResponse(Long id, Long academicYearId, String name, String examType, String status, Long termId, String termName) {

	static ExamResponse from(Exam exam) {
		return new ExamResponse(exam.getId(), exam.getAcademicYear().getId(), exam.getName(), exam.getExamType().name(), exam.getStatus().name(),
				exam.getTerm() == null ? null : exam.getTerm().getId(), exam.getTerm() == null ? null : exam.getTerm().getName());
	}
}
