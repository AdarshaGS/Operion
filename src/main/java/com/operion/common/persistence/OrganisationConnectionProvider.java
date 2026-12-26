package com.operion.common.persistence;

import java.sql.Connection;
import java.sql.SQLException;

import org.hibernate.engine.jdbc.connections.spi.MultiTenantConnectionProvider;

/**
 * Hands Hibernate a connection from the database that holds the session's tenant (the
 * organisation id): the shared school pool or that organisation's dedicated pool, as
 * decided by {@link TenantDataSourceRegistry}.
 */
public class OrganisationConnectionProvider implements MultiTenantConnectionProvider<Long> {

	private final TenantDataSourceRegistry registry;

	public OrganisationConnectionProvider(TenantDataSourceRegistry registry) {
		this.registry = registry;
	}

	@Override
	public Connection getAnyConnection() throws SQLException {
		return registry.sharedDataSource().getConnection();
	}

	@Override
	public void releaseAnyConnection(Connection connection) throws SQLException {
		connection.close();
	}

	@Override
	public Connection getConnection(Long tenantId) throws SQLException {
		return registry.dataSourceFor(tenantId).getConnection();
	}

	@Override
	public void releaseConnection(Long tenantId, Connection connection) throws SQLException {
		connection.close();
	}

	@Override
	public boolean supportsAggressiveRelease() {
		return false;
	}

	@Override
	public boolean isUnwrappableAs(Class<?> unwrapType) {
		return unwrapType.isAssignableFrom(OrganisationConnectionProvider.class);
	}

	@Override
	public <T> T unwrap(Class<T> unwrapType) {
		if (isUnwrappableAs(unwrapType)) {
			return unwrapType.cast(this);
		}
		throw new IllegalArgumentException("Cannot unwrap " + unwrapType);
	}
}
