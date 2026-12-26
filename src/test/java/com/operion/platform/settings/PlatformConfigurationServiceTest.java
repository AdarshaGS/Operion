package com.operion.platform.settings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.StaleUpdateException;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PlatformConfigurationServiceTest {

	@Autowired
	private PlatformConfigurationRepository repository;
	@Autowired
	private AuditLogRepository auditLogRepository;

	private ApplicationEventPublisher publisher;
	private PlatformConfigurationService service;

	@BeforeEach
	void setUp() {
		repository.deleteAll();
		publisher = mock(ApplicationEventPublisher.class);
		service = new PlatformConfigurationService(repository, new AuditLogService(auditLogRepository, new ObjectMapper()), publisher);
	}

	@Test
	void missingRowGivesDefault() {
		assertThat(service.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).isFalse();
		assertThat(service.getInt(PlatformConfigKey.TENANCY_POOL_MAX_SIZE_PER_ORG)).isEqualTo(5);
		assertThat(service.getChoice(PlatformConfigKey.TENANCY_DEFAULT_MODE)).isEqualTo("SHARED");
	}

	@Test
	void updatePersistsAuditsAndPublishesEvent() {
		long audits = auditLogRepository.count();
		service.update("tenancy.dedicated.enabled", "TRUE", true, null, null);

		assertThat(service.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).isTrue();
		assertThat(auditLogRepository.count()).isEqualTo(audits + 1);
		verify(publisher).publishEvent(new PlatformConfigurationChangedEvent("tenancy.dedicated.enabled"));
	}

	@Test
	void disabledRowGivesDefault() {
		service.update("tenancy.pool.max_size_per_org", "9", false, null, null);
		assertThat(service.getInt(PlatformConfigKey.TENANCY_POOL_MAX_SIZE_PER_ORG)).isEqualTo(5);
	}

	@Test
	void futureDateGivesDefaultAndPastDateApplies() {
		service.update("tenancy.pool.max_size_per_org", "9", true, LocalDate.now().plusDays(3), null);
		assertThat(service.getInt(PlatformConfigKey.TENANCY_POOL_MAX_SIZE_PER_ORG)).isEqualTo(5);
		int version = repository.findByName("tenancy.pool.max_size_per_org").orElseThrow().getVersion();
		service.update("tenancy.pool.max_size_per_org", "9", true, LocalDate.now().minusDays(1), version);
		assertThat(service.getInt(PlatformConfigKey.TENANCY_POOL_MAX_SIZE_PER_ORG)).isEqualTo(9);
	}

	@Test
	void invalidValuesAreRejected() {
		assertThatThrownBy(() -> service.update("tenancy.dedicated.enabled", "yes", true, null, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.update("tenancy.pool.max_size_per_org", "51", true, null, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.update("tenancy.pool.max_size_per_org", "abc", true, null, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.update("tenancy.default_mode", "HYBRID", true, null, null)).isInstanceOf(InvalidRequestException.class);
		assertThat(repository.count()).isZero();
	}

	@Test
	void unknownKeyIsNotFound() {
		assertThatThrownBy(() -> service.update("tenancy.nope", "1", true, null, null)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void staleVersionIsConflict() {
		service.update("tenancy.default_mode", "DEDICATED", true, null, null);
		int version = repository.findByName("tenancy.default_mode").orElseThrow().getVersion();
		assertThatThrownBy(() -> service.update("tenancy.default_mode", "SHARED", true, null, version + 5)).isInstanceOf(StaleUpdateException.class);
		service.update("tenancy.default_mode", "SHARED", true, null, version);
		assertThat(service.getChoice(PlatformConfigKey.TENANCY_DEFAULT_MODE)).isEqualTo("SHARED");
	}

	@Test
	void everyKeyNameStartsWithItsModulePrefix() {
		for (PlatformConfigKey key : PlatformConfigKey.values()) {
			assertThat(key.keyName()).startsWith(key.module().prefix());
		}
	}

	@Test
	void everyKeyHasALabel() {
		for (PlatformConfigKey key : PlatformConfigKey.values()) {
			assertThat(key.label()).isNotBlank();
		}
	}

	@Test
	void listGroupsByModule() {
		var grouped = service.list(Optional.empty());
		assertThat(grouped).containsOnlyKeys(PlatformConfigModule.TENANCY);
		assertThat(grouped.get(PlatformConfigModule.TENANCY)).hasSize(PlatformConfigKey.values().length);
		assertThat(service.list(Optional.of(PlatformConfigModule.TENANCY))).hasSize(1);
	}
}
