package com.operion.payroll;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SalaryStructureRepository extends JpaRepository<SalaryStructure, Long> {

	List<SalaryStructure> findByStaffProfileIdOrderByEffectiveFromDesc(Long staffProfileId);

	List<SalaryStructure> findByArrearsSettledRunId(Long runId);

	/** Every structure whose arrears some run has paid (tenant-scoped like every query on this entity). */
	List<SalaryStructure> findByArrearsSettledRunIdIsNotNull();

	/** Row-locks the given structures so two approvals cannot both pay the same arrears. Always read inside a transaction. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select s from SalaryStructure s where s.id in :ids order by s.id")
	List<SalaryStructure> findAllByIdForUpdate(@Param("ids") Collection<Long> ids);

	/** Structures that asked for arrears (paid or not), oldest effective date first. */
	List<SalaryStructure> findByStaffProfileIdAndArrearsFromMonthIsNotNullOrderByEffectiveFromAsc(Long staffProfileId);

	Optional<SalaryStructure> findFirstByStaffProfileIdOrderByEffectiveFromDesc(Long staffProfileId);

	Optional<SalaryStructure> findFirstByStaffProfileIdAndEffectiveFromLessThanEqualOrderByEffectiveFromDesc(
			Long staffProfileId, LocalDate date);

	/** Ids of staff with a structure taking effect on or before the date (tenant-scoped): one query instead of one per staff. */
	@Query("select distinct s.staffProfile.id from SalaryStructure s where s.effectiveFrom <= :date")
	List<Long> findStaffIdsWithStructureEffectiveBy(@Param("date") LocalDate date);

	/** Ids of staff with any structure at all (tenant-scoped). */
	@Query("select distinct s.staffProfile.id from SalaryStructure s")
	List<Long> findStaffIdsWithAnyStructure();

	/** The latest structure of each of these staff members (the one with the newest effective date), in one query. */
	@Query("""
			select s from SalaryStructure s join fetch s.staffProfile
			where s.staffProfile.id in :staffIds
			and s.effectiveFrom = (select max(x.effectiveFrom) from SalaryStructure x where x.staffProfile.id = s.staffProfile.id)""")
	List<SalaryStructure> findLatestForStaff(@Param("staffIds") Collection<Long> staffIds);
}
