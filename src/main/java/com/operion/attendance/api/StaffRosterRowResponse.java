package com.operion.attendance.api;

/** One teaching staff member on the attendance roster; attendance is null until marked for the day. */
public record StaffRosterRowResponse(Long personId, String name, String employeeCode, String designation,
		StaffAttendanceResponse attendance) {
}
