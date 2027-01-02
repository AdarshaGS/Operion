package com.operion.learning;

import java.time.LocalDate;

import com.operion.academic.Section;
import com.operion.academic.Subject;
import com.operion.common.TenantScopedEntity;
import com.operion.identity.Person;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** What was taught in one section and subject on one day. Clearing the entry deletes the row. */
@Getter
@Entity
@Table(name = "class_diary_entries")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ClassDiaryEntry extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "section_id")
	private Section section;

	@ManyToOne(optional = false)
	@JoinColumn(name = "subject_id")
	private Subject subject;

	@Column(name = "entry_date", nullable = false)
	private LocalDate entryDate;

	@Column(length = 2000)
	private String taught;

	@ManyToOne
	@JoinColumn(name = "syllabus_topic_id")
	private SyllabusTopic syllabusTopic;

	@ManyToOne(optional = false)
	@JoinColumn(name = "written_by_person_id")
	private Person writtenBy;

	public ClassDiaryEntry(Section section, Subject subject, LocalDate entryDate, String taught, SyllabusTopic syllabusTopic,
			Person writtenBy) {
		this.section = section;
		this.subject = subject;
		this.entryDate = entryDate;
		record(taught, syllabusTopic, writtenBy);
	}

	public void record(String taught, SyllabusTopic syllabusTopic, Person writtenBy) {
		this.taught = taught;
		this.syllabusTopic = syllabusTopic;
		this.writtenBy = writtenBy;
	}
}
