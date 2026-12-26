package com.operion.finance;

import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FeeStructureRepository extends JpaRepository<FeeStructure, Long> {

	List<FeeStructure> findByFeeStructureGroupId(Long feeStructureGroupId);

	long countByFeeCategoryId(Long feeCategoryId);

	/** Row lock taken before a line is charged, so two simultaneous applies of the same fee cannot both charge a student. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select s from FeeStructure s where s.id = :id")
	Optional<FeeStructure> findByIdForUpdate(@Param("id") Long id);
}
