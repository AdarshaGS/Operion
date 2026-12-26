package com.operion.attendance;

import com.operion.common.TenantScopedEntity;
import com.operion.student.StudentEnrollment;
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

@Getter
@Entity
@Table(name = "student_period_attendances")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StudentPeriodAttendance extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "register_id")
	private PeriodAttendanceRegister register;

	@ManyToOne(optional = false)
	@JoinColumn(name = "student_enrollment_id")
	private StudentEnrollment studentEnrollment;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 20)
	private AttendanceStatus status;

	@Column(name = "remark", length = 500)
	private String remark;

	public StudentPeriodAttendance(PeriodAttendanceRegister register, StudentEnrollment studentEnrollment,
			AttendanceStatus status, String remark) {
		this.register = register;
		this.studentEnrollment = studentEnrollment;
		change(status, remark);
	}

	public void change(AttendanceStatus status, String remark) {
		this.status = status;
		this.remark = remark == null || remark.isBlank() ? null : remark.trim();
	}
}
