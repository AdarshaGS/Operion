package com.operion.academic.api;

import com.operion.academic.ClassSubject;

public record ClassSubjectResponse(Long id, Long schoolClassId, Long subjectId, String status,
		Integer weeklyPeriods) {

	static ClassSubjectResponse from(ClassSubject classSubject) {
		return new ClassSubjectResponse(classSubject.getId(), classSubject.getSchoolClass().getId(),
				classSubject.getSubject().getId(), classSubject.getStatus().name(),
				classSubject.getWeeklyPeriods());
	}
}
