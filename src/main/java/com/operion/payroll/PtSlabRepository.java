package com.operion.payroll;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Tenant-scoped by the entity's @TenantId filter. */
public interface PtSlabRepository extends JpaRepository<PtSlab, Long> {

	boolean existsByState(String state);

	List<PtSlab> findByStateAndEffectiveFromOrderByMinGrossAsc(String state, LocalDate effectiveFrom);

	@Query("select max(s.effectiveFrom) from PtSlab s where s.state = :state and s.effectiveFrom <= :date")
	LocalDate latestEffectiveFrom(String state, LocalDate date);

	void deleteByStateAndEffectiveFrom(String state, LocalDate effectiveFrom);
}
