package com.operion.configuration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** No test transaction: the tenant is fixed per session, so switching organisation needs a fresh one per call. */
@DataJpaTest
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ MultiTenancyConfig.class, JpaConfig.class })
class GlobalConfigurationServiceTest {

	private static final String KEY = GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED.name();

	@Autowired private GlobalConfigurationRepository repository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;

	private GlobalConfigurationService service;
	private Long orgA;
	private Long orgB;

	@BeforeEach
	void setUp() {
		orgA = organisationRepository.save(new Organisation("A School", "A Trust", "gc-a-" + System.nanoTime())).getId();
		orgB = organisationRepository.save(new Organisation("B School", "B Trust", "gc-b-" + System.nanoTime())).getId();
		TenantContext.set(orgA, 5L);
		service = new GlobalConfigurationService(repository, new AuditLogService(auditLogRepository, new ObjectMapper()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void missingRowMeansTheDefault() {
		assertThat(service.isEnabled(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED)).isTrue();
		GlobalConfigurationService.Item item = service.list().get(0);
		assertThat(item.key()).isEqualTo(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED);
		assertThat(item.value()).isEqualTo("true");
		assertThat(item.updatedAt()).isNull();
	}

	@Test
	void updatePersistsAndIsAudited() {
		long auditedBefore = auditLogRepository.count();
		GlobalConfigurationService.Item item = service.update(KEY, "false");
		assertThat(item.value()).isEqualTo("false");
		assertThat(service.isEnabled(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED)).isFalse();
		assertThat(service.list().get(0).updatedAt()).isNotNull();

		service.update(KEY, "true");
		assertThat(repository.findAll()).hasSize(1);
		assertThat(repository.findAll().get(0).getModule()).isEqualTo("payroll");
		assertThat(service.isEnabled(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED)).isTrue();
		assertThat(auditLogRepository.count() - auditedBefore).isEqualTo(2);
		assertThat(auditLogRepository.findAll()).filteredOn(e -> "GlobalConfiguration".equals(e.getEntityType()))
				.anySatisfy(e -> {
					assertThat(e.getEntityType()).isEqualTo("GlobalConfiguration");
					assertThat(e.getBeforeValue()).contains("true");
					assertThat(e.getAfterValue()).contains("false");
				});
	}

	@Test
	void invalidBooleanIsRejected() {
		assertThatThrownBy(() -> service.update(KEY, "yes")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.update(KEY, null)).isInstanceOf(InvalidRequestException.class);
		assertThat(repository.findAll()).isEmpty();
	}

	@Test
	void unknownKeyIsRejected() {
		assertThatThrownBy(() -> service.update("NOPE", "true")).isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("NOPE");
	}

	@Test
	void settingsAreIsolatedPerOrganisation() {
		service.update(KEY, "false");
		TenantContext.set(orgB, 6L);
		assertThat(service.isEnabled(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED)).isTrue();
		TenantContext.set(orgA, 5L);
		assertThat(service.isEnabled(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED)).isFalse();
	}
}
