package com.operion.billing.expense;

import java.time.LocalDate;
import java.util.List;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

@PlatformPlane
public interface ExpenseRepository extends JpaRepository<Expense, Long> {

	/** Inclusive on both dates. */
	List<Expense> findByExpenseDateBetweenOrderByExpenseDateDesc(LocalDate from, LocalDate to);

	boolean existsBySeriesId(Long seriesId);

	/** The most recent expense (latest date, then highest id) of every monthly series. */
	@Query("""
			select e from Expense e where e.seriesId is not null
			and e.expenseDate = (select max(x.expenseDate) from Expense x where x.seriesId = e.seriesId)
			and e.id = (select max(y.id) from Expense y where y.seriesId = e.seriesId and y.expenseDate = e.expenseDate)
			order by e.seriesId""")
	List<Expense> findLatestPerSeries();
}
