package com.operion.examination.api;

import java.time.Instant;
import java.util.List;

import com.operion.examination.SectionResultLock;

/** lockStatus is NOT_FINALISED until the section has been finalised once, then FINALISED or REOPENED. */
public record SectionYearResultsResponse(Long sectionId, Long academicYearId, String lockStatus, Instant finalisedAt,
		Instant reopenedAt, String reopenReason, List<YearResultResponse> results) {

	public static SectionYearResultsResponse of(Long sectionId, Long academicYearId, SectionResultLock lock, List<YearResultResponse> results) {
		return new SectionYearResultsResponse(sectionId, academicYearId, lock == null ? "NOT_FINALISED" : lock.getStatus().name(),
				lock == null ? null : lock.getFinalisedAt(), lock == null ? null : lock.getReopenedAt(),
				lock == null ? null : lock.getReopenReason(), results);
	}
}
