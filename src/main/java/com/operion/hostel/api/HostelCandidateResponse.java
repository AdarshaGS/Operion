package com.operion.hostel.api;

import com.operion.hostel.HostelStayService;
import com.operion.student.StudentEnrollment;

/** A student who can be given a bed. genderRecorded is false when the caller must confirm the hostel is right for them. */
public record HostelCandidateResponse(Long studentId, String studentName, String admissionNumber, Long academicYearId,
		Long schoolClassId, String className, String sectionName, boolean genderRecorded) {

	static HostelCandidateResponse from(StudentEnrollment enrollment) {
		return new HostelCandidateResponse(enrollment.getStudent().getId(), HostelNames.of(enrollment.getStudent().getPerson()),
				enrollment.getStudent().getAdmissionNumber(), enrollment.getSection().getSchoolClass().getAcademicYear().getId(),
				enrollment.getSection().getSchoolClass().getId(), enrollment.getSection().getSchoolClass().label(),
				enrollment.getSection().getName(), HostelStayService.isGenderRecorded(enrollment.getStudent()));
	}
}
