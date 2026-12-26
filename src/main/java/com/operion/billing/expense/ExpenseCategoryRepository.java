package com.operion.billing.expense;

import java.util.List;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface ExpenseCategoryRepository extends JpaRepository<ExpenseCategory, Long> {

	List<ExpenseCategory> findAllByOrderBySortOrderAscIdAsc();

	boolean existsByNameIgnoreCase(String name);

	boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
