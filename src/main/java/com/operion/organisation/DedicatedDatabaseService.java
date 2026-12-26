package com.operion.organisation;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.persistence.DedicatedDatabaseMigrator;
import com.operion.common.persistence.DedicatedDatabaseMigrator.MigrationResult;
import com.operion.common.persistence.TenantDataSourceRegistry;
import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationService;
import org.springframework.stereotype.Service;

/**
 * Platform-admin management of an organisation's dedicated school database (hybrid tenancy: no row = shared).
 * <p>
 * Deliberately not {@code @Transactional}: the school-data check is a plain JDBC count on the shared database
 * (independent of tenant routing) and the platform repositories save in their own transactions. Audit rows are
 * written with no tenant (the platform plane's context), with the organisation id as the entity id - an audit row
 * stamped with the organisation's own tenant would be routed to its (possibly unavailable) dedicated database.
 * Audit payloads carry mode, status, url and username only; the password is never passed anywhere but the cipher.
 * <p>
 * After {@link #register} succeeds the dedicated database is empty: it has the school schema but no admin user. The
 * organisation's first admin must be created after activation through the existing organisation provisioning path.
 * <p>
 * Existing-data check: an organisation that already has any membership rows in the shared school database is refused
 * (409, use the upgrade runbook). Memberships are a representative table - every provisioned organisation has at
 * least its admin membership. When a non-ACTIVE row already exists (a retry after a failed attempt) the check is
 * skipped, because routing for that organisation no longer reaches the shared database.
 */
@Service
public class DedicatedDatabaseService {

	static final String MYSQL_PREFIX = "jdbc:mysql://";
	/** Connector/J options safe to accept from an admin; anything else (allowLoadLocalInfile, autoDeserialize, ...) is rejected. */
	static final Set<String> ALLOWED_PARAMS = Set.of("usessl", "requiressl", "sslmode", "servertimezone",
			"allowpublickeyretrieval", "characterencoding");

	public record View(Long organisationId, DatabaseMode mode, DatabaseStatus status, String jdbcUrl, String username,
			boolean hasPassword, java.time.Instant createdAt, java.time.Instant updatedAt) {
	}

	public record ConnectionTestResult(boolean ok, String failureType) {
	}

	public record RegisterResult(View database, int migrationsApplied, String failureType) {
	}

	private final OrganisationRepository organisationRepository;
	private final OrganisationDatabaseRepository databaseRepository;
	private final DedicatedDatabaseMigrator migrator;
	private final TenantDataSourceRegistry registry;
	private final ExternalServiceSecretCipher cipher;
	private final PlatformConfigurationService configurationService;
	private final AuditLogService auditLogService;

	public DedicatedDatabaseService(OrganisationRepository organisationRepository,
			OrganisationDatabaseRepository databaseRepository,
			DedicatedDatabaseMigrator migrator, TenantDataSourceRegistry registry, ExternalServiceSecretCipher cipher,
			PlatformConfigurationService configurationService, AuditLogService auditLogService) {
		this.organisationRepository = organisationRepository;
		this.databaseRepository = databaseRepository;
		this.migrator = migrator;
		this.registry = registry;
		this.cipher = cipher;
		this.configurationService = configurationService;
		this.auditLogService = auditLogService;
	}

	public View view(Long orgId) {
		requireOrganisation(orgId);
		return databaseRepository.findByOrganisationId(orgId).map(DedicatedDatabaseService::toView)
				.orElseGet(() -> new View(orgId, DatabaseMode.SHARED, null, null, null, false, null, null));
	}

	/** Tests the given credentials; a blank password means none. Never throws for a connection failure. */
	public ConnectionTestResult testConnection(String jdbcUrl, String username, String password) {
		validateJdbcUrl(jdbcUrl);
		return connect(jdbcUrl, username, password);
	}

