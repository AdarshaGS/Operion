package com.operion.examination;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant isolation comes from the entity's @TenantId filter, so every method here is organisation-scoped. */
public interface YearResultRepository extends JpaRepository<YearResult, Long> {

	List<YearResult> findBySectionIdAndAcademicYearId(Long sectionId, Long academicYearId);

	/** Year results of every section whose results are currently FINALISED for the year (used by the promotion preview). */
	@Query("SELECT r FROM YearResult r WHERE r.academicYearId = :academicYearId AND EXISTS ("
			+ "SELECT 1 FROM SectionResultLock l WHERE l.sectionId = r.sectionId AND l.academicYearId = r.academicYearId "
			+ "AND l.status = com.operion.examination.SectionResultLockStatus.FINALISED)")
	List<YearResult> findInFinalisedSections(@Param("academicYearId") Long academicYearId);

	/** The enrolments of one section in one academic year with the student fetched, so computing/finalising a section is
	 * one query instead of loading every year's enrolment and lazily resolving student and year per row. */
	@Query("SELECT e FROM StudentEnrollment e JOIN FETCH e.student WHERE e.section.id = :sectionId AND e.academicYear.id = :academicYearId")
	List<com.operion.student.StudentEnrollment> findEnrollmentsForSectionAndYear(@Param("sectionId") Long sectionId,
			@Param("academicYearId") Long academicYearId);
}
