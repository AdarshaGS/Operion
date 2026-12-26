package com.operion.payroll;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Tenant-scoped by the entity's @TenantId filter. */
public interface TdsSlabRepository extends JpaRepository<TdsSlab, Long> {

	boolean existsByFinancialYearStart(LocalDate financialYearStart);

	/** The latest financial year on or before {@code financialYearStart} that has slabs for the regime, or null. */
	@Query("select max(s.financialYearStart) from TdsSlab s where s.regime = :regime and s.financialYearStart <= :financialYearStart")
	LocalDate latestFinancialYear(String regime, LocalDate financialYearStart);

	List<TdsSlab> findByFinancialYearStartAndRegimeOrderByMinIncomeAsc(LocalDate financialYearStart, String regime);

	void deleteByFinancialYearStartAndRegime(LocalDate financialYearStart, String regime);
}
