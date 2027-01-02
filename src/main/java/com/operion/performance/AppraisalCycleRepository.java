package com.operion.performance;

import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AppraisalCycleRepository extends JpaRepository<AppraisalCycle, Long> {

	List<AppraisalCycle> findAllByOrderByStartDateDescIdDesc();

	boolean existsByNameIgnoreCase(String name);

	List<AppraisalCycle> findByStatus(AppraisalCycleStatus status);

	/** Row-locked read, so a rating or goal edit cannot land while the cycle is being closed and its results frozen. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT c FROM AppraisalCycle c WHERE c.id = :id")
	Optional<AppraisalCycle> findWithLockById(@Param("id") Long id);
}
