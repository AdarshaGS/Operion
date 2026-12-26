package com.operion.billing;

import java.util.Optional;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface PlatformCompanyProfileRepository extends JpaRepository<PlatformCompanyProfile, Long> {

	/** The profile is a single row (seeded with id 1); this tolerates a different id. */
	Optional<PlatformCompanyProfile> findFirstByOrderByIdAsc();
}
