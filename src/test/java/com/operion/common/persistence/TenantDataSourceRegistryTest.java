package com.operion.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationChangedEvent;
import com.operion.platform.settings.PlatformConfigurationService;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

class TenantDataSourceRegistryTest {

	private final DataSource shared = mock(DataSource.class);
	private final OrganisationDatabaseRepository repository = mock(OrganisationDatabaseRepository.class);
	private final PlatformConfigurationService config = mock(PlatformConfigurationService.class);
	private final ExternalServiceSecretCipher cipher = new ExternalServiceSecretCipher("unit-test-key");
	private TenantDataSourceRegistry registry;

	@SuppressWarnings("unchecked")
	@BeforeEach
	void setUp() {
		ObjectProvider<OrganisationDatabaseRepository> repoProvider = mock(ObjectProvider.class);
		ObjectProvider<PlatformConfigurationService> configProvider = mock(ObjectProvider.class);
		when(repoProvider.getObject()).thenReturn(repository);
		when(configProvider.getObject()).thenReturn(config);
		when(configProvider.getIfAvailable()).thenReturn(config);
		ObjectProvider<ExternalServiceSecretCipher> cipherProvider = mock(ObjectProvider.class);
		when(cipherProvider.getObject()).thenReturn(cipher);
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(true);
		when(config.getChoice(PlatformConfigKey.TENANCY_DEFAULT_MODE)).thenReturn("SHARED");
		when(config.getInt(PlatformConfigKey.TENANCY_POOL_MAX_SIZE_PER_ORG)).thenReturn(2);
		when(config.getInt(PlatformConfigKey.TENANCY_POOL_MAX_DEDICATED_POOLS)).thenReturn(20);
		when(config.getInt(PlatformConfigKey.TENANCY_REGISTRY_CACHE_TTL_SECONDS)).thenReturn(60);
		when(repository.findByOrganisationId(any())).thenReturn(Optional.empty());
		registry = new TenantDataSourceRegistry(shared, repoProvider, configProvider, cipherProvider);
	}

	@AfterEach
	void tearDown() {
		registry.close();
	}

	private OrganisationDatabase dedicated(long orgId, DatabaseStatus status) {
		OrganisationDatabase row = new OrganisationDatabase(orgId, DatabaseMode.DEDICATED, status);
		row.setJdbcUrl("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
		row.setUsername("sa");
		row.setPasswordEnc(cipher.encrypt(""));
		return row;
	}

	@Test
	void noTenantAndNullUseSharedWithoutLookup() {
		assertThat(registry.dataSourceFor(-1L)).isSameAs(shared);
		assertThat(registry.dataSourceFor(null)).isSameAs(shared);
		verify(repository, times(0)).findByOrganisationId(any());
	}

	@Test
	void noRowUsesSharedWhenDefaultIsShared() {
		assertThat(registry.dataSourceFor(1L)).isSameAs(shared);
	}

	@Test
	void noRowIsRejectedWhenDefaultIsDedicated() {
		when(config.getChoice(PlatformConfigKey.TENANCY_DEFAULT_MODE)).thenReturn("DEDICATED");
		assertThatThrownBy(() -> registry.dataSourceFor(1L)).isInstanceOf(TenantDatabaseUnavailableException.class);
	}

	@Test
	void sharedRowUsesShared() {
		when(repository.findByOrganisationId(2L)).thenReturn(Optional.of(new OrganisationDatabase(2L, DatabaseMode.SHARED, DatabaseStatus.ACTIVE)));
		assertThat(registry.dataSourceFor(2L)).isSameAs(shared);
	}

	@Test
	void dedicatedActiveGetsItsOwnPool() throws Exception {
		when(repository.findByOrganisationId(3L)).thenReturn(Optional.of(dedicated(3L, DatabaseStatus.ACTIVE)));
		DataSource ds = registry.dataSourceFor(3L);
		assertThat(ds).isNotSameAs(shared).isInstanceOf(HikariDataSource.class);
		assertThat(((HikariDataSource) ds).getPoolName()).isEqualTo("tenant-3");
		assertThat(((HikariDataSource) ds).getMaximumPoolSize()).isEqualTo(2);
		assertThat(registry.dataSourceFor(3L)).isSameAs(ds);
		try (Connection c = ds.getConnection()) {
			assertThat(c.isValid(1)).isTrue();
		}
	}

	@Test
	void dedicatedWithSwitchOffIsRejectedNotShared() {
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(false);
		when(repository.findByOrganisationId(4L)).thenReturn(Optional.of(dedicated(4L, DatabaseStatus.ACTIVE)));
		assertThatThrownBy(() -> registry.dataSourceFor(4L)).isInstanceOf(TenantDatabaseUnavailableException.class);
	}

	@Test
	void dedicatedNotActiveIsRejected() {
		when(repository.findByOrganisationId(5L)).thenReturn(Optional.of(dedicated(5L, DatabaseStatus.UNAVAILABLE)));
		when(repository.findByOrganisationId(6L)).thenReturn(Optional.of(dedicated(6L, DatabaseStatus.PROVISIONING)));
		assertThatThrownBy(() -> registry.dataSourceFor(5L)).isInstanceOf(TenantDatabaseUnavailableException.class);
		assertThatThrownBy(() -> registry.dataSourceFor(6L)).isInstanceOf(TenantDatabaseUnavailableException.class);
	}

	@Test
	void poolCapRejectsAnotherDedicatedOrg() {
		when(config.getInt(PlatformConfigKey.TENANCY_POOL_MAX_DEDICATED_POOLS)).thenReturn(1);
		when(repository.findByOrganisationId(7L)).thenReturn(Optional.of(dedicated(7L, DatabaseStatus.ACTIVE)));
		when(repository.findByOrganisationId(8L)).thenReturn(Optional.of(dedicated(8L, DatabaseStatus.ACTIVE)));
		registry.dataSourceFor(7L);
		assertThatThrownBy(() -> registry.dataSourceFor(8L)).isInstanceOf(TenantDatabaseUnavailableException.class);
	}

	@Test
	void evictClosesPool() {
		when(repository.findByOrganisationId(9L)).thenReturn(Optional.of(dedicated(9L, DatabaseStatus.ACTIVE)));
		HikariDataSource ds = (HikariDataSource) registry.dataSourceFor(9L);
		registry.evict(9L);
		assertThat(ds.isClosed()).isTrue();
		assertThat(registry.dataSourceFor(9L)).isNotSameAs(ds);
	}

	@Test
	void configurationChangeClearsRouteCache() {
		registry.dataSourceFor(10L);
		registry.dataSourceFor(10L);
		verify(repository, times(1)).findByOrganisationId(10L);
		registry.onConfigurationChanged(new PlatformConfigurationChangedEvent("tenancy.dedicated.enabled"));
		registry.dataSourceFor(10L);
		verify(repository, times(2)).findByOrganisationId(10L);
	}
}
