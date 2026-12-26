package com.operion.common.persistence;

import java.util.Optional;
import java.util.function.Supplier;

import com.operion.common.TenantContext;
import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * Finds the organisation owning a row when no TenantContext exists yet (public webhooks): searches the
 * shared database first, then each ACTIVE dedicated database (only while tenancy.dedicated.enabled).
 * Must be called outside any transaction - every lookup opens its own session under the TenantContext set here.
 */
@Component
public class CrossDatabaseLookup {

	private static final Logger log = LoggerFactory.getLogger(CrossDatabaseLookup.class);

	private final ObjectProvider<OrganisationDatabaseRepository> repository;
	private final ObjectProvider<PlatformConfigurationService> config;

	public CrossDatabaseLookup(ObjectProvider<OrganisationDatabaseRepository> repository,
			ObjectProvider<PlatformConfigurationService> config) {
		this.repository = repository;
		this.config = config;
	}

	/** A lookup that only ever searches the shared database (for narrow test slices). */
	public static CrossDatabaseLookup sharedOnly() {
		return new CrossDatabaseLookup(null, null);
	}

	public Optional<Long> findOrganisationAcrossDatabases(Supplier<Optional<Long>> lookup) {
		Long previousOrg = TenantContext.getOrganisationId();
		Long previousActor = TenantContext.getActorId();
		try {
			TenantContext.clear();
			Optional<Long> found = lookup.get();
			if (found.isPresent()) {
				return found;
			}
			if (!dedicatedEnabled()) {
				return Optional.empty();
			}
			for (OrganisationDatabase database : repository.getObject().findAllByModeAndStatus(DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE)) {
				Long orgId = database.getOrganisationId();
				try {
					TenantContext.set(orgId, null);
					Optional<Long> result = lookup.get();
					if (result.isPresent()) {
						if (orgId.equals(result.get())) {
							return result;
						}
						log.warn("Cross-database lookup: dedicated database of organisation {} returned a different organisation id - skipped", orgId);
					}
				} catch (RuntimeException e) {
					log.warn("Cross-database lookup: dedicated database of organisation {} could not be searched - skipped: {}", orgId,
							e.getClass().getSimpleName());
				} finally {
					TenantContext.clear();
				}
			}
			return Optional.empty();
		} finally {
			if (previousOrg != null || previousActor != null) {
				TenantContext.set(previousOrg, previousActor);
			} else {
				TenantContext.clear();
			}
		}
	}

	private boolean dedicatedEnabled() {
		if (repository == null || config == null) {
			return false;
		}
		PlatformConfigurationService service = config.getIfAvailable();
		return service != null && repository.getIfAvailable() != null && service.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED);
	}
}
