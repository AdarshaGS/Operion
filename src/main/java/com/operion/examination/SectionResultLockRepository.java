package com.operion.examination;

import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant isolation comes from the entity's @TenantId filter, so every method here is organisation-scoped. */
public interface SectionResultLockRepository extends JpaRepository<SectionResultLock, Long> {

	Optional<SectionResultLock> findBySectionIdAndAcademicYearId(Long sectionId, Long academicYearId);

	boolean existsBySectionIdAndAcademicYearIdAndStatus(Long sectionId, Long academicYearId, SectionResultLockStatus status);

	/** Row lock taken by finalise so two concurrent finalise calls for one section serialise (the second then sees FINALISED). */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT l FROM SectionResultLock l WHERE l.sectionId = :sectionId AND l.academicYearId = :academicYearId")
	Optional<SectionResultLock> findForUpdate(@Param("sectionId") Long sectionId, @Param("academicYearId") Long academicYearId);
}
