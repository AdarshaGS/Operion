package com.operion.hostel.api;

import java.time.LocalDate;

import com.operion.academic.SchoolClass;
import com.operion.finance.FeeStructure;
import com.operion.hostel.HostelRoom;
import com.operion.hostel.HostelStay;
import com.operion.student.StudentEnrollment;

public record HostelStayResponse(Long id, Long hostelId, String hostelName, String roomNumber, Long bedId, String bedLabel,
		Long studentId, String studentName, String className, String sectionName, LocalDate fromDate, LocalDate toDate, String status,
		String endReason, Long feeStructureId, String feeName) {

	static HostelStayResponse from(HostelStay stay) {
		return from(stay, stay.getStudentEnrollment());
	}

	/** enrollment decides the class shown: today's for a resident, the one at the time for history. */
	static HostelStayResponse from(HostelStay stay, StudentEnrollment enrollment) {
		HostelRoom room = stay.getBed().getRoom();
		SchoolClass schoolClass = enrollment.getSection().getSchoolClass();
		FeeStructure fee = stay.getStudentFeeAssignment() == null ? null : stay.getStudentFeeAssignment().getFeeStructure();
		return new HostelStayResponse(stay.getId(), room.getHostel().getId(), room.getHostel().getName(), room.getRoomNumber(),
				stay.getBed().getId(), stay.getBed().getLabel(), stay.getStudent().getId(), HostelNames.of(stay.getStudent().getPerson()),
				schoolClass.label(),
				enrollment.getSection().getName(), stay.getFromDate(), stay.getToDate(), stay.getStatus().name(),
				stay.getEndReason(), fee == null ? null : fee.getId(), fee == null ? null : fee.getFeeCategory().getName());
	}
}
