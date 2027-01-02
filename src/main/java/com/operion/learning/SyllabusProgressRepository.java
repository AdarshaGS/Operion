package com.operion.learning;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SyllabusProgressRepository extends JpaRepository<SyllabusProgress, Long> {

	List<SyllabusProgress> findByTopicIdIn(Collection<Long> topicIds);

	Optional<SyllabusProgress> findByTopicIdAndSectionId(Long topicId, Long sectionId);
}
