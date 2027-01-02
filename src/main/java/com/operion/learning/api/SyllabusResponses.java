package com.operion.learning.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.learning.Labels;
import com.operion.learning.SyllabusService.SummaryRow;
import com.operion.learning.SyllabusService.SyllabusView;
import com.operion.learning.SyllabusService.TopicView;

/** Response shapes of the syllabus tracker. */
public final class SyllabusResponses {

	private SyllabusResponses() {
	}

	public record ProgressResponse(Long sectionId, LocalDate completedOn, String markedByName) {
	}

	public record TopicResponse(Long id, String chapter, String title, int ordinal, LocalDate plannedDate,
			List<ProgressResponse> progress) {

		static TopicResponse from(TopicView v) {
			return new TopicResponse(v.topic().getId(), v.topic().getChapter(), v.topic().getTitle(), v.topic().getOrdinal(),
					v.topic().getPlannedDate(), v.progress().stream()
							.map(p -> new ProgressResponse(p.getSection().getId(), p.getCompletedOn(), Labels.personName(p.getMarkedBy())))
							.toList());
		}
	}

	public record SyllabusResponse(Long classId, Long subjectId, boolean canEdit, List<TopicResponse> topics) {

		public static SyllabusResponse from(SyllabusView v) {
			return new SyllabusResponse(v.classId(), v.subjectId(), v.canEdit(), v.topics().stream().map(TopicResponse::from).toList());
		}
	}

	public record SummaryResponse(Long sectionId, Long classId, String className, String sectionName, Long campusId, Long academicYearId,
			Long subjectId, String subjectName, int total, int completed, int behind) {

		public static SummaryResponse from(SummaryRow r) {
			return new SummaryResponse(r.section().getId(), r.section().getSchoolClass().getId(), Labels.className(r.section()),
					r.section().getName(), r.section().getSchoolClass().getCampus().getId(), r.section().getSchoolClass().getAcademicYear().getId(), r.subject().getId(), r.subject().getName(),
					r.total(), r.completed(), r.behind());
		}
	}
}
