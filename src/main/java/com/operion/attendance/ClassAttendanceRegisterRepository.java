package com.operion.attendance;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ClassAttendanceRegisterRepository extends JpaRepository<ClassAttendanceRegister, Long> {

	Optional<ClassAttendanceRegister> findBySectionIdAndAttendanceDate(Long sectionId, LocalDate attendanceDate);

	List<ClassAttendanceRegister> findByAttendanceDateBetween(LocalDate from, LocalDate to);

	/** Attendance overview - (section id, register status) for every register opened on a day. */
	@Query("SELECT r.section.id, r.registerStatus FROM ClassAttendanceRegister r WHERE r.attendanceDate = :date "
			+ "AND (:campusId IS NULL OR r.section.schoolClass.campus.id = :campusId) "
			+ "AND (:academicYearId IS NULL OR r.section.schoolClass.academicYear.id = :academicYearId)")
	List<Object[]> findSectionStatusesOn(@Param("date") LocalDate date, @Param("campusId") Long campusId,
			@Param("academicYearId") Long academicYearId);

	/** Bulk lock - every register of a day in the given status, optionally narrowed to one campus and/or academic year. */
	@Query("SELECT r FROM ClassAttendanceRegister r WHERE r.attendanceDate = :date AND r.registerStatus = :status "
			+ "AND (:campusId IS NULL OR r.section.schoolClass.campus.id = :campusId) "
			+ "AND (:academicYearId IS NULL OR r.section.schoolClass.academicYear.id = :academicYearId)")
	List<ClassAttendanceRegister> findByDateAndStatusInScope(@Param("date") LocalDate date,
			@Param("status") ClassAttendanceRegisterStatus status, @Param("campusId") Long campusId,
			@Param("academicYearId") Long academicYearId);
}
