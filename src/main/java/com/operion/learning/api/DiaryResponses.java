package com.operion.learning.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.learning.ClassDiaryEntry;
import com.operion.learning.ClassDiaryService.DiaryView;
import com.operion.learning.ClassDiaryService.EntryView;
import com.operion.learning.Homework;
import com.operion.learning.Labels;

/** Response shapes of the class diary. */
public final class DiaryResponses {

	private DiaryResponses() {
	}

	public record DiaryHomeworkResponse(Long id, String title, String description, LocalDate dueDate) {

		static DiaryHomeworkResponse from(Homework h) {
			return new DiaryHomeworkResponse(h.getId(), h.getTitle(), h.getDescription(), h.getDueDate());
		}
	}

	public record DiaryEntryResponse(Long subjectId, String subjectName, boolean canWrite, String taught, Long syllabusTopicId,
			String syllabusTopicTitle, String writtenByName, List<DiaryHomeworkResponse> homework) {

		static DiaryEntryResponse from(EntryView v) {
			ClassDiaryEntry e = v.entry();
			return new DiaryEntryResponse(v.subject().getId(), v.subject().getName(), v.canWrite(),
					e == null ? null : e.getTaught(),
					e == null || e.getSyllabusTopic() == null ? null : e.getSyllabusTopic().getId(),
					e == null || e.getSyllabusTopic() == null ? null : e.getSyllabusTopic().getTitle(),
					e == null ? null : Labels.personName(e.getWrittenBy()),
					v.homework().stream().map(DiaryHomeworkResponse::from).toList());
		}
	}

	public record ClassDiaryResponse(Long sectionId, Long classId, String className, String sectionName, LocalDate date,
			List<DiaryEntryResponse> entries) {

		public static ClassDiaryResponse from(DiaryView v) {
			return new ClassDiaryResponse(v.section().getId(), v.section().getSchoolClass().getId(), Labels.className(v.section()),
					v.section().getName(), v.date(), v.entries().stream().map(DiaryEntryResponse::from).toList());
		}
	}
}
