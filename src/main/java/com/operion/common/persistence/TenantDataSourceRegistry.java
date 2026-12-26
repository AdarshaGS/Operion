package com.operion.common.persistence;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.List;

import javax.sql.DataSource;

import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationChangedEvent;
import com.operion.platform.settings.PlatformConfigurationService;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Decides which database serves an organisation: the shared school pool, or a lazily created
 * pool for the organisation's dedicated database. Routing is controlled from the platform
 * side only (organisation_database rows plus the tenancy.* platform configuration).
 * A dedicated organisation is never served from the shared database - if its database cannot
 * be used the call is rejected with {@link TenantDatabaseUnavailableException}.
 * Dependencies on the platform side are resolved lazily because the school
 * EntityManagerFactory needs this registry while it is being created.
 */
public class TenantDataSourceRegistry {

	private static final Logger log = LoggerFactory.getLogger(TenantDataSourceRegistry.class);
	private static final Long NO_TENANT = -1L;

	private enum Kind { SHARED, DEDICATED, REJECT }

	private record Route(Kind kind, String message, String url, String username, String passwordEnc, long expiresAtNanos) {
	}

	private record Pool(String url, String username, HikariDataSource dataSource) {
	}

	private final DataSource sharedDataSource;
	private final ObjectProvider<OrganisationDatabaseRepository> repository;
	private final ObjectProvider<PlatformConfigurationService> config;
	private final ObjectProvider<ExternalServiceSecretCipher> cipher;

	private final Map<Long, Route> routes = new ConcurrentHashMap<>();
	private final Map<Long, Pool> pools = new ConcurrentHashMap<>();
	private final List<Consumer<Long>> evictionListeners = new CopyOnWriteArrayList<>();

	public TenantDataSourceRegistry(DataSource sharedDataSource,
			ObjectProvider<OrganisationDatabaseRepository> repository, ObjectProvider<PlatformConfigurationService> config,
			ObjectProvider<ExternalServiceSecretCipher> cipher) {
		this.sharedDataSource = sharedDataSource;
		this.repository = repository;
		this.config = config;
		this.cipher = cipher;
	}

	public DataSource sharedDataSource() {
		return sharedDataSource;
	}

	/** The data source holding the given organisation's school data; throws when it must not be served. */
	public DataSource dataSourceFor(Long orgId) {
		if (orgId == null || NO_TENANT.equals(orgId)) {
			return sharedDataSource;
		}
		if (config.getIfAvailable() == null) {
			return sharedDataSource; // narrow test slices without the platform configuration service
		}
		Route route = routes.get(orgId);
		if (route == null || route.expiresAtNanos() - System.nanoTime() <= 0) {
			route = resolve(orgId);
			routes.put(orgId, route);
		}
		return switch (route.kind()) {
			case SHARED -> sharedDataSource;
			case REJECT -> throw new TenantDatabaseUnavailableException(route.message());
			case DEDICATED -> poolFor(orgId, route);
		};
	}

	/** Where an organisation's dedicated database lives; the password stays encrypted. */
	public record DedicatedTarget(String url, String username, String passwordEnc) {
	}

	/**
	 * Applies the same routing rules as {@link #dataSourceFor}: returns null when the organisation is served from the
	 * shared database, the dedicated target when it is DEDICATED and ACTIVE, and throws
	 * {@link TenantDatabaseUnavailableException} when it must not be served.
	 */
	public DedicatedTarget dedicatedTargetFor(Long orgId) {
		if (orgId == null || NO_TENANT.equals(orgId) || config.getIfAvailable() == null) {
			return null;
		}
		Route route = routes.get(orgId);
		if (route == null || route.expiresAtNanos() - System.nanoTime() <= 0) {
			route = resolve(orgId);
			routes.put(orgId, route);
		}
		return switch (route.kind()) {
			case SHARED -> null;
			case REJECT -> throw new TenantDatabaseUnavailableException(route.message());
			case DEDICATED -> new DedicatedTarget(route.url(), route.username(), route.passwordEnc());
		};
	}

	/** Called with the organisation id whenever {@link #evict} runs, so derived pools can be dropped too. */
	public void addEvictionListener(Consumer<Long> listener) {
		evictionListeners.add(listener);
	}

