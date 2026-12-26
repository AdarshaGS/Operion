package com.operion.organisation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.common.persistence.DedicatedDatabaseMigrator;
import com.operion.common.persistence.DedicatedDatabaseMigrator.MigrationResult;
import com.operion.common.persistence.TenantDataSourceRegistry;
import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigurationService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class DedicatedDatabaseServiceTest {

	private static final Long ORG = 7L;
	private static final String URL = "jdbc:mysql://db.example.com:3306/school7?useSSL=true&serverTimezone=UTC";
	private static final String PASSWORD = "s3cret-pass-word";

	private final OrganisationRepository organisations = mock(OrganisationRepository.class);
	private final OrganisationDatabaseRepository databases = mock(OrganisationDatabaseRepository.class);
	private final DedicatedDatabaseMigrator migrator = mock(DedicatedDatabaseMigrator.class);
	private final TenantDataSourceRegistry registry = mock(TenantDataSourceRegistry.class);
	private final ExternalServiceSecretCipher cipher = new ExternalServiceSecretCipher("unit-test-secret-key");
	private final PlatformConfigurationService config = mock(PlatformConfigurationService.class);
	private final AuditLogService audit = mock(AuditLogService.class);
	private DedicatedDatabaseService service;

	@BeforeEach
	void setUp() throws Exception {
		service = spy(new DedicatedDatabaseService(organisations, databases, migrator, registry, cipher, config, audit));
		when(organisations.existsById(ORG)).thenReturn(true);
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(true);
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.empty());
		when(databases.save(any(OrganisationDatabase.class))).thenAnswer(i -> i.getArgument(0));
		doReturn(0L).when(service).countSharedMemberships(ORG);
		doReturn(new long[] { 0, 0 }).when(service).countUsers(any(), any(), any(), any());
		TenantContext.set(null, 1L);
	}

	@AfterEach
	void clear() {
		TenantContext.clear();
	}

	@Test
	void registerHappyPathActivatesEvictsAndAuditsWithoutThePassword() {
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(12));

		DedicatedDatabaseService.RegisterResult result = service.register(ORG, URL, "school_user", PASSWORD);

		assertThat(result.database().status()).isEqualTo(DatabaseStatus.ACTIVE);
		assertThat(result.database().mode()).isEqualTo(DatabaseMode.DEDICATED);
		assertThat(result.database().hasPassword()).isTrue();
		assertThat(result.migrationsApplied()).isEqualTo(12);
		assertThat(result.toString()).doesNotContain(PASSWORD);
		verify(registry, atLeast(2)).evict(ORG);

		ArgumentCaptor<Object> payloads = ArgumentCaptor.forClass(Object.class);
		verify(audit, atLeast(2)).record(eq("OrganisationDatabase"), eq(ORG), anyString(), any(), payloads.capture());
		payloads.getAllValues().forEach(p -> assertThat(String.valueOf(p)).doesNotContain(PASSWORD));
		assertThat(TenantContext.getOrganisationId()).isNull(); // restored after the data check
	}

	@Test
	void passwordIsStoredEncrypted() {
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(1));
		service.register(ORG, URL, "school_user", PASSWORD);

		ArgumentCaptor<OrganisationDatabase> saved = ArgumentCaptor.forClass(OrganisationDatabase.class);
		verify(databases, atLeastOnce()).save(saved.capture());
		String stored = saved.getValue().getPasswordEnc();
		assertThat(stored).isNotBlank().isNotEqualTo(PASSWORD).doesNotContain(PASSWORD);
		assertThat(cipher.decrypt(stored)).isEqualTo(PASSWORD);
	}

	@Test
	void migratorFailureLeavesTheDatabaseUnavailableWithTheFailureType() {
		when(migrator.migrate(any())).thenReturn(MigrationResult.failed("FlywayException"));

		DedicatedDatabaseService.RegisterResult result = service.register(ORG, URL, "school_user", PASSWORD);

		assertThat(result.database().status()).isEqualTo(DatabaseStatus.UNAVAILABLE);
		assertThat(result.failureType()).isEqualTo("FlywayException");
		verify(registry, atLeast(2)).evict(ORG);
	}

	@Test
	void registerIsRefusedWhenDedicatedTenancyIsSwitchedOff() {
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(false);

		assertThatThrownBy(() -> service.register(ORG, URL, "u", PASSWORD))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("tenancy.dedicated.enabled");
		verify(databases, never()).save(any());
	}

	@Test
	void registerIsRefusedWhenTheOrganisationAlreadyHasSchoolData() throws Exception {
		doReturn(3L).when(service).countSharedMemberships(ORG);

		assertThatThrownBy(() -> service.register(ORG, URL, "u", PASSWORD))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("upgrade runbook");
		verify(databases, never()).save(any());
		assertThat(TenantContext.getOrganisationId()).isNull();
	}

	@Test
	void unknownOrganisationIsNotFound() {
		assertThatThrownBy(() -> service.register(99L, URL, "u", PASSWORD)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void nonMysqlOrMalformedUrlsAreRejected() {
		for (String bad : new String[] { "jdbc:postgresql://h/db", "jdbc:h2:mem:x", "mysql://h/db", "jdbc:mysql://h", "jdbc:mysql:///db",
				"jdbc:mysql://user:pw@h/db", "jdbc:mysql://address=(host=h)/db", "" }) {
			assertThatThrownBy(() -> service.register(ORG, bad, "u", PASSWORD)).as(bad).isInstanceOf(InvalidRequestException.class);
		}
	}

	@Test
	void dangerousConnectorOptionsAreRejected() {
		for (String bad : new String[] { "jdbc:mysql://h/db?allowLoadLocalInfile=true", "jdbc:mysql://h/db?useSSL=true&autoDeserialize=true",
				"jdbc:mysql://h/db?AUTODESERIALIZE=true", "jdbc:mysql://h/db?queryInterceptors=x", "jdbc:mysql://h/db?useSSL=true&flag" }) {
			assertThatThrownBy(() -> service.register(ORG, bad, "u", PASSWORD)).as(bad).isInstanceOf(InvalidRequestException.class);
			assertThatThrownBy(() -> service.adopt(ORG, bad, "u", PASSWORD)).as(bad).isInstanceOf(InvalidRequestException.class);
		}
		verify(databases, never()).save(any());
	}

	@Test
	void testConnectionRejectsBadUrlsAndReportsOnlyTheFailureClass() {
		assertThatThrownBy(() -> service.testConnection("jdbc:mysql://h/db?allowLoadLocalInfile=true", "u", "p"))
				.isInstanceOf(InvalidRequestException.class);

		DedicatedDatabaseService.ConnectionTestResult result = service.testConnection("jdbc:mysql://127.0.0.1:1/db", "u", PASSWORD);
		assertThat(result.ok()).isFalse();
		assertThat(result.failureType()).isNotBlank();
		assertThat(result.toString()).doesNotContain(PASSWORD);
	}

	@Test
	void switchToSharedOnAnActiveDatabaseIsRefused() {
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row(DatabaseStatus.ACTIVE)));

		assertThatThrownBy(() -> service.switchToShared(ORG)).isInstanceOf(IllegalStateException.class);
		verify(databases, never()).delete(any());
	}

	@Test
	void switchToSharedOnAnUnavailableDatabaseDeletesTheRowAndEvicts() {
		OrganisationDatabase row = row(DatabaseStatus.UNAVAILABLE);
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));

		service.switchToShared(ORG);

		verify(databases).delete(row);
		verify(registry).evict(ORG);
		verify(audit).record(eq("OrganisationDatabase"), eq(ORG), eq("DEDICATED_DB_SWITCH_TO_SHARED"), any(), any());
	}

	@Test
	void retryMigrationActivatesAnUnavailableDatabaseAndRefusesOthers() {
		OrganisationDatabase row = row(DatabaseStatus.UNAVAILABLE);
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(5));

		assertThat(service.retryMigration(ORG).database().status()).isEqualTo(DatabaseStatus.ACTIVE);

		assertThatThrownBy(() -> service.retryMigration(ORG)).isInstanceOf(IllegalStateException.class);
	}

	@Test
	void retryMigrationRefusesATargetHoldingOtherOrganisationsData() throws Exception {
		OrganisationDatabase row = row(DatabaseStatus.UNAVAILABLE); // e.g. left by a refused adopt
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(0));
		doReturn(new long[] { 40, 2 }).when(service).countUsers(any(), any(), any(), any());

		assertThatThrownBy(() -> service.retryMigration(ORG)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("other organisations");
		assertThat(row.getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
	}

	@Test
	void retryMigrationRefusesAnEmptyTargetWhileTheSchoolsDataIsStillShared() throws Exception {
		OrganisationDatabase row = row(DatabaseStatus.UNAVAILABLE);
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(0));
		doReturn(5L).when(service).countSharedMemberships(ORG);

		assertThatThrownBy(() -> service.retryMigration(ORG)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("still in the shared database");
		assertThat(row.getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
	}

	@Test
	void retryMigrationActivatesATargetThatAlreadyHoldsThisSchoolsData() throws Exception {
		OrganisationDatabase row = row(DatabaseStatus.UNAVAILABLE);
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(0));
		doReturn(5L).when(service).countSharedMemberships(ORG);
		doReturn(new long[] { 12, 0 }).when(service).countUsers(any(), any(), any(), any());

		assertThat(service.retryMigration(ORG).database().status()).isEqualTo(DatabaseStatus.ACTIVE);
	}

	@Test
	void retryMigrationWithAnUndecryptablePasswordLeavesTheRowUnavailable() throws Exception {
		OrganisationDatabase row = row(DatabaseStatus.UNAVAILABLE);
		row.setPasswordEnc("not-valid-ciphertext");
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(0));

		assertThatThrownBy(() -> service.retryMigration(ORG)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("Could not verify");
		assertThat(row.getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
	}

	@Test
	void registerOverAFailedAdoptRowStillChecksTheSharedDatabase() throws Exception {
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row(DatabaseStatus.UNAVAILABLE)));
		doReturn(5L).when(service).countSharedMemberships(ORG);

		assertThatThrownBy(() -> service.register(ORG, URL, "u", PASSWORD)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already has school data");
		verify(migrator, never()).migrate(any());
	}

	@Test
	void viewNeverExposesThePasswordAndDefaultsToSharedWithoutARow() {
		assertThat(service.view(ORG).mode()).isEqualTo(DatabaseMode.SHARED);

		OrganisationDatabase row = row(DatabaseStatus.ACTIVE);
		row.setPasswordEnc(cipher.encrypt(PASSWORD));
		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(row));
		DedicatedDatabaseService.View view = service.view(ORG);
		assertThat(view.hasPassword()).isTrue();
		assertThat(view.toString()).doesNotContain(PASSWORD).doesNotContain(row.getPasswordEnc());
	}

	@Test
	void adoptHappyPathActivatesWithoutTheEmptyDataCheckAndAuditsWithoutThePassword() throws Exception {
		doReturn(50L).when(service).countSharedMemberships(ORG); // register would refuse; adopt must not look
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(3));
		doReturn(new long[] { 40, 0 }).when(service).countUsers(anyString(), anyString(), any(), anyLong());

		DedicatedDatabaseService.RegisterResult result = service.adopt(ORG, URL, "school_user", PASSWORD);

		assertThat(result.database().status()).isEqualTo(DatabaseStatus.ACTIVE);
		verify(service, never()).countSharedMemberships(any());
		verify(registry, atLeast(2)).evict(ORG);
		ArgumentCaptor<Object> payloads = ArgumentCaptor.forClass(Object.class);
		verify(audit).record(eq("OrganisationDatabase"), eq(ORG), eq("ADOPT"), any(), payloads.capture());
		assertThat(String.valueOf(payloads.getValue())).doesNotContain(PASSWORD);
	}

	@Test
	void adoptIsRefusedWhenDedicatedTenancyIsSwitchedOff() {
		when(config.getBoolean(PlatformConfigKey.TENANCY_DEDICATED_ENABLED)).thenReturn(false);

		assertThatThrownBy(() -> service.adopt(ORG, URL, "u", PASSWORD)).isInstanceOf(IllegalStateException.class);
		verify(databases, never()).save(any());
	}

	@Test
	void adoptIsRefusedAndLeavesUnavailableWhenTheTargetHoldsOtherOrganisations() throws Exception {
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(0));
		doReturn(new long[] { 40, 2 }).when(service).countUsers(anyString(), anyString(), any(), anyLong());

		assertThatThrownBy(() -> service.adopt(ORG, URL, "u", PASSWORD))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("other organisations");
		ArgumentCaptor<OrganisationDatabase> saved = ArgumentCaptor.forClass(OrganisationDatabase.class);
		verify(databases, atLeastOnce()).save(saved.capture());
		assertThat(saved.getValue().getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
	}

	@Test
	void adoptIsRefusedAndLeavesUnavailableWhenTheTargetHasNoDataForThisOrganisation() throws Exception {
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(0));
		doReturn(new long[] { 0, 0 }).when(service).countUsers(anyString(), anyString(), any(), anyLong());

		assertThatThrownBy(() -> service.adopt(ORG, URL, "u", PASSWORD))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("no users for this organisation");
		ArgumentCaptor<OrganisationDatabase> saved = ArgumentCaptor.forClass(OrganisationDatabase.class);
		verify(databases, atLeastOnce()).save(saved.capture());
		assertThat(saved.getValue().getStatus()).isEqualTo(DatabaseStatus.UNAVAILABLE);
	}

	@Test
	void adoptMigratorFailureLeavesUnavailableWithTheFailureType() throws Exception {
		when(migrator.migrate(any())).thenReturn(MigrationResult.failed("FlywayException"));

		DedicatedDatabaseService.RegisterResult result = service.adopt(ORG, URL, "u", PASSWORD);

		assertThat(result.database().status()).isEqualTo(DatabaseStatus.UNAVAILABLE);
		assertThat(result.failureType()).isEqualTo("FlywayException");
		verify(service, never()).countUsers(anyString(), anyString(), any(), anyLong());
	}

	private static OrganisationDatabase row(DatabaseStatus status) {
		OrganisationDatabase row = new OrganisationDatabase(ORG, DatabaseMode.DEDICATED, status);
		row.setJdbcUrl(URL);
		row.setUsername("school_user");
		return row;
	}

	@Test
	void registerAndAdoptRejectCredentialsWithLineBreaksOrNul() {
		for (String bad : new String[] { "pw\n[mysqldump]\nresult-file=/x", "pw\r", "pw\0" }) {
			assertThatThrownBy(() -> service.register(ORG, URL, "u", bad)).isInstanceOf(InvalidRequestException.class)
					.hasMessageContaining("line breaks");
			assertThatThrownBy(() -> service.adopt(ORG, URL, "u", bad)).isInstanceOf(InvalidRequestException.class)
					.hasMessageContaining("line breaks");
		}
		assertThatThrownBy(() -> service.register(ORG, URL, "u\nx", PASSWORD)).isInstanceOf(InvalidRequestException.class);
		verify(databases, never()).save(any());
	}

	@Test
	void validateJdbcUrlRestrictsTheDatabaseName() {
		for (String bad : new String[] { "jdbc:mysql://h/--all-databases", "jdbc:mysql://h/-r.evil", "jdbc:mysql://h/a.b" }) {
			assertThatThrownBy(() -> DedicatedDatabaseService.validateJdbcUrl(bad)).isInstanceOf(InvalidRequestException.class)
					.hasMessageContaining("database name may contain only");
		}
		DedicatedDatabaseService.validateJdbcUrl("jdbc:mysql://h:3306/operion_school");
	}

	@Test
	void registerChecksSchoolDataWithoutTenantRoutingAndWhenAnExistingRowIsShared() throws Exception {
		when(migrator.migrate(any())).thenReturn(MigrationResult.succeeded(1));
		service.register(ORG, URL, "u", PASSWORD);
		verify(service, atLeastOnce()).countSharedMemberships(ORG);

		when(databases.findByOrganisationId(ORG)).thenReturn(Optional.of(new OrganisationDatabase(ORG, DatabaseMode.SHARED, DatabaseStatus.PROVISIONING)));
		doReturn(5L).when(service).countSharedMemberships(ORG);
		assertThatThrownBy(() -> service.register(ORG, URL, "u", PASSWORD)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("upgrade runbook");
	}
}