	/** Tests the credentials stored for the organisation. */
	public ConnectionTestResult testStoredConnection(Long orgId) {
		requireOrganisation(orgId);
		OrganisationDatabase row = databaseRepository.findByOrganisationId(orgId)
				.orElseThrow(() -> new IllegalArgumentException("Organisation " + orgId + " has no dedicated database"));
		return connect(row.getJdbcUrl(), row.getUsername(), row.getPasswordEnc() == null ? null : cipher.decrypt(row.getPasswordEnc()));
	}

	public RegisterResult register(Long orgId, String jdbcUrl, String username, String password) {
		requireOrganisation(orgId);
		if (!configurationService.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)) {
			throw new IllegalStateException("Dedicated databases are disabled (platform setting tenancy.dedicated.enabled)");
		}
		validateJdbcUrl(jdbcUrl);
		if (username == null || username.isBlank()) {
			throw new InvalidRequestException("Database username is required");
		}
		requireSafeCredentials(username, password);
		OrganisationDatabase existing = databaseRepository.findByOrganisationId(orgId).orElse(null);
		if (existing != null && existing.getStatus() == DatabaseStatus.ACTIVE) {
			throw new IllegalStateException("This organisation already has an active dedicated database");
		}
		// Always: a row left UNAVAILABLE by a refused adopt must not become an empty dedicated school while its data
		// stays in the shared database.
		requireNoSchoolData(orgId);

		OrganisationDatabase row = existing != null ? existing : new OrganisationDatabase(orgId, DatabaseMode.DEDICATED, DatabaseStatus.PROVISIONING);
		row.setMode(DatabaseMode.DEDICATED);
		row.setJdbcUrl(jdbcUrl.trim());
		row.setUsername(username.trim());
		row.setPasswordEnc(password == null || password.isEmpty() ? null : cipher.encrypt(password));
		row.setStatus(DatabaseStatus.PROVISIONING);
		row = databaseRepository.save(row);
		registry.evict(orgId);
		audit(orgId, "DEDICATED_DB_REGISTER", existing == null ? null : snapshot(existing), snapshot(row));

