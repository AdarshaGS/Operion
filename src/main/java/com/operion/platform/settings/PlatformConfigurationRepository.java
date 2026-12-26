package com.operion.platform.settings;

import com.operion.common.persistence.PlatformPlane;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface PlatformConfigurationRepository extends JpaRepository<PlatformConfiguration, Long> {

	Optional<PlatformConfiguration> findByName(String name);

	List<PlatformConfiguration> findAllByModuleOrderByNameAsc(String module);
}
