package com.operion.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import com.operion.common.TenantContext;
import com.operion.finance.FeeCategory;
import com.operion.finance.FeeCategoryRepository;
import com.operion.finance.FeeCategoryType;
import com.operion.integration.ExternalServiceSecretCipher;
import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.OrganisationDatabase;
import com.operion.organisation.OrganisationDatabaseRepository;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfiguration;
import com.operion.platform.settings.PlatformConfigurationRepository;
import com.operion.platform.settings.PlatformConfigurationService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * End-to-end routing proof with real databases: the shared test school DB (H2 "operion") and a second,
 * separate H2 database standing in for an organisation's dedicated database. Org A has no
 * organisation_database row (shared); org B is DEDICATED + ACTIVE. Requests are routed per TenantContext
 * through the real school EntityManagerFactory, OrganisationConnectionProvider and TenantDataSourceRegistry.
 * Each save/read opens its own session, so TenantContext is set before every repository call.
 */
@SpringBootTest
class DedicatedDatabaseRoutingIntegrationTest {

	private static final long ORG_A = 9101L;
	private static final long ORG_B = 9102L;

	@Autowired private FeeCategoryRepository feeCategoryRepository;
	@Autowired private OrganisationDatabaseRepository organisationDatabaseRepository;
	@Autowired private PlatformConfigurationService configurationService;
	@Autowired private PlatformConfigurationRepository configurationRepository;
	@Autowired private ExternalServiceSecretCipher cipher;
	@Autowired private TenantDataSourceRegistry registry;
	@Autowired private CrossDatabaseLookup crossDatabaseLookup;
	@Autowired private EntityManagerFactory schoolEntityManagerFactory;
	@Autowired @Qualifier("schoolDataSource") private DataSource sharedDataSource;

	private String dedicatedUrl;
	private String key;

	@BeforeEach
	void setUp() throws Exception {
		TenantContext.clear();
		key = "RT" + UUID.randomUUID().toString().replace("-", "");
		dedicatedUrl = "jdbc:h2:mem:dedicated_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1";
		copySchemaToDedicated();
		OrganisationDatabase row = organisationDatabaseRepository.findByOrganisationId(ORG_B)
				.orElseGet(() -> new OrganisationDatabase(ORG_B, DatabaseMode.DEDICATED, DatabaseStatus.ACTIVE));
		row.setMode(DatabaseMode.DEDICATED);
		row.setStatus(DatabaseStatus.ACTIVE);
		row.setJdbcUrl(dedicatedUrl);
		row.setUsername("sa");
		row.setPasswordEnc(cipher.encrypt(""));
		organisationDatabaseRepository.saveAndFlush(row);
		setDedicatedEnabled(true);
		registry.evict(ORG_B);
	}

	@AfterEach
	void tearDown() {
		TenantContext.clear();
		organisationDatabaseRepository.findByOrganisationId(ORG_B).ifPresent(organisationDatabaseRepository::delete);
		setDedicatedEnabled(false);
		registry.evict(ORG_A);
		registry.evict(ORG_B);
	}

	@Test
	void eachOrganisationIsWrittenToItsOwnDatabaseOnly() throws Exception {
		saveAs(ORG_A, "value-a");
		saveAs(ORG_B, "value-b");

		try (Connection shared = sharedConnection()) {
			assertThat(countIn(shared, ORG_A)).isEqualTo(1);
			assertThat(countIn(shared, ORG_B)).isZero();
		}
		try (Connection dedicated = dedicatedConnection()) {
			assertThat(countIn(dedicated, ORG_B)).isEqualTo(1);
			assertThat(countIn(dedicated, ORG_A)).isZero();
		}
	}

	@Test
	void readsAreServedFromTheOrganisationsOwnDatabase() {
		saveAs(ORG_B, "value-b");

		TenantContext.set(ORG_B, null);
		Optional<FeeCategory> asB = feeCategoryRepository.findByCodeIgnoreCase(key);
		assertThat(asB).isPresent();
		assertThat(asB.get().getName()).isEqualTo("value-b");

		TenantContext.set(ORG_A, null);
		assertThat(feeCategoryRepository.findByCodeIgnoreCase(key)).isEmpty();
	}

