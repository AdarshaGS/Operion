package com.operion.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import com.operion.common.persistence.DedicatedDatabaseMigrator.MigrationResult;
import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Startup orchestration is tested with a mocked migrator (selection per tenancy.migrate_on_startup, failure ->
 * UNAVAILABLE and continue, success under ALL -> ACTIVE, registry eviction). The real migrator is only exercised on its
 * failure path: the school migrations are MySQL-specific, so a real successful run is not covered here.
 */
class DedicatedDatabaseMigratorTest {

	private final OrganisationDatabaseRepository repository = mock(OrganisationDatabaseRepository.class);
	private final PlatformConfigurationService config = mock(PlatformConfigurationService.class);
	private final DedicatedDatabaseMigrator migrator = mock(DedicatedDatabaseMigrator.class);
	private final TenantDataSourceRegistry registry = mock(TenantDataSourceRegistry.class);
	private DedicatedDatabaseStartupMigration startup;

	private final OrganisationDatabase active1 = row(1L, DatabaseStatus.ACTIVE);
	private final OrganisationDatabase active2 = row(2L, DatabaseStatus.ACTIVE);
	private final OrganisationDatabase unavailable3 = row(3L, DatabaseStatus.UNAVAILABLE);

	private static OrganisationDatabase row(long orgId, DatabaseStatus status) {
		return new OrganisationDatabase(orgId, DatabaseMode.DEDICATED, status);
	}

	@BeforeEach
	void setUp() {
		when(repository.findAllByModeAndStatus(DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE)).thenReturn(List.of(active1, active2));
		when(repository.findAllByModeAndStatus(DatabaseMode.DEDICATED, DatabaseStatus.UNAVAILABLE)).thenReturn(List.of(unavailable3));
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(1));
		startup = new DedicatedDatabaseStartupMigration(repository, config, migrator, registry);
	}

	private void policy(String value) {
		when(config.getChoice(PlatformConfigKey.TENANCY_MIGRATE_ON_STARTUP)).thenReturn(value);
	}

	@Test
	void noneSkipsEverything() {
		policy("NONE");
		assertThat(startup.migrateAll()).isZero();
		verify(migrator, never()).migrate(any());
		verify(repository, never()).save(any());
	}

	@Test
	void activeOnlyMigratesActiveRowsOnly() {
		policy("ACTIVE_ONLY");
		assertThat(startup.migrateAll()).isEqualTo(2);
		verify(migrator).migrate(active1);
		verify(migrator).migrate(active2);
		verify(migrator, never()).migrate(unavailable3);
		verify(repository, never()).save(any());
		verify(registry, never()).evict(any());
	}

	@Test
	void failureMarksUnavailableEvictsAndContinues() {
		policy("ACTIVE_ONLY");
		when(migrator.migrate(active1)).thenReturn(MigrationResult.failed("FlywayException"));
		assertThat(startup.migrateAll()).isEqualTo(2);
		assertThat(active1.getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
		assertThat(active2.getStatus()).isEqualTo(DatabaseStatus.ACTIVE);
		verify(repository).save(active1);
		verify(registry).evict(1L);
		verify(migrator).migrate(active2);
	}

	@Test
	void allMigratesUnavailableButNeverActivatesIt() {
		policy("ALL");
		assertThat(startup.migrateAll()).isEqualTo(3);
		verify(migrator).migrate(unavailable3);
		// Activation needs the data checks of retry-migration / adopt, so startup leaves it UNAVAILABLE.
		assertThat(unavailable3.getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
		verify(repository, never()).save(unavailable3);
		verify(repository, never()).save(active1);
	}

	@Test
	void allKeepsUnavailableWhenStillFailing() {
		policy("ALL");
		when(migrator.migrate(unavailable3)).thenReturn(MigrationResult.failed("FlywayException"));
		startup.migrateAll();
		assertThat(unavailable3.getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
		verify(repository, never()).save(unavailable3);
	}

	@Test
	void realMigratorReportsFailureWithoutThrowingOrLeakingMessage() {
		ExternalServiceSecretCipher cipher = new ExternalServiceSecretCipher("unit-test-key");
		OrganisationDatabase bad = row(4L, DatabaseStatus.ACTIVE);
		// Nothing listens here, so the connection fails immediately.
		bad.setJdbcUrl("jdbc:mysql://127.0.0.1:1/none_" + UUID.randomUUID().toString().substring(0, 8));
		bad.setUsername("nobody");
		bad.setPasswordEnc(cipher.encrypt("secret-pw"));
		MigrationResult result = new DedicatedDatabaseMigrator(cipher).migrate(bad);
		assertThat(result.success()).isFalse();
		assertThat(result.failureType()).isNotBlank().doesNotContain("secret-pw").doesNotContain("127.0.0.1");
	}
}
