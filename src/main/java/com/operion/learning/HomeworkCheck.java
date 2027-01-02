package com.operion.learning;

import java.time.Instant;

import com.operion.common.TenantScopedEntity;
import com.operion.identity.Person;
import com.operion.student.Student;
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

/** The teacher's own record for one (homework, student): done, late or not done. Clearing it deletes the row. */
@Getter
@Entity
@Table(name = "homework_checks")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class HomeworkCheck extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "homework_id")
	private Homework homework;

	@ManyToOne(optional = false)
	@JoinColumn(name = "student_id")
	private Student student;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private HomeworkCheckResult result;

	@Column(length = 200)
	private String note;

	@ManyToOne(optional = false)
	@JoinColumn(name = "checked_by_person_id")
	private Person checkedBy;

	@Column(name = "checked_at", nullable = false)
	private Instant checkedAt;

	public HomeworkCheck(Homework homework, Student student, HomeworkCheckResult result, String note, Person checkedBy,
			Instant checkedAt) {
		this.homework = homework;
		this.student = student;
		record(result, note, checkedBy, checkedAt);
	}

	public void record(HomeworkCheckResult result, String note, Person checkedBy, Instant checkedAt) {
		this.result = result;
		this.note = note;
		this.checkedBy = checkedBy;
		this.checkedAt = checkedAt;
	}
}
