package com.operion.hr;

import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import com.operion.identity.Person;
import com.operion.organisation.Campus;
import com.operion.organisation.Department;
import com.operion.organisation.Designation;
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

/**
 * The staff-specific extension of Person - FKs directly to Person, not through
 * OrganisationMembership, same "role-specific profile FKs to Person" pattern as
 * Student/Guardian. campus is nullable - org-wide staff (e.g. IT admin across
 * campuses) vs. single-campus teachers, same nullability convention as
 * OrganisationMembership.campus. ON_LEAVE is derived automatically by
 * StaffLeaveStatusScheduler from approved leave requests, never set here directly.
 * campus/department/designation are a denormalized "current" snapshot - the insert-only
 * trail of changes to them lives in StaffAssignment, same split as
 * StudentEnrollment/TeacherAssignment being their own history but StaffProfile keeping
 * cheap current-state columns for its many existing readers.
 */
@Getter
@Entity
@Table(name = "staff_profiles")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StaffProfile extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "person_id")
	private Person person;

	/** Nullable - null means org-wide, not a single campus. */
	@ManyToOne
	@JoinColumn(name = "campus_id")
	private Campus campus;

	@Column(name = "employee_code", nullable = false)
	private String employeeCode;

	@ManyToOne(optional = false)
	@JoinColumn(name = "designation_id")
	private Designation designation;

	/** Nullable - org-wide staff without a department assignment. */
	@ManyToOne
	@JoinColumn(name = "department_id")
	private Department department;

	/** Nullable - who this staff member reports to; self-referencing, no cycle enforcement. */
	@ManyToOne
	@JoinColumn(name = "reporting_manager_id")
	private StaffProfile reportingManager;

	@Column(name = "date_of_joining", nullable = false)
	private LocalDate dateOfJoining;

	/** Nullable - set when an exit is recorded (the last working day); drives payroll proration. */
	@Column(name = "date_of_leaving")
	private LocalDate dateOfLeaving;

	@Enumerated(EnumType.STRING)
	@Column(name = "employment_type", nullable = false, length = 20)
	private EmploymentType employmentType;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private StaffProfileStatus status;

	public StaffProfile(Person person, Campus campus, String employeeCode, Designation designation, Department department,
			LocalDate dateOfJoining, EmploymentType employmentType) {
		this.person = person;
		this.campus = campus;
		this.employeeCode = employeeCode;
		this.designation = designation;
		this.department = department;
		this.dateOfJoining = dateOfJoining;
		this.employmentType = employmentType;
		this.status = StaffProfileStatus.ACTIVE;
	}

	public void changeStatus(StaffProfileStatus status) {
		this.status = status;
	}

	/** RESIGNED/TERMINATED always come with the date the person left. */
	public void markLeft(StaffProfileStatus status, LocalDate dateOfLeaving) {
		if (dateOfLeaving == null) {
			throw new com.operion.common.InvalidRequestException("A date of leaving is required to set status " + status);
		}
		this.status = status;
		this.dateOfLeaving = dateOfLeaving;
	}

	public void setReportingManager(StaffProfile reportingManager) {
		this.reportingManager = reportingManager;
	}

	/** Updates the current-state snapshot - callers (HrService.transfer) are responsible
	 * for recording the corresponding StaffAssignment history row. */
	public void transfer(Campus campus, Department department, Designation designation) {
		this.campus = campus;
		this.department = department;
		this.designation = designation;
	}

	/** Corrects the job details that are not part of a transfer; the caller (HrService.updateJobDetails) owns the rules. */
	public void updateJobDetails(String employeeCode, EmploymentType employmentType, LocalDate dateOfJoining, StaffProfile reportingManager) {
		this.employeeCode = employeeCode;
		this.employmentType = employmentType;
		this.dateOfJoining = dateOfJoining;
		this.reportingManager = reportingManager;
	}
}
