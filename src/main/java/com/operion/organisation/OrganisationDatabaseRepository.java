package com.operion.organisation;

import java.util.List;
import java.util.Optional;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface OrganisationDatabaseRepository extends JpaRepository<OrganisationDatabase, Long> {

	Optional<OrganisationDatabase> findByOrganisationId(Long organisationId);

	List<OrganisationDatabase> findAllByModeAndStatus(DatabaseMode mode, DatabaseStatus status);
}