		return migrateAndActivate(row);
	}

	/**
	 * Activates a dedicated database the school's rows were already copied into by hand (upgrade runbook). Skips the
	 * empty-data check of {@link #register}; instead migrates the target to the current school schema and verifies it holds
	 * this organisation's users and no other organisation's. Any failure leaves the row UNAVAILABLE (409 for a data
	 * mismatch, failureType in the result for a migration failure).
	 */
	public RegisterResult adopt(Long orgId, String jdbcUrl, String username, String password) {
		requireOrganisation(orgId);
		if (!configurationService.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)) {
			throw new IllegalStateException("Dedicated databases are disabled (platform setting tenancy.dedicated.enabled)");
		}
		validateJdbcUrl(jdbcUrl);
		if (username == null || username.isBlank()) {
			throw new InvalidRequestException("Database username is required");
		}
		requireSafeCredentials(username, password);
		OrganisationDatabase existing = databaseRepository.findByOrganisationId(orgId).orElse(null);
		if (existing != null && existing.getStatus() == DatabaseStatus.ACTIVE) {
			throw new IllegalStateException("This organisation already has an active dedicated database");
		}
		OrganisationDatabase row = existing != null ? existing : new OrganisationDatabase(orgId, DatabaseMode.DEDICATED, DatabaseStatus.PROVISIONING);
		row.setMode(DatabaseMode.DEDICATED);
		row.setJdbcUrl(jdbcUrl.trim());
		row.setUsername(username.trim());
		row.setPasswordEnc(password == null || password.isEmpty() ? null : cipher.encrypt(password));
		row.setStatus(DatabaseStatus.PROVISIONING);
		row = databaseRepository.save(row);
		registry.evict(orgId);
		audit(orgId, "DEDICATED_DB_ADOPT_START", existing == null ? null : snapshot(existing), snapshot(row));

		MigrationResult migration = migrator.migrate(row);
		if (!migration.success()) {
			return markUnavailable(row, migration.failureType());
		}
		long[] counts;
		try {
			counts = countUsers(row.getJdbcUrl(), row.getUsername(), password, orgId);
		} catch (Exception e) {
			markUnavailable(row, e.getClass().getSimpleName());
			throw new IllegalStateException("Could not verify the dedicated database's data (" + e.getClass().getSimpleName() + ")");
		}
		if (counts[0] == 0) {
			markUnavailable(row, "NoDataForOrganisation");
			throw new IllegalStateException("The target database holds no users for this organisation; copy the school's data first (upgrade runbook)");
		}
		if (counts[1] > 0) {
			markUnavailable(row, "OtherOrganisationData");
			throw new IllegalStateException("The target database holds data for other organisations; a dedicated database must hold only this organisation");
		}
		row.setStatus(DatabaseStatus.ACTIVE);
		row = databaseRepository.save(row);
		registry.evict(orgId);
		Map<String, Object> after = snapshot(row);
		after.put("migrationsApplied", migration.migrationsApplied());
		audit(orgId, "ADOPT", null, after);
		return new RegisterResult(toView(row), migration.migrationsApplied(), null);
	}

	private RegisterResult markUnavailable(OrganisationDatabase row, String failureType) {
		row.setStatus(DatabaseStatus.UNAVAILABLE);
		row = databaseRepository.save(row);
		registry.evict(row.getOrganisationId());
		Map<String, Object> after = snapshot(row);
		after.put("failureType", failureType);
		audit(row.getOrganisationId(), "DEDICATED_DB_ADOPT_FAILED", null, after);
		return new RegisterResult(toView(row), 0, failureType);
	}

	/** Seam for tests: {users for this org, users for other orgs} in the target database, over a short-lived plain connection. */
	long[] countUsers(String jdbcUrl, String username, String password, Long orgId) throws java.sql.SQLException {
		Properties props = new Properties();
		props.setProperty("user", username);
		if (password != null) {
			props.setProperty("password", password);
		}
		props.setProperty("connectTimeout", "5000");
		props.setProperty("socketTimeout", "10000");
		try (Connection c = DriverManager.getConnection(jdbcUrl, props);
				java.sql.PreparedStatement mine = c.prepareStatement("SELECT COUNT(*) FROM users WHERE organisation_id = ?");
				java.sql.PreparedStatement others = c.prepareStatement("SELECT COUNT(*) FROM users WHERE organisation_id <> ?")) {
			mine.setLong(1, orgId);
			others.setLong(1, orgId);
			try (java.sql.ResultSet a = mine.executeQuery(); java.sql.ResultSet b = others.executeQuery()) {
				a.next();
				b.next();
				return new long[] { a.getLong(1), b.getLong(1) };
			}
		}
	}

	public RegisterResult retryMigration(Long orgId) {
		requireOrganisation(orgId);
		OrganisationDatabase row = databaseRepository.findByOrganisationId(orgId)
				.orElseThrow(() -> new IllegalArgumentException("Organisation " + orgId + " has no dedicated database"));
		if (row.getStatus() != DatabaseStatus.UNAVAILABLE) {
			throw new IllegalStateException("Migration can only be retried for an unavailable database");
		}
		row.setStatus(DatabaseStatus.PROVISIONING);
		row = databaseRepository.save(row);
		registry.evict(orgId);
		return migrateAndActivate(row);
	}

	/** Back to the shared database; refused while the dedicated database is ACTIVE because the school's data lives there. */
	public void switchToShared(Long orgId) {
		requireOrganisation(orgId);
		OrganisationDatabase row = databaseRepository.findByOrganisationId(orgId)
				.orElseThrow(() -> new IllegalArgumentException("Organisation " + orgId + " has no dedicated database"));
		if (row.getStatus() == DatabaseStatus.ACTIVE) {
			throw new IllegalStateException("The dedicated database is active and holds this school's data; it cannot be switched back to shared");
		}
		Map<String, Object> before = snapshot(row);
		databaseRepository.delete(row);
		registry.evict(orgId);
		audit(orgId, "DEDICATED_DB_SWITCH_TO_SHARED", before, Map.of("mode", DatabaseMode.SHARED.name()));
	}

	private RegisterResult migrateAndActivate(OrganisationDatabase row) {
		Long orgId = row.getOrganisationId();
		MigrationResult result = migrator.migrate(row);
		String refusal = result.success() ? verifyBeforeActivation(row) : null;
		if (refusal != null) {
			markUnavailable(row, refusal);
			throw new IllegalStateException(switch (refusal) {
				case "OtherOrganisationData" -> "The target database holds data for other organisations; a dedicated database must hold only this organisation";
				case "DataStillInSharedDatabase" -> "This organisation's data is still in the shared database and the target holds none of it; use adopt after copying the data (upgrade runbook)";
				default -> "Could not verify the dedicated database's data before activating it";
			});
		}
		row.setStatus(result.success() ? DatabaseStatus.ACTIVE : DatabaseStatus.UNAVAILABLE);
		row = databaseRepository.save(row);
		registry.evict(orgId);
		Map<String, Object> after = snapshot(row);
		if (result.success()) {
			after.put("migrationsApplied", result.migrationsApplied());
		} else {
			after.put("failureType", result.failureType());
		}
		audit(orgId, result.success() ? "DEDICATED_DB_ACTIVATED" : "DEDICATED_DB_MIGRATION_FAILED", null, after);
		return new RegisterResult(toView(row), result.migrationsApplied(), result.failureType());
	}

	/**
	 * Checks run before any row becomes ACTIVE after a migration (register and retry-migration; adopt has its own):
	 * the target must hold no other organisation's users, and if this organisation still has members in the shared
	 * database the target must already hold this organisation's users. Returns a failure type, or null when it may
	 * be activated. Closes the path where a target refused by adopt was activated by a retry without re-checking.
	 */
	private String verifyBeforeActivation(OrganisationDatabase row) {
		Long orgId = row.getOrganisationId();
		long[] counts;
		long sharedMembers;
		try {
			String password = row.getPasswordEnc() == null ? null : cipher.decrypt(row.getPasswordEnc());
			counts = countUsers(row.getJdbcUrl(), row.getUsername(), password, orgId);
			sharedMembers = countSharedMemberships(orgId);
		} catch (Exception e) {
			return "VerificationFailed";
		}
		if (counts[1] > 0) {
			return "OtherOrganisationData";
		}
		if (counts[0] == 0 && sharedMembers > 0) {
			return "DataStillInSharedDatabase";
		}
		return null;
	}

	private void requireNoSchoolData(Long orgId) {
		long memberships;
		try {
			memberships = countSharedMemberships(orgId);
		} catch (java.sql.SQLException e) {
			throw new IllegalStateException("Cannot verify the organisation has no school data (" + e.getClass().getSimpleName() + ")");
		}
		if (memberships > 0) {
			throw new IllegalStateException("This organisation already has school data in the shared database; move existing schools with the upgrade runbook");
		}
	}

	/**
	 * Seam for tests: membership rows for the organisation in the shared school database, over a plain JDBC query so it
	 * does not depend on tenant routing (which rejects an organisation with no row under tenancy.default_mode=DEDICATED).
	 */
	long countSharedMemberships(Long orgId) throws java.sql.SQLException {
		try (Connection c = registry.sharedDataSource().getConnection();
				java.sql.PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM organisation_memberships WHERE organisation_id = ?")) {
			ps.setLong(1, orgId);
			try (java.sql.ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getLong(1);
			}
		}
	}

	private static void requireSafeCredentials(String username, String password) {
		if (hasLineBreakOrNul(username) || hasLineBreakOrNul(password)) {
			throw new InvalidRequestException("Database username and password must not contain line breaks or NUL characters");
		}
	}

	private static boolean hasLineBreakOrNul(String value) {
		return value != null && (value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0 || value.indexOf('\0') >= 0);
	}

	private void requireOrganisation(Long orgId) {
		if (orgId == null || !organisationRepository.existsById(orgId)) {
			throw new IllegalArgumentException("No organisation with id " + orgId);
		}
	}

	static void validateJdbcUrl(String url) {
		if (url == null || url.isBlank()) {
			throw new InvalidRequestException("JDBC URL is required");
		}
		String trimmed = url.trim();
		if (trimmed.length() > 500 || !trimmed.toLowerCase(Locale.ROOT).startsWith(MYSQL_PREFIX)) {
			throw new InvalidRequestException("JDBC URL must start with jdbc:mysql:// (max 500 characters)");
		}
		String rest = trimmed.substring(MYSQL_PREFIX.length());
		int q = rest.indexOf('?');
		String hostAndPath = q < 0 ? rest : rest.substring(0, q);
		String query = q < 0 ? "" : rest.substring(q + 1);
		int slash = hostAndPath.indexOf('/');
		String host = slash < 0 ? hostAndPath : hostAndPath.substring(0, slash);
		String database = slash < 0 ? "" : hostAndPath.substring(slash + 1);
		if (host.isBlank() || database.isBlank()) {
			throw new InvalidRequestException("JDBC URL must include a host and a database name");
		}
		if (!database.matches("[A-Za-z0-9_$]{1,64}")) {
			throw new InvalidRequestException("JDBC URL database name may contain only letters, digits, _ and $ (max 64)");
		}
		if (host.matches(".*[@(),;=\\s].*") || database.matches(".*[;(),=\\s].*")) {
			throw new InvalidRequestException("JDBC URL must not embed credentials or connection properties in the host or database name");
		}
		if (!query.isEmpty()) {
			for (String pair : query.split("&", -1)) {
				String key = pair.contains("=") ? pair.substring(0, pair.indexOf('=')) : pair;
				if (!ALLOWED_PARAMS.contains(key.trim().toLowerCase(Locale.ROOT))) {
					throw new InvalidRequestException("JDBC URL option '" + key.replaceAll("[^A-Za-z0-9_]", "") + "' is not allowed");
				}
			}
		}
	}

	private ConnectionTestResult connect(String jdbcUrl, String username, String password) {
		Properties props = new Properties();
		props.setProperty("user", username == null ? "" : username);
		if (password != null) {
			props.setProperty("password", password);
		}
		props.setProperty("connectTimeout", "5000");
		props.setProperty("socketTimeout", "5000");
		try (Connection connection = DriverManager.getConnection(jdbcUrl.trim(), props)) {
			return new ConnectionTestResult(connection.isValid(5), null);
		} catch (Exception e) {
			return new ConnectionTestResult(false, e.getClass().getSimpleName());
		}
	}

	private void audit(Long orgId, String action, Object before, Object after) {
		auditLogService.record("OrganisationDatabase", orgId, action, before, after);
	}

	private static Map<String, Object> snapshot(OrganisationDatabase row) {
		Map<String, Object> map = new LinkedHashMap<>();
		map.put("mode", row.getMode().name());
		map.put("status", row.getStatus().name());
		map.put("jdbcUrl", row.getJdbcUrl());
		map.put("username", row.getUsername());
		return map;
	}

	private static View toView(OrganisationDatabase row) {
		return new View(row.getOrganisationId(), row.getMode(), row.getStatus(), row.getJdbcUrl(), row.getUsername(),
				row.getPasswordEnc() != null && !row.getPasswordEnc().isEmpty(), row.getCreatedAt(), row.getUpdatedAt());
	}
}
