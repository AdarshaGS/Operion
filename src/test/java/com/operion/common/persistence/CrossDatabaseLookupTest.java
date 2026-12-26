package com.operion.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import com.operion.common.TenantContext;
import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

class CrossDatabaseLookupTest {

	private OrganisationDatabaseRepository repository;
	private PlatformConfigurationService config;
	private CrossDatabaseLookup lookup;
	private final List<Long> calls = new ArrayList<>();

	@SuppressWarnings("unchecked")
	@BeforeEach
	void setUp() {
		repository = mock(OrganisationDatabaseRepository.class);
		config = mock(PlatformConfigurationService.class);
		ObjectProvider<OrganisationDatabaseRepository> repoProvider = mock(ObjectProvider.class);
		ObjectProvider<PlatformConfigurationService> configProvider = mock(ObjectProvider.class);
		when(repoProvider.getObject()).thenReturn(repository);
		when(repoProvider.getIfAvailable()).thenReturn(repository);
		when(configProvider.getIfAvailable()).thenReturn(config);
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(true);
		when(repository.findAllByModeAndStatus(DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE)).thenReturn(
				List.of(new OrganisationDatabase(41L, DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE),
						new OrganisationDatabase(42L, DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE)));
		lookup = new CrossDatabaseLookup(repoProvider, configProvider);
		TenantContext.clear();
		calls.clear();
	}

	@AfterEach
	void tearDown() {
		TenantContext.clear();
	}

	/** Records the tenant seen per call (null = shared) and answers via the given function. */
	private Optional<Long> run(Function<Long, Optional<Long>> answer) {
		return lookup.findOrganisationAcrossDatabases(() -> {
			Long tenant = TenantContext.getOrganisationId();
			calls.add(tenant);
			return answer.apply(tenant);
		});
	}

	@Test
	void foundInSharedSkipsDedicated() {
		assertThat(run(t -> Optional.of(7L))).contains(7L);
		assertThat(calls).containsExactly((Long) null);
	}

	@Test
	void foundInDedicatedRunsUnderThatTenant() {
		assertThat(run(t -> Long.valueOf(42L).equals(t) ? Optional.of(42L) : Optional.empty())).contains(42L);
		assertThat(calls).containsExactly(null, 41L, 42L);
	}

	@Test
	void mismatchedIdIsSkipped() {
		assertThat(run(t -> t == null ? Optional.empty() : Optional.of(999L))).isEmpty();
		assertThat(calls).containsExactly(null, 41L, 42L);
	}

	@Test
	void throwingDedicatedIsSkipped() {
		assertThat(run(t -> {
			if (Long.valueOf(41L).equals(t)) {
				throw new TenantDatabaseUnavailableException("down");
			}
			return Long.valueOf(42L).equals(t) ? Optional.of(42L) : Optional.empty();
		})).contains(42L);
		assertThat(calls).containsExactly(null, 41L, 42L);
	}

	@Test
	void switchOffSearchesSharedOnly() {
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(false);
		assertThat(run(t -> Optional.empty())).isEmpty();
		assertThat(calls).containsExactly((Long) null);
	}

	@Test
	void tenantContextRestoredAfter() {
		TenantContext.set(5L, 6L);
		run(t -> Optional.empty());
		assertThat(TenantContext.getOrganisationId()).isEqualTo(5L);
		assertThat(TenantContext.getActorId()).isEqualTo(6L);
		TenantContext.clear();
		run(t -> Optional.empty());
		assertThat(TenantContext.getOrganisationId()).isNull();
	}

	@Test
	void sharedOnlyNeverSearchesDedicated() {
		calls.clear();
		assertThat(CrossDatabaseLookup.sharedOnly().findOrganisationAcrossDatabases(() -> {
			calls.add(TenantContext.getOrganisationId());
			return Optional.empty();
		})).isEmpty();
		assertThat(calls).hasSize(1);
	}
}
