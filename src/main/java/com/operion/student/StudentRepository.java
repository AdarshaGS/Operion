package com.operion.student;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudentRepository extends JpaRepository<Student, Long> {

	/** Campus visibility of student {@code s} for a campus-restricted caller (see CampusScope): visible when the campus
	 * of their current enrolment's section class is allowed; with no current enrolment, when they have no enrolment at
	 * all or any past enrolment at an allowed campus. */
	String VISIBLE_AT_CAMPUSES = "(EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.student = s AND e.current = true "
			+ "AND e.section.schoolClass.campus.id IN :campusIds) "
			+ "OR (NOT EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.student = s AND e.current = true) AND ("
			+ "NOT EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.student = s) "
			+ "OR EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.student = s AND e.section.schoolClass.campus.id IN :campusIds))))";

	/** {@code search} is a LikePattern: matched against the whole name (either way round), not each part on its own, so
	 * "Kiara Sharma" and "Sharma Kiara" both find the student; or against the admission number. */
	String MATCHES_SEARCH = "LOWER(CONCAT(p.firstName, ' ', COALESCE(p.lastName, ''))) LIKE :search ESCAPE '!' "
			+ "OR LOWER(CONCAT(COALESCE(p.lastName, ''), ' ', p.firstName)) LIKE :search ESCAPE '!' "
			+ "OR LOWER(s.admissionNumber) LIKE :search ESCAPE '!'";

	/** Row lock that serialises a student leaving against being given a service (a hostel bed) at the same moment. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT s FROM Student s WHERE s.id = :id")
	Optional<Student> findByIdForUpdate(@Param("id") Long id);

	Optional<Student> findByPersonId(Long personId);

	List<Student> findByPersonIdIn(Collection<Long> personIds);

	Optional<Student> findByAdmissionNumber(String admissionNumber);

	long countByStatus(StudentStatus status);

	List<Student> findByStatusIn(Collection<StudentStatus> statuses);

	/** Every filter is optional (null = "don't filter on this") - #245's search/filter
	 * list. Joins to the student's *current* enrollment/section only, so class/section
	 * filters mean "currently placed there", not "ever placed there". The campus filter
	 * is the campus of that current section's class, so with a campusId, students with no
	 * current enrollment drop out; with null every join stays LEFT and they are kept. */
	@Query(value = "SELECT DISTINCT s FROM Student s JOIN FETCH s.person p "
			+ "LEFT JOIN StudentEnrollment se ON se.student = s AND se.current = true "
			+ "LEFT JOIN se.section sec "
			+ "LEFT JOIN sec.schoolClass sc "
			+ "WHERE (:search IS NULL OR " + MATCHES_SEARCH + ") "
			+ "AND (:status IS NULL OR s.status = :status) "
			+ "AND (:schoolClassId IS NULL OR sec.schoolClass.id = :schoolClassId) "
			+ "AND (:sectionId IS NULL OR sec.id = :sectionId) "
			+ "AND (:campusId IS NULL OR sc.campus.id = :campusId) "
			+ "AND (:admissionDateFrom IS NULL OR s.admissionDate >= :admissionDateFrom) "
			+ "AND (:admissionDateTo IS NULL OR s.admissionDate <= :admissionDateTo) "
			+ "AND (:unrestricted = true OR " + VISIBLE_AT_CAMPUSES + ")",
			countQuery = "SELECT COUNT(DISTINCT s) FROM Student s JOIN s.person p "
					+ "LEFT JOIN StudentEnrollment se ON se.student = s AND se.current = true "
					+ "LEFT JOIN se.section sec "
					+ "LEFT JOIN sec.schoolClass sc "
					+ "WHERE (:search IS NULL OR " + MATCHES_SEARCH + ") "
					+ "AND (:status IS NULL OR s.status = :status) "
					+ "AND (:schoolClassId IS NULL OR sec.schoolClass.id = :schoolClassId) "
					+ "AND (:sectionId IS NULL OR sec.id = :sectionId) "
					+ "AND (:campusId IS NULL OR sc.campus.id = :campusId) "
					+ "AND (:admissionDateFrom IS NULL OR s.admissionDate >= :admissionDateFrom) "
					+ "AND (:admissionDateTo IS NULL OR s.admissionDate <= :admissionDateTo) "
			+ "AND (:unrestricted = true OR " + VISIBLE_AT_CAMPUSES + ")")
	Page<Student> search(@Param("search") String search, @Param("status") StudentStatus status,
			@Param("schoolClassId") Long schoolClassId, @Param("sectionId") Long sectionId,
			@Param("campusId") Long campusId, @Param("admissionDateFrom") LocalDate admissionDateFrom, @Param("admissionDateTo") LocalDate admissionDateTo,
			@Param("unrestricted") boolean unrestricted, @Param("campusIds") Collection<Long> campusIds, Pageable pageable);

	/** The pre-campus signature: no campus filter (campusId = null). */
	default Page<Student> search(String search, StudentStatus status, Long schoolClassId, Long sectionId,
			LocalDate admissionDateFrom, LocalDate admissionDateTo, Pageable pageable) {
		return search(search, status, schoolClassId, sectionId, null, admissionDateFrom, admissionDateTo, pageable);
	}

	/** The unrestricted signature: a campus filter chosen by the user, but no campus limit on the caller. */
	default Page<Student> search(String search, StudentStatus status, Long schoolClassId, Long sectionId, Long campusId,
			LocalDate admissionDateFrom, LocalDate admissionDateTo, Pageable pageable) {
		return search(search, status, schoolClassId, sectionId, campusId, admissionDateFrom, admissionDateTo, true,
				List.of(-1L), pageable);
	}

	@Query("SELECT CASE WHEN COUNT(s) > 0 THEN true ELSE false END FROM Student s WHERE s.id = :studentId AND "
			+ VISIBLE_AT_CAMPUSES)
	boolean existsVisible(@Param("studentId") Long studentId, @Param("campusIds") Collection<Long> campusIds);

	/** findAll() for a campus-restricted caller. */
	@Query("SELECT s FROM Student s WHERE " + VISIBLE_AT_CAMPUSES)
	List<Student> findAllVisible(@Param("campusIds") Collection<Long> campusIds);
}
