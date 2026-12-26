package com.operion.academic.api;

import java.time.LocalDate;

import com.operion.academic.AcademicTerm;

public record AcademicTermResponse(Long id, Long academicYearId, String name, int sequenceNo, LocalDate startDate, LocalDate endDate) {

	static AcademicTermResponse from(AcademicTerm term) {
		return new AcademicTermResponse(term.getId(), term.getAcademicYear().getId(), term.getName(), term.getSequenceNo(), term.getStartDate(),
				term.getEndDate());
	}
}
