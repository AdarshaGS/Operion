package com.operion.billing;

import java.util.Optional;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface OrganisationBillingProfileRepository extends JpaRepository<OrganisationBillingProfile, Long> {

	Optional<OrganisationBillingProfile> findByOrganisationId(Long organisationId);
}
