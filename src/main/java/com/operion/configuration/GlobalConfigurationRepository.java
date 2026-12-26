package com.operion.configuration;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Organisation-scoped automatically by the {@code @TenantId} on the entity. */
public interface GlobalConfigurationRepository extends JpaRepository<GlobalConfiguration, Long> {

	Optional<GlobalConfiguration> findByConfigKey(String configKey);
}
