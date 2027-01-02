package com.operion.hostel;

import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import com.operion.finance.StudentFeeAssignment;
import com.operion.student.Student;
import com.operion.student.StudentEnrollment;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A student in a bed for a period. Insert-only history: changing bed ends the row and starts another. At most one
 * ACTIVE stay per bed and per student, backed by two unique keys over active_marker. The student is held directly as
 * well as through the enrollment, because a promotion replaces the enrollment while the student is still in the bed.
 */
@Getter
@Entity
@Table(name = "hostel_stays", uniqueConstraints = {
		@UniqueConstraint(name = "uq_hostel_stays_bed_active", columnNames = { "hostel_bed_id", "active_marker" }),
		@UniqueConstraint(name = "uq_hostel_stays_student_active", columnNames = { "student_id", "active_marker" }) })
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class HostelStay extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "hostel_bed_id")
	private HostelBed bed;

	@ManyToOne(optional = false)
	@JoinColumn(name = "student_id")
	private Student student;

	@ManyToOne(optional = false)
	@JoinColumn(name = "student_enrollment_id")
	private StudentEnrollment studentEnrollment;

	/** Nullable - set when a hostel fee was picked. Carried over when the student changes bed. */
	@ManyToOne
	@JoinColumn(name = "student_fee_assignment_id")
	private StudentFeeAssignment studentFeeAssignment;

	@Column(name = "from_date", nullable = false)
	private LocalDate fromDate;

	/** Nullable - null while the stay is active. */
	@Column(name = "to_date")
	private LocalDate toDate;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private HostelStayStatus status;

	/** TRUE while ACTIVE, else NULL - see the class comment. */
	@Column(name = "active_marker")
	private Boolean activeMarker;

	@Column(name = "end_reason", length = 500)
	private String endReason;

	public HostelStay(HostelBed bed, StudentEnrollment studentEnrollment, StudentFeeAssignment studentFeeAssignment, LocalDate fromDate) {
		this.bed = bed;
		this.student = studentEnrollment.getStudent();
		this.studentEnrollment = studentEnrollment;
		this.studentFeeAssignment = studentFeeAssignment;
		this.fromDate = fromDate;
		this.status = HostelStayStatus.ACTIVE;
		this.activeMarker = true;
	}

	void end(LocalDate toDate, String reason) {
		if (status != HostelStayStatus.ACTIVE) {
			throw new IllegalStateException("This hostel stay has already ended");
		}
		this.status = HostelStayStatus.ENDED;
		this.activeMarker = null;
		this.toDate = toDate;
		this.endReason = reason;
	}
}
