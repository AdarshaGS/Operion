package com.operion.common.persistence;

import java.time.Duration;

import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.organisation.OrganisationDatabase;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.springframework.stereotype.Component;

/**
 * Runs the school Flyway migrations ({@code classpath:db/migration/school}, the same set and settings as the
 * shared school database) against one organisation's dedicated database. A short-lived connection pool is built from
 * the organisation_database row (the password is decrypted with {@link ExternalServiceSecretCipher}, never logged)
 * and closed again, so this is independent of {@link TenantDataSourceRegistry} and of application startup; startup
 * migration ({@link DedicatedDatabaseStartupMigration}) and provisioning both call it.
 * <p>
 * Never throws for a failed migration: the result carries only the exception class name, because exception messages
 * can echo connection details. Note that {@code V1__school_baseline.sql} creates and grants the {@code reporting_ro}
 * user ({@code CREATE USER IF NOT EXISTS} + {@code GRANT}); on a dedicated database whose user lacks those privileges
 * the baseline migration fails, which is expected and leaves the organisation UNAVAILABLE.
 */
@Component
public class DedicatedDatabaseMigrator {

	/** Outcome of one migration run; {@code failureType} is an exception class name, never a message. */
	public record MigrationResult(boolean success, int migrationsApplied, String failureType) {

		public static MigrationResult succeeded(int migrationsApplied) {
			return new MigrationResult(true, migrationsApplied, null);
		}

		public static MigrationResult failed(String failureType) {
			return new MigrationResult(false, 0, failureType);
		}
	}

	private final ExternalServiceSecretCipher cipher;

	public DedicatedDatabaseMigrator(ExternalServiceSecretCipher cipher) {
		this.cipher = cipher;
	}

	public MigrationResult migrate(OrganisationDatabase row) {
		try (HikariDataSource dataSource = openDataSource(row)) {
			MigrateResult result = Flyway.configure().dataSource(dataSource).locations("classpath:db/migration/school")
					.placeholderReplacement(false).load().migrate();
			return MigrationResult.succeeded(result.migrationsExecuted);
		} catch (RuntimeException e) {
			return MigrationResult.failed(e.getClass().getSimpleName());
		}
	}

	private HikariDataSource openDataSource(OrganisationDatabase row) {
		HikariConfig hikari = new HikariConfig();
		hikari.setPoolName("tenant-migrate-" + row.getOrganisationId());
		hikari.setJdbcUrl(row.getJdbcUrl());
		hikari.setUsername(row.getUsername());
		if (row.getPasswordEnc() != null) {
			hikari.setPassword(cipher.decrypt(row.getPasswordEnc()));
		}
		hikari.setMaximumPoolSize(2);
		hikari.setMinimumIdle(0);
		hikari.setConnectionTimeout(Duration.ofSeconds(10).toMillis());
		hikari.setInitializationFailTimeout(-1); // do not fail in the constructor; Flyway reports the connection error
		return new HikariDataSource(hikari);
	}
}
