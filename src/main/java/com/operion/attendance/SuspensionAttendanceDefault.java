package com.operion.attendance;

import com.operion.student.StudentSuspension;
import com.operion.student.StudentSuspensionKind;

/**
 * The suggested register mark for a student on a suspension / long-leave day: LONG_LEAVE
 * is LEAVE, SUSPENSION is an excused ABSENT. Suspension days stay working days; teachers
 * can override the suggestion and the monthly summary formula is unchanged.
 */
public record SuspensionAttendanceDefault(AttendanceStatus status, boolean excused, String remarks) {

	public static SuspensionAttendanceDefault of(StudentSuspension suspension) {
		if (suspension.getKind() == StudentSuspensionKind.LONG_LEAVE) {
			return new SuspensionAttendanceDefault(AttendanceStatus.LEAVE, true, "On long leave");
		}
		return new SuspensionAttendanceDefault(AttendanceStatus.ABSENT, true, "Excused - suspended");
	}
}
