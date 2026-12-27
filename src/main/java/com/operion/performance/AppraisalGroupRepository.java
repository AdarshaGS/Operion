package com.operion.performance;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

public interface AppraisalGroupRepository extends JpaRepository<AppraisalGroup, Long> {

	@Query("select g from AppraisalGroup g where g.isDefault = true")
	Optional<AppraisalGroup> findDefault();

	/**
	 * Creates the organisation's default group in a transaction of its own. Two callers racing on it both try the insert:
	 * the loser hits the unique name and rolls back only this inner transaction, so callers ignore the failure and read
	 * the winner's row.
	 */
	@Transactional(propagation = Propagation.REQUIRES_NEW)
	default void createDefaultIfMissing() {
		if (findDefault().isEmpty()) {
			saveAndFlush(AppraisalGroup.newDefault());
		}
	}
}
