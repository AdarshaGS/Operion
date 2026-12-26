package com.operion.student;

import java.time.LocalDate;
import java.util.List;

import com.operion.academic.Section;
import com.operion.organisation.AcademicYear;

/**
 * Enrols a student the way the admissions flow needs: placement plus, when the organisation has the
 * admission-fee workflow on, the admission fees assigned and invoiced in the same transaction. A port in
 * the student package, implemented by finance, so student code never depends on finance. Bulk and
 * year-end paths (CSV import, promotion) place the student through {@link StudentService} and then call
 * {@link #applyClassFees}, which only assigns the class fees: no admission invoice, no clearance change.
 */
public interface AdmissionEnrollmentPort {

	StudentEnrollment enroll(Student student, AcademicYear academicYear, Section section, Integer rollNumber, LocalDate enrolledDate);

	/**
	 * Assigns the class's required (non-transport) fee structures to an enrolment that was placed without
	 * the admission workflow. Idempotent; a no-op when the FEES module is off; never fails a bulk run.
	 */
	void applyClassFees(StudentEnrollment enrollment);

	/** Names of the fee categories actively assigned to the enrolment, for showing what admission applied. */
	default List<String> appliedFeeNames(StudentEnrollment enrollment) {
		return List.of();
	}
}
