package com.operion.search;

import java.util.Collection;
import java.util.List;

import com.operion.academic.SchoolClass;
import com.operion.academic.Section;
import com.operion.hr.StaffProfile;
import com.operion.parent.StudentGuardian;
import com.operion.student.Student;
import com.operion.student.StudentRepository;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/**
 * Read-only queries behind the top-bar search. Every root entity is a TenantScopedEntity, so Hibernate's tenant filter
 * limits each query to the caller's organisation. {@code contains}/{@code prefix} are lower-case LIKE patterns with
 * wildcards escaped by '!'; {@code unrestricted}/{@code campusIds} come from CampusScope.
 */
public interface GlobalSearchRepository extends Repository<Student, Long> {

	/** The whole name, either way round: "Kiara Sharma" and "Sharma Kiara". */
	String NAME_MATCHES = "LOWER(CONCAT(p.firstName, ' ', COALESCE(p.lastName, ''))) LIKE :contains ESCAPE '!'"
			+ " OR LOWER(CONCAT(COALESCE(p.lastName, ''), ' ', p.firstName)) LIKE :contains ESCAPE '!'";

	/** Name matches at the start of the first or last name come before matches in the middle. */
	String NAME_ORDER = " ORDER BY CASE WHEN LOWER(p.firstName) LIKE :prefix ESCAPE '!' OR LOWER(p.lastName) LIKE :prefix ESCAPE '!' "
			+ "THEN 0 ELSE 1 END, p.firstName, p.lastName, ";

	String CURRENT_STUDENT = "s.status IN (com.operion.student.StudentStatus.ADMITTED, com.operion.student.StudentStatus.ACTIVE)";

	/** Class label and section name with spaces and hyphens removed, so "5A", "5 A" and "5-A" all find Grade 5 A. */
	String CLASS_LABEL = "LOWER(REPLACE(REPLACE(COALESCE(NULLIF(c.displayName, ''), g.name), ' ', ''), '-', ''))";
	String SECTION_LABEL = "LOWER(REPLACE(REPLACE(CONCAT(COALESCE(NULLIF(c.displayName, ''), g.name), x.name), ' ', ''), '-', ''))";

	@Query("SELECT s FROM Student s JOIN FETCH s.person p WHERE " + CURRENT_STUDENT
			+ " AND (" + NAME_MATCHES + " OR LOWER(s.admissionNumber) LIKE :contains ESCAPE '!'"
			+ " OR LOWER(s.studentId) LIKE :contains ESCAPE '!')"
			+ " AND (:unrestricted = true OR " + StudentRepository.VISIBLE_AT_CAMPUSES + ")" + NAME_ORDER + "s.id")
	List<Student> students(@Param("contains") String contains, @Param("prefix") String prefix,
			@Param("unrestricted") boolean unrestricted, @Param("campusIds") Collection<Long> campusIds, Pageable limit);

	/** One row per child. {@code phone} is a digits-only LIKE pattern, or null when the query is not a phone number. */
	@Query("SELECT l FROM StudentGuardian l JOIN FETCH l.student s JOIN FETCH s.person JOIN FETCH l.guardian gu JOIN FETCH gu.person p"
			+ " WHERE l.status = com.operion.parent.StudentGuardianStatus.ACTIVE AND " + CURRENT_STUDENT
			+ " AND (" + NAME_MATCHES + ""
			+ " OR (:phone IS NOT NULL AND REPLACE(REPLACE(p.phone, ' ', ''), '-', '') LIKE :phone))"
			+ " AND (:unrestricted = true OR " + StudentRepository.VISIBLE_AT_CAMPUSES + ")" + NAME_ORDER + "l.id")
	List<StudentGuardian> guardians(@Param("contains") String contains, @Param("prefix") String prefix,
			@Param("phone") String phone, @Param("unrestricted") boolean unrestricted,
			@Param("campusIds") Collection<Long> campusIds, Pageable limit);

	@Query("SELECT t FROM StaffProfile t JOIN FETCH t.person p JOIN FETCH t.designation LEFT JOIN FETCH t.campus c"
			+ " WHERE t.status IN (com.operion.hr.StaffProfileStatus.ACTIVE, com.operion.hr.StaffProfileStatus.ON_LEAVE)"
			+ " AND (" + NAME_MATCHES + " OR LOWER(t.employeeCode) LIKE :contains ESCAPE '!')"
			+ " AND (:unrestricted = true OR c.id IS NULL OR c.id IN :campusIds)" + NAME_ORDER + "t.id")
	List<StaffProfile> staff(@Param("contains") String contains, @Param("prefix") String prefix,
			@Param("unrestricted") boolean unrestricted, @Param("campusIds") Collection<Long> campusIds, Pageable limit);

	@Query("SELECT c FROM SchoolClass c JOIN FETCH c.gradeLevel g JOIN FETCH c.campus k"
			+ " WHERE c.status = com.operion.academic.SchoolClassStatus.ACTIVE AND c.academicYear.id = :academicYearId"
			+ " AND " + CLASS_LABEL + " LIKE :contains ESCAPE '!'"
			+ " AND (:unrestricted = true OR k.id IN :campusIds) ORDER BY g.sequenceOrder, k.name, c.id")
	List<SchoolClass> classes(@Param("contains") String contains, @Param("academicYearId") Long academicYearId,
			@Param("unrestricted") boolean unrestricted, @Param("campusIds") Collection<Long> campusIds, Pageable limit);

	@Query("SELECT x FROM Section x JOIN FETCH x.schoolClass c JOIN FETCH c.gradeLevel g JOIN FETCH c.campus k"
			+ " WHERE x.status = com.operion.academic.SectionStatus.ACTIVE"
			+ " AND c.status = com.operion.academic.SchoolClassStatus.ACTIVE AND c.academicYear.id = :academicYearId"
			+ " AND " + SECTION_LABEL + " LIKE :contains ESCAPE '!'"
			+ " AND (:unrestricted = true OR k.id IN :campusIds) ORDER BY g.sequenceOrder, x.name, k.name, x.id")
	List<Section> sections(@Param("contains") String contains, @Param("academicYearId") Long academicYearId,
			@Param("unrestricted") boolean unrestricted, @Param("campusIds") Collection<Long> campusIds, Pageable limit);
}
