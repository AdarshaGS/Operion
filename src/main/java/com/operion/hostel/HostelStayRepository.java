package com.operion.hostel;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import com.operion.student.StudentEnrollment;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HostelStayRepository extends JpaRepository<HostelStay, Long> {

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT s FROM HostelStay s WHERE s.id = :id")
	Optional<HostelStay> findByIdForUpdate(@Param("id") Long id);

	/** The id only, so nothing is loaded before the locks are taken. */
	@Query("SELECT s.student.id FROM HostelStay s WHERE s.id = :id")
	Optional<Long> findStudentId(@Param("id") Long id);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT s FROM HostelStay s WHERE s.student.id = :studentId AND s.status = com.operion.hostel.HostelStayStatus.ACTIVE")
	Optional<HostelStay> findActiveByStudentForUpdate(@Param("studentId") Long studentId);

	boolean existsByBedIdAndStatus(Long bedId, HostelStayStatus status);

	boolean existsByStudentIdAndStatus(Long studentId, HostelStayStatus status);

	boolean existsByBedRoomIdAndStatus(Long roomId, HostelStayStatus status);

	boolean existsByBedRoomHostelIdAndStatus(Long hostelId, HostelStayStatus status);

	/** A new stay may start on the day the last one ended, but not before it. */
	@Query("SELECT MAX(s.toDate) FROM HostelStay s WHERE s.bed.id = :bedId")
	LocalDate lastDayOfBed(@Param("bedId") Long bedId);

	@Query("SELECT MAX(s.toDate) FROM HostelStay s WHERE s.student.id = :studentId")
	LocalDate lastDayOfStudent(@Param("studentId") Long studentId);

	@Query("""
			SELECT s FROM HostelStay s JOIN FETCH s.bed b JOIN FETCH b.room r JOIN FETCH r.hostel
			JOIN FETCH s.student st JOIN FETCH st.person JOIN FETCH s.studentEnrollment e JOIN FETCH e.section c JOIN FETCH c.schoolClass
			WHERE r.hostel.id = :hostelId AND s.status = com.operion.hostel.HostelStayStatus.ACTIVE
			ORDER BY st.person.firstName, st.person.lastName, s.id
			""")
	List<HostelStay> findResidents(@Param("hostelId") Long hostelId);

	@Query("""
			SELECT s FROM HostelStay s JOIN FETCH s.bed b JOIN FETCH b.room r JOIN FETCH r.hostel
			JOIN FETCH s.student st JOIN FETCH st.person JOIN FETCH s.studentEnrollment e JOIN FETCH e.section c JOIN FETCH c.schoolClass
			WHERE st.id = :studentId
			ORDER BY s.fromDate DESC, s.id DESC
			""")
	List<HostelStay> findHistory(@Param("studentId") Long studentId);

	/** Current enrollments of the campus's active students who have no hostel bed. */
	@Query("""
			SELECT e FROM StudentEnrollment e JOIN FETCH e.student st JOIN FETCH st.person p
			JOIN FETCH e.section c JOIN FETCH c.schoolClass sc JOIN FETCH sc.gradeLevel
			WHERE e.current = true AND st.status = com.operion.student.StudentStatus.ACTIVE AND sc.campus.id = :campusId
			  AND NOT EXISTS (SELECT 1 FROM HostelStay s WHERE s.student.id = st.id AND s.status = com.operion.hostel.HostelStayStatus.ACTIVE)
			ORDER BY p.firstName, p.lastName, st.id
			""")
	List<StudentEnrollment> findStudentsWithoutBed(@Param("campusId") Long campusId);

	/** [hostel id, students staying]. */
	@Query("""
			SELECT s.bed.room.hostel.id, COUNT(s) FROM HostelStay s
			WHERE s.bed.room.hostel.id IN :hostelIds AND s.status = com.operion.hostel.HostelStayStatus.ACTIVE
			GROUP BY s.bed.room.hostel.id
			""")
	List<Object[]> countResidentsByHostel(@Param("hostelIds") Collection<Long> hostelIds);
}
