package com.operion.academic;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AcademicTermRepository extends JpaRepository<AcademicTerm, Long> {

	List<AcademicTerm> findByAcademicYearIdOrderBySequenceNo(Long academicYearId);

	boolean existsByAcademicYearIdAndSequenceNoAndIdNot(Long academicYearId, int sequenceNo, Long id);

	boolean existsByAcademicYearIdAndNameIgnoreCaseAndIdNot(Long academicYearId, String name, Long id);

	/** Read-only cross-module lookup: how many exams point at this term (examination depends on academic, not the reverse). */
	@Query("select count(e) from Exam e where e.term.id = :termId")
	long examCount(@Param("termId") Long termId);
}
