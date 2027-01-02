package com.operion.learning;

import java.time.LocalDate;

import com.operion.academic.SchoolClass;
import com.operion.academic.Subject;
import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One topic of a subject's syllabus for a class; every section of the class tracks its own progress against it. */
@Getter
@Entity
@Table(name = "syllabus_topics")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SyllabusTopic extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "school_class_id")
	private SchoolClass schoolClass;

	@ManyToOne(optional = false)
	@JoinColumn(name = "subject_id")
	private Subject subject;

	@Column(nullable = false, length = 200)
	private String chapter;

	@Column(nullable = false, length = 250)
	private String title;

	@Column(nullable = false)
	private int ordinal;

	@Column(name = "planned_date")
	private LocalDate plannedDate;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private SyllabusTopicStatus status;

	public SyllabusTopic(SchoolClass schoolClass, Subject subject, String chapter, String title, int ordinal, LocalDate plannedDate) {
		this.schoolClass = schoolClass;
		this.subject = subject;
		this.chapter = chapter;
		this.title = title;
		this.ordinal = ordinal;
		this.plannedDate = plannedDate;
		this.status = SyllabusTopicStatus.ACTIVE;
	}

	public void edit(String chapter, String title, LocalDate plannedDate) {
		this.chapter = chapter;
		this.title = title;
		this.plannedDate = plannedDate;
	}

	public void moveTo(int ordinal) {
		this.ordinal = ordinal;
	}

	public void archive() {
		this.status = SyllabusTopicStatus.ARCHIVED;
	}

	public boolean isActive() {
		return status == SyllabusTopicStatus.ACTIVE;
	}
}
