package com.operion.learning;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HomeworkRepository extends JpaRepository<Homework, Long> {

	List<Homework> findBySectionIdOrderByDueDateDescIdDesc(Long sectionId);

	List<Homework> findBySectionIdInOrderByDueDateDescIdDesc(Collection<Long> sectionIds);

	List<Homework> findAllByOrderByDueDateDescIdDesc();

	List<Homework> findByStatusAndCreatedAtBetween(HomeworkStatus status, java.time.Instant from, java.time.Instant to);

	/** Homework a section was given in [from, to): the moment it was assigned is its creation time. */
	List<Homework> findBySectionIdAndStatusAndCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByIdAsc(Long sectionId,
			HomeworkStatus status, java.time.Instant from, java.time.Instant to);

	/** Per teacher (person id), the latest moment they assigned homework in these sections: rows of [personId, Instant]. */
	@Query("select h.assignedBy.id, max(h.createdAt) from Homework h where h.section.id in :sectionIds and h.status = :status "
			+ "group by h.assignedBy.id")
	List<Object[]> latestAssignedBySectionsAndStatus(@Param("sectionIds") Collection<Long> sectionIds,
			@Param("status") HomeworkStatus status);
}
