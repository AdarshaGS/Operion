package com.operion.performance;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface KpiDefinitionRepository extends JpaRepository<KpiDefinition, Long> {

	List<KpiDefinition> findByGroupId(Long groupId);

	Optional<KpiDefinition> findByGroupIdAndMetric(Long groupId, KpiMetric metric);
}
