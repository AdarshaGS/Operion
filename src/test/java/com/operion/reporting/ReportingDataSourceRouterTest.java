package com.operion.reporting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import javax.sql.DataSource;

import com.operion.common.persistence.TenantDataSourceRegistry;
import com.operion.common.persistence.TenantDataSourceRegistry.DedicatedTarget;
import com.operion.common.persistence.TenantDatabaseUnavailableException;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ReportingDataSourceRouterTest {

	private final DataSource shared = mock(DataSource.class);
	private final TenantDataSourceRegistry registry = mock(TenantDataSourceRegistry.class);
	private ReportingDataSourceRouter router;

	@BeforeEach
	void setUp() {
		router = new ReportingDataSourceRouter(registry, shared, "reporting_ro", "pw", 3, 1000);
	}

	@AfterEach
	void tearDown() {
		router.close();
	}

	@Test
	void sharedOrganisationUsesTheSharedReportingDataSource() {
		when(registry.dedicatedTargetFor(1L)).thenReturn(null);
		assertThat(router.forOrganisation(1L)).isSameAs(shared);
	}

	@Test
	void dedicatedActiveOrganisationGetsItsOwnBoundedPoolWithTheReportingUser() {
		when(registry.dedicatedTargetFor(2L)).thenReturn(new DedicatedTarget("jdbc:h2:mem:rep2;DB_CLOSE_DELAY=-1", "org_user", "enc"));

		DataSource ds = router.forOrganisation(2L);

		assertThat(ds).isNotSameAs(shared).isInstanceOf(HikariDataSource.class);
		HikariDataSource hikari = (HikariDataSource) ds;
		assertThat(hikari.getJdbcUrl()).isEqualTo("jdbc:h2:mem:rep2;DB_CLOSE_DELAY=-1");
		assertThat(hikari.getUsername()).isEqualTo("reporting_ro");
		assertThat(hikari.getMaximumPoolSize()).isEqualTo(3);
		assertThat(router.forOrganisation(2L)).isSameAs(ds);
	}

	@Test
	void unusableDedicatedDatabaseIsRejected() {
		when(registry.dedicatedTargetFor(3L)).thenThrow(new TenantDatabaseUnavailableException("provisioning"));
		assertThatThrownBy(() -> router.forOrganisation(3L)).isInstanceOf(TenantDatabaseUnavailableException.class);
	}

	@Test
	void evictClosesThePool() {
		when(registry.dedicatedTargetFor(4L)).thenReturn(new DedicatedTarget("jdbc:h2:mem:rep4;DB_CLOSE_DELAY=-1", "u", null));
		HikariDataSource ds = (HikariDataSource) router.forOrganisation(4L);

		router.evict(4L);

		assertThat(ds.isClosed()).isTrue();
	}
}
