package com.operion.learning;

import java.time.LocalDate;

import com.operion.academic.Section;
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

/** A section's completion of one syllabus topic. Clearing it deletes the row. */
@Getter
@Entity
@Table(name = "syllabus_progress")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SyllabusProgress extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "syllabus_topic_id")
	private SyllabusTopic topic;

	@ManyToOne(optional = false)
	@JoinColumn(name = "section_id")
	private Section section;

	@Column(name = "completed_on", nullable = false)
	private LocalDate completedOn;

	@ManyToOne(optional = false)
	@JoinColumn(name = "marked_by_person_id")
	private Person markedBy;

	public SyllabusProgress(SyllabusTopic topic, Section section, LocalDate completedOn, Person markedBy) {
		this.topic = topic;
		this.section = section;
		record(completedOn, markedBy);
	}

	public void record(LocalDate completedOn, Person markedBy) {
		this.completedOn = completedOn;
		this.markedBy = markedBy;
	}
}
