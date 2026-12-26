package com.operion.reporting;

import java.time.Duration;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;

import javax.sql.DataSource;

import com.operion.common.persistence.TenantDataSourceRegistry;
import com.operion.common.persistence.TenantDataSourceRegistry.DedicatedTarget;
import com.operion.common.persistence.TenantDatabaseUnavailableException;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;
import org.springframework.stereotype.Component;

/**
 * Picks the reporting data source for an organisation: the shared {@code reportingDataSource} for SHARED
 * organisations, or a lazily created, bounded pool on the organisation's dedicated database. The routing rules
 * (dedicated switch, ACTIVE status, rejection) are those of {@link TenantDataSourceRegistry#dedicatedTargetFor},
 * so a dedicated organisation's reports never run against the shared database.
 *
 * Dedicated pools log in with the application-level reporting credentials (app.reporting.datasource.username /
 * password), not the organisation's own database user. {@code reporting_ro} is a server-wide MySQL account, so on
 * the same server it already has SELECT on the dedicated database's reporting views (granted by the V1 school
 * migration when it ran there). A dedicated database on a DIFFERENT server needs a {@code reporting_ro} user with
 * the same password on that server. Per-organisation reporting credentials are a possible future option; not built.
 */
@Component
public class ReportingDataSourceRouter {

	private static final Logger log = LoggerFactory.getLogger(ReportingDataSourceRouter.class);

	private record Pool(String url, HikariDataSource dataSource) {
	}

	private final TenantDataSourceRegistry registry;
	private final DataSource sharedReportingDataSource;
	private final String username;
	private final String password;
	private final int maxPoolSize;
	private final long connectionTimeoutMs;
	private final Map<Long, Pool> pools = new ConcurrentHashMap<>();

	@Autowired
	public ReportingDataSourceRouter(TenantDataSourceRegistry registry,
			@Qualifier("reportingDataSource") DataSource sharedReportingDataSource,
			@Qualifier("reportingDataSourceProperties") DataSourceProperties properties,
			@Value("${app.reporting.datasource.max-pool-size:5}") int maxPoolSize,
			@Value("${app.reporting.datasource.connection-timeout-ms:5000}") long connectionTimeoutMs) {
		this(registry, sharedReportingDataSource, properties.getUsername(), properties.getPassword(), maxPoolSize, connectionTimeoutMs);
	}

	public ReportingDataSourceRouter(TenantDataSourceRegistry registry, DataSource sharedReportingDataSource, String username,
			String password, int maxPoolSize, long connectionTimeoutMs) {
		this.registry = registry;
		this.sharedReportingDataSource = sharedReportingDataSource;
		this.username = username;
		this.password = password;
		this.maxPoolSize = maxPoolSize;
		this.connectionTimeoutMs = connectionTimeoutMs;
		registry.addEvictionListener(this::evict);
	}

	/** The data source reports of the organisation must run on; throws when its dedicated database is unusable. */
	public DataSource forOrganisation(Long orgId) {
		DedicatedTarget target = registry.dedicatedTargetFor(orgId);
		if (target == null) {
			return sharedReportingDataSource;
		}
		Pool existing = pools.get(orgId);
		if (existing != null && Objects.equals(existing.url(), target.url())) {
			return existing.dataSource();
		}
		synchronized (pools) {
			existing = pools.get(orgId);
			if (existing != null && Objects.equals(existing.url(), target.url())) {
				return existing.dataSource();
			}
			if (existing != null) {
				pools.remove(orgId);
				existing.dataSource().close();
			}
			HikariDataSource created = create(orgId, target);
			pools.put(orgId, new Pool(target.url(), created));
			return created;
		}
	}

	public void evict(Long orgId) {
		Pool pool = pools.remove(orgId);
		if (pool != null) {
			pool.dataSource().close();
		}
	}

	@PreDestroy
	public void close() {
		pools.values().forEach(pool -> pool.dataSource().close());
		pools.clear();
	}

	private HikariDataSource create(Long orgId, DedicatedTarget target) {
		try {
			HikariConfig hikari = new HikariConfig();
			hikari.setPoolName("reporting-tenant-" + orgId);
			hikari.setJdbcUrl(target.url());
			hikari.setUsername(username);
			hikari.setPassword(password);
			hikari.setMaximumPoolSize(maxPoolSize);
			hikari.setMinimumIdle(0);
			hikari.setIdleTimeout(Duration.ofMinutes(10).toMillis());
			hikari.setConnectionTimeout(connectionTimeoutMs);
			hikari.setInitializationFailTimeout(-1);
			return new HikariDataSource(hikari);
		} catch (RuntimeException e) {
			// Deliberately not logging the exception message: it may echo connection details.
			log.error("Could not open the reporting pool for organisation {}: {}", orgId, e.getClass().getSimpleName());
			throw new TenantDatabaseUnavailableException("The organisation's database is unavailable");
		}
	}
}
