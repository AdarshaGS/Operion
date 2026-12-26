package com.operion.hr;

import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import com.operion.organisation.AcademicYear;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One month's credit of a MONTHLY leave type for one staff member. The days are also added to their LeaveBalance; this row
 * records that the month is done. A month that added nothing because the maximum balance was reached is stored with 0 days.
 */
@Getter
@Entity
@Table(name = "leave_credits", uniqueConstraints = {
		@UniqueConstraint(name = "uq_leave_credits_staff_type_month", columnNames = { "staff_profile_id", "leave_type_id", "credit_month" }) })
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LeaveCredit extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "staff_profile_id")
	private StaffProfile staffProfile;

	@ManyToOne(optional = false)
	@JoinColumn(name = "leave_type_id")
	private LeaveType leaveType;

	@ManyToOne(optional = false)
	@JoinColumn(name = "academic_year_id")
	private AcademicYear academicYear;

	/** First day of the credited month. */
	@Column(name = "credit_month", nullable = false)
	private LocalDate creditMonth;

	@Column(nullable = false)
	private double days;

	public LeaveCredit(StaffProfile staffProfile, LeaveType leaveType, AcademicYear academicYear, LocalDate creditMonth, double days) {
		this.staffProfile = staffProfile;
		this.leaveType = leaveType;
		this.academicYear = academicYear;
		this.creditMonth = creditMonth;
		this.days = days;
	}
}