	/** Drops the cached route and closes the organisation's dedicated pool (e.g. after its row changed). */
	public void evict(Long orgId) {
		routes.remove(orgId);
		Pool pool = pools.remove(orgId);
		if (pool != null) {
			pool.dataSource().close();
		}
		evictionListeners.forEach(l -> l.accept(orgId));
	}

	/** After commit so a concurrent request cannot re-cache the old setting; runs at once when there is no transaction. */
	@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
	public void onConfigurationChanged(PlatformConfigurationChangedEvent event) {
		routes.clear();
	}

	@PreDestroy
	public void close() {
		pools.values().forEach(pool -> pool.dataSource().close());
		pools.clear();
		routes.clear();
	}

	private Route resolve(Long orgId) {
		PlatformConfigurationService cfg = config.getObject();
		long expires = System.nanoTime() + TimeUnit.SECONDS.toNanos(cfg.getInt(PlatformConfigKey.TENANCY_REGISTRY_CACHE_TTL_SECONDS));
		OrganisationDatabase row = repository.getObject().findByOrganisationId(orgId).orElse(null);
		if (row == null) {
			if (DatabaseMode.DEDICATED.name().equals(cfg.getChoice(PlatformConfigKey.TENANCY_DEFAULT_MODE))) {
				return reject("No database is registered for this organisation", expires);
			}
			return new Route(Kind.SHARED, null, null, null, null, expires);
		}
		if (row.getMode() == DatabaseMode.SHARED) {
			return new Route(Kind.SHARED, null, null, null, null, expires);
		}
		if (!cfg.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)) {
			return reject("Dedicated databases are switched off", expires);
		}
		if (row.getStatus() != DatabaseStatus.ACTIVE) {
			return reject("The organisation's database is " + row.getStatus().name().toLowerCase() + " and cannot be used yet", expires);
		}
		return new Route(Kind.DEDICATED, null, row.getJdbcUrl(), row.getUsername(), row.getPasswordEnc(), expires);
	}

	private static Route reject(String message, long expires) {
		return new Route(Kind.REJECT, message, null, null, null, expires);
	}

	private DataSource poolFor(Long orgId, Route route) {
		Pool existing = pools.get(orgId);
		if (existing != null && sameTarget(existing, route)) {
			return existing.dataSource();
		}
		synchronized (pools) {
			existing = pools.get(orgId);
			if (existing != null && sameTarget(existing, route)) {
				return existing.dataSource();
			}
			PlatformConfigurationService cfg = config.getObject();
			if (existing != null) {
				pools.remove(orgId);
				existing.dataSource().close();
			}
			if (pools.size() >= cfg.getInt(PlatformConfigKey.TENANCY_POOL_MAX_DEDICATED_POOLS)) {
				throw new TenantDatabaseUnavailableException("Too many dedicated database pools are open; try again later");
			}
			HikariDataSource created = createPool(orgId, route, cfg.getInt(PlatformConfigKey.TENANCY_POOL_MAX_SIZE_PER_ORG));
			pools.put(orgId, new Pool(route.url(), route.username(), created));
			return created;
		}
	}

	private static boolean sameTarget(Pool pool, Route route) {
		return java.util.Objects.equals(pool.url(), route.url()) && java.util.Objects.equals(pool.username(), route.username());
	}

	private HikariDataSource createPool(Long orgId, Route route, int maxSize) {
		try {
			HikariConfig hikari = new HikariConfig();
			hikari.setPoolName("tenant-" + orgId);
			hikari.setJdbcUrl(route.url());
			hikari.setUsername(route.username());
			if (route.passwordEnc() != null) {
				hikari.setPassword(cipher.getObject().decrypt(route.passwordEnc()));
			}
			hikari.setMaximumPoolSize(maxSize);
			hikari.setMinimumIdle(0);
			hikari.setIdleTimeout(Duration.ofMinutes(10).toMillis());
			hikari.setConnectionTimeout(Duration.ofSeconds(5).toMillis());
			return new HikariDataSource(hikari);
		} catch (RuntimeException e) {
			// Deliberately not logging the exception message: it may echo connection details.
			log.error("Could not open the dedicated database pool for organisation {}: {}", orgId, e.getClass().getSimpleName());
			throw new TenantDatabaseUnavailableException("The organisation's database is unavailable");
		}
	}
}
