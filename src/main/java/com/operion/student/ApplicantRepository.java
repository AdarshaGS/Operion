package com.operion.student;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ApplicantRepository extends JpaRepository<Applicant, Long> {

	Page<Applicant> findByStatus(ApplicantStatus status, Pageable pageable);

	/** The applicant row a student was admitted from (tenant-filtered like every query). */
	java.util.Optional<Applicant> findFirstByPersonIdAndStatusOrderByIdDesc(Long personId, ApplicantStatus status);

	boolean existsByPersonIdAndStatusIn(Long personId, java.util.Collection<ApplicantStatus> statuses);

	long countByStatus(ApplicantStatus status);

	/** One grouped query for every status count (tenant-filtered by the entity filter). */
	@Query("select a.status, count(a) from Applicant a group by a.status")
	java.util.List<Object[]> countGroupedByStatus();

	/** Row-locks the applicant (tenant-filtered by @TenantId) so two stage moves cannot interleave. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select a from Applicant a where a.id = :id")
	java.util.Optional<Applicant> findByIdForUpdate(@Param("id") Long id);

	@Query("select a from Applicant a where a.status in :statuses and a.nextFollowUpDate is not null "
			+ "and a.nextFollowUpDate <= :asOf and (:ownerId is null or a.followUpOwnerId = :ownerId) "
			+ "order by a.nextFollowUpDate asc, a.id asc")
	java.util.List<Applicant> findDueFollowUps(@Param("statuses") java.util.Collection<ApplicantStatus> statuses,
			@Param("asOf") java.time.LocalDate asOf, @Param("ownerId") Long ownerId);

	/**
	 * Row-locks the WAITLISTED queue for one (grade, effective year) in position order. 0 stands for "no grade" and
	 * "no year"; {@code currentYearId} is what a null target year resolves to.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select a from Applicant a where a.status = com.operion.student.ApplicantStatus.WAITLISTED "
			+ "and coalesce(a.desiredGrade.id, 0L) = :gradeId "
			+ "and coalesce(a.targetAcademicYearId, :currentYearId) = :yearId "
			+ "order by a.waitlistPosition asc, a.id asc")
	java.util.List<Applicant> findWaitlistForUpdate(@Param("gradeId") long gradeId, @Param("yearId") long yearId,
			@Param("currentYearId") long currentYearId);

	@Query("select a from Applicant a where a.status = com.operion.student.ApplicantStatus.WAITLISTED "
			+ "and coalesce(a.desiredGrade.id, 0L) = :gradeId "
			+ "and coalesce(a.targetAcademicYearId, :currentYearId) = :yearId "
			+ "order by a.waitlistPosition asc, a.id asc")
	java.util.List<Applicant> findWaitlist(@Param("gradeId") long gradeId, @Param("yearId") long yearId,
			@Param("currentYearId") long currentYearId);
}
