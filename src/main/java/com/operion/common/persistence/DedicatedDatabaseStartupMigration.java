package com.operion.common.persistence;

import java.util.ArrayList;
import java.util.List;

import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.DependsOn;
import org.springframework.stereotype.Component;

/**
 * Migrates dedicated databases at startup according to {@code tenancy.migrate_on_startup}:
 * NONE skips; ACTIVE_ONLY migrates DEDICATED rows that are ACTIVE; ALL also retries UNAVAILABLE ones (never
 * PROVISIONING). Runs once all singletons exist - after the shared school and platform databases are migrated and the
 * platform persistence unit is up, but before the server accepts traffic. A failed database is marked UNAVAILABLE
 * (logged with organisation id and exception class only) and startup continues; an UNAVAILABLE database that now
 * migrates becomes ACTIVE. Routes of organisations whose status changed are evicted from the registry.
 * Only active when {@code app.flyway.enabled} is true (tests use Hibernate DDL instead).
 */
@Component
@ConditionalOnProperty(name = "app.flyway.enabled", havingValue = "true", matchIfMissing = true)
@DependsOn({ DatabaseMigrationConfig.SCHOOL_FLYWAY, DatabaseMigrationConfig.PLATFORM_FLYWAY })
public class DedicatedDatabaseStartupMigration implements SmartInitializingSingleton {

	private static final Logger log = LoggerFactory.getLogger(DedicatedDatabaseStartupMigration.class);

	private final OrganisationDatabaseRepository repository;
	private final PlatformConfigurationService config;
	private final DedicatedDatabaseMigrator migrator;
	private final TenantDataSourceRegistry registry;

	public DedicatedDatabaseStartupMigration(OrganisationDatabaseRepository repository, PlatformConfigurationService config,
			DedicatedDatabaseMigrator migrator, TenantDataSourceRegistry registry) {
		this.repository = repository;
		this.config = config;
		this.migrator = migrator;
		this.registry = registry;
	}

	@Override
	public void afterSingletonsInstantiated() {
		migrateAll();
	}

	/** Returns the number of databases that were attempted. */
	public int migrateAll() {
		String policy = config.getChoice(PlatformConfigKey.TENANCY_MIGRATE_ON_STARTUP);
		if ("NONE".equals(policy)) {
			return 0;
		}
		List<OrganisationDatabase> targets = new ArrayList<>(repository.findAllByModeAndStatus(DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE));
		if ("ALL".equals(policy)) {
			targets.addAll(repository.findAllByModeAndStatus(DatabaseMode.DEDICATED, DatabaseStatus.UNAVAILABLE));
		}
		for (OrganisationDatabase row : targets) {
			migrateOne(row);
		}
		return targets.size();
	}

	private void migrateOne(OrganisationDatabase row) {
		Long orgId = row.getOrganisationId();
		DatabaseStatus before = row.getStatus();
		DedicatedDatabaseMigrator.MigrationResult result = migrator.migrate(row);
		// Never promotes an UNAVAILABLE row: activation needs the data checks of retry-migration / adopt, run by an admin.
		DatabaseStatus after = result.success() ? before : DatabaseStatus.UNAVAILABLE;
		if (result.success() && before == DatabaseStatus.UNAVAILABLE) {
			log.info("Dedicated database for organisation {} migrated; still UNAVAILABLE until a platform admin retries activation", orgId);
		}
		if (!result.success()) {
			log.warn("Dedicated database migration failed for organisation {}: {} - marked UNAVAILABLE", orgId, result.failureType());
		}
		if (after != before) {
			row.setStatus(after);
			repository.save(row);
			registry.evict(orgId);
		}
	}
}
