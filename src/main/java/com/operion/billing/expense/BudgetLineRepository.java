package com.operion.billing.expense;

import java.util.List;
import java.util.Optional;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface BudgetLineRepository extends JpaRepository<BudgetLine, Long> {

	List<BudgetLine> findByFinancialYear(String financialYear);

	Optional<BudgetLine> findByFinancialYearAndCategoryId(String financialYear, Long categoryId);

	boolean existsByFinancialYear(String financialYear);
}
