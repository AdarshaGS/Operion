package com.operion.payroll;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppraisalRaiseRepository extends JpaRepository<AppraisalRaise, Long> {

	Optional<AppraisalRaise> findByCycleIdAndPersonId(Long cycleId, Long personId);

	/** Every raise confirmed from a cycle (tenant-scoped): one query for a whole candidate list. */
	List<AppraisalRaise> findByCycleId(Long cycleId);

	/** The raises of these people in the cycle, in one query. */
	List<AppraisalRaise> findByCycleIdAndPersonIdIn(Long cycleId, Collection<Long> personIds);
}