	@Test
	void switchingDedicatedOffRejectsTheDedicatedOrganisation() {
		saveAs(ORG_B, "value-b");
		setDedicatedEnabled(false);

		TenantContext.set(ORG_B, null);
		assertThatThrownBy(() -> feeCategoryRepository.findByCodeIgnoreCase(key))
				.satisfies(e -> assertThat(causeChain(e)).anyMatch(TenantDatabaseUnavailableException.class::isInstance));

		// The shared organisation is unaffected and never falls back to / from the dedicated database.
		TenantContext.set(ORG_A, null);
		assertThat(feeCategoryRepository.findByCodeIgnoreCase(key)).isEmpty();
	}

	@Test
	void crossDatabaseLookupFindsTheOrganisationInItsDedicatedDatabase() {
		saveAs(ORG_B, "value-b");
		saveAs(ORG_A, "value-a-other");

		// Scalar native lookup, same shape as NotificationRecipientRepository.findOrganisationIdBy...: runs in whatever
		// database the current TenantContext routes to. Only the shared DB is searched first, then each ACTIVE dedicated one.
		Optional<Long> found = crossDatabaseLookup.findOrganisationAcrossDatabases(() -> organisationOwning("value-b"));
		assertThat(found).contains(ORG_B);
		assertThat(TenantContext.getOrganisationId()).isNull();

		Optional<Long> sharedOne = crossDatabaseLookup.findOrganisationAcrossDatabases(() -> organisationOwning("value-a-other"));
		assertThat(sharedOne).contains(ORG_A);

		setDedicatedEnabled(false);
		assertThat(crossDatabaseLookup.findOrganisationAcrossDatabases(() -> organisationOwning("value-b"))).isEmpty();
	}

	// ---- helpers ---------------------------------------------------------------------

	private void saveAs(long orgId, String value) {
		TenantContext.set(orgId, null);
		try {
			feeCategoryRepository.saveAndFlush(new FeeCategory(key, value, null, FeeCategoryType.GENERAL));
		} finally {
			TenantContext.clear();
		}
	}

	/** Native, scalar, unfiltered lookup in the database routed for the current TenantContext. */
	private Optional<Long> organisationOwning(String value) {
		TenantContext.set(TenantContext.getOrganisationId(), null);
		try (EntityManager em = schoolEntityManagerFactory.createEntityManager()) {
			List<?> rows = em.createNativeQuery("select organisation_id from fee_categories where code = ?1 and name = ?2")
					.setParameter(1, key).setParameter(2, value).getResultList();
			return rows.isEmpty() ? Optional.empty() : Optional.of(((Number) rows.get(0)).longValue());
		}
	}

	private Connection sharedConnection() throws Exception {
		return sharedDataSource.getConnection();
	}

	private Connection dedicatedConnection() throws Exception {
		return DriverManager.getConnection(dedicatedUrl, "sa", "");
	}

	private int countIn(Connection connection, long orgId) throws Exception {
		try (PreparedStatement ps = connection
				.prepareStatement("select count(*) from fee_categories where code = ? and organisation_id = ?")) {
			ps.setString(1, key);
			ps.setLong(2, orgId);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

	/** Creates the school schema in the dedicated H2 by replaying the shared test DB's DDL (no data). */
	private void copySchemaToDedicated() throws Exception {
		List<String> ddl = new ArrayList<>();
		try (Connection shared = sharedDataSource.getConnection(); Statement st = shared.createStatement();
				ResultSet rs = st.executeQuery("SCRIPT NODATA NOPASSWORDS")) {
			while (rs.next()) {
				String sql = rs.getString(1);
				if (!sql.startsWith("CREATE USER")) {
					ddl.add(sql);
				}
			}
		}
		try (Connection dedicated = dedicatedConnection(); Statement st = dedicated.createStatement()) {
			for (String sql : ddl) {
				st.execute(sql);
			}
		}
	}

	private void setDedicatedEnabled(boolean enabled) {
		String name = PlatformConfigKey.TENANCY_DEDICATED_ENABLED.keyName();
		Integer version = configurationRepository.findByName(name).map(PlatformConfiguration::getVersion).orElse(null);
		configurationService.update(name, Boolean.toString(enabled), true, null, version);
	}

	private static List<Throwable> causeChain(Throwable t) {
		List<Throwable> chain = new ArrayList<>();
		for (Throwable c = t; c != null && !chain.contains(c); c = c.getCause()) {
			chain.add(c);
		}
		return chain;
	}
}
