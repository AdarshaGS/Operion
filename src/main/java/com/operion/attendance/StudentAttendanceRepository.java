package com.operion.attendance;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudentAttendanceRepository extends JpaRepository<StudentAttendance, Long> {

	Optional<StudentAttendance> findByStudentEnrollmentIdAndAttendanceDate(Long studentEnrollmentId, LocalDate attendanceDate);

	List<StudentAttendance> findBySectionIdAndAttendanceDate(Long sectionId, LocalDate attendanceDate);

	List<StudentAttendance> findByStudentEnrollmentIdAndAttendanceDateBetween(
			Long studentEnrollmentId, LocalDate fromDate, LocalDate toDate);

	long countByAttendanceDate(LocalDate attendanceDate);

	/** "Has any attendance ever been marked" as a LIMIT 1 probe - student_attendance is the
	 * largest table in the app, so the dashboard setup checklist must not COUNT(*) it. */
	boolean existsByIdNotNull();

	/** Feeds the dashboard attendance trend - one row per (day, status) with its count, so the
	 * caller can derive each day's present-rate without loading individual records. */
	@Query("SELECT a.attendanceDate, a.attendanceStatus, COUNT(a) FROM StudentAttendance a "
			+ "WHERE a.attendanceDate >= :fromDate AND a.attendanceDate <= :toDate "
			+ "GROUP BY a.attendanceDate, a.attendanceStatus")
	List<Object[]> countByDateAndStatusBetween(@Param("fromDate") LocalDate fromDate, @Param("toDate") LocalDate toDate);

	long countByAttendanceDateAndAttendanceStatus(LocalDate attendanceDate, AttendanceStatus attendanceStatus);

	/** Attendance overview - one row per (section, status) for a day: (section id, status, count, latest mark time). */
	@Query("SELECT a.section.id, a.attendanceStatus, COUNT(a), MAX(a.createdAt) FROM StudentAttendance a "
			+ "WHERE a.attendanceDate = :date "
			+ "AND (:campusId IS NULL OR a.section.schoolClass.campus.id = :campusId) "
			+ "AND (:academicYearId IS NULL OR a.section.schoolClass.academicYear.id = :academicYearId) "
			+ "GROUP BY a.section.id, a.attendanceStatus")
	List<Object[]> countBySectionAndStatusOn(@Param("date") LocalDate date, @Param("campusId") Long campusId,
			@Param("academicYearId") Long academicYearId);
}
