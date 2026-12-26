package com.operion.attendance;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StaffAttendanceRepository extends JpaRepository<StaffAttendance, Long> {

	Optional<StaffAttendance> findByPersonIdAndAttendanceDate(Long personId, LocalDate attendanceDate);

	/** One person's attendance rows in a date range (payroll loss-of-pay lookup). */
	List<StaffAttendance> findByPersonIdAndAttendanceDateBetween(Long personId, LocalDate from, LocalDate to);

	List<StaffAttendance> findByCampusIdAndAttendanceDate(Long campusId, LocalDate attendanceDate);

	List<StaffAttendance> findByAttendanceDate(LocalDate attendanceDate);

	List<StaffAttendance> findByAttendanceDateBetween(LocalDate from, LocalDate to);

	/** Attendance overview - staff attendance rows for one day, by status. */
	long countByAttendanceDateAndAttendanceStatus(LocalDate date, AttendanceStatus attendanceStatus);

	long countByAttendanceDate(LocalDate date);
}
