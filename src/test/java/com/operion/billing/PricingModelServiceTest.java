package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

import com.operion.billing.api.SavePricingModelRequest;
import com.operion.billing.api.SavePricingModelRequest.Slab;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.platform.PlatformAdminRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PricingModelServiceTest {

	@Autowired
	private PricingModelRepository pricingModelRepository;

	@Autowired
	private PlatformAdminRepository platformAdminRepository;

	private PricingModelService service;

	@BeforeEach
	void setUp() {
		pricingModelRepository.deleteAll();
		service = new PricingModelService(pricingModelRepository, platformAdminRepository);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private static Slab slab(String label, int min, Integer max, String price, String setup) {
		return new Slab(label, min, max, new BigDecimal(price), new BigDecimal(setup));
	}

	private static List<Slab> validSlabs() {
		return List.of(slab("Small", 1, 500, "12", "5000"), slab("Medium", 501, 1500, "10", "10000"), slab("Large", 1501, null, "8", "20000"));
	}

	private static SavePricingModelRequest request(String method, List<Slab> slabs) {
		return new SavePricingModelRequest(method, new BigDecimal("20000"), 3, List.of("a note", "  ", "another"), slabs);
	}

	private void assertRejected(SavePricingModelRequest request, String messagePart) {
		assertThatThrownBy(() -> service.save(request)).isInstanceOf(InvalidRequestException.class).hasMessageContaining(messagePart);
	}

	private void assertSlabsRejected(Consumer<List<Slab>> mutate, String messagePart) {
		List<Slab> slabs = new ArrayList<>(validSlabs());
		mutate.accept(slabs);
		assertRejected(request("WHOLE_SCHOOL", slabs), messagePart);
	}

	/** Flyway is off in tests (schema comes from the entities), so run V2 itself against a scratch H2 to prove the seed. */
	@Test
	void migrationSeedsVersionOneWithThreeSlabs() throws Exception {
		try (Connection c = DriverManager.getConnection("jdbc:h2:mem:pricing_seed_check;MODE=MySQL;DB_CLOSE_DELAY=-1")) {
			ScriptUtils.executeSqlScript(c, new ClassPathResource("db/migration/platform/V2__pricing_model.sql"));
			try (Statement st = c.createStatement()) {
				ResultSet model = st.executeQuery("select version, calculation_method, minimum_annual_price, terms_per_year, notes from pricing_models");
				assertThat(model.next()).isTrue();
				assertThat(model.getInt("version")).isEqualTo(1);
				assertThat(model.getString("calculation_method")).isEqualTo("WHOLE_SCHOOL");
				assertThat(model.getBigDecimal("minimum_annual_price")).isEqualByComparingTo("20000");
				assertThat(model.getInt("terms_per_year")).isEqualTo(3);
				assertThat(model.getString("notes").split("\n")).containsExactly(
						"One-time setup fee covers importing students, parents, classes, fee structures and staff from Excel.",
						"SMS, WhatsApp and payment-gateway charges are billed at cost.",
						"All modules are included in every slab.");
				assertThat(model.next()).isFalse();

				ResultSet slabs = st.executeQuery("select label, min_students, max_students, per_student_per_month, setup_fee from pricing_model_slabs order by sort_order");
				String[] labels = { "Up to 500", "501–1,500", "1,500+" };
				int[] mins = { 1, 501, 1501 };
				Integer[] maxes = { 500, 1500, null };
				int[] prices = { 12, 10, 8 };
				int[] setups = { 5000, 10000, 20000 };
				for (int i = 0; i < 3; i++) {
					assertThat(slabs.next()).isTrue();
					assertThat(slabs.getString("label")).isEqualTo(labels[i]);
					assertThat(slabs.getInt("min_students")).isEqualTo(mins[i]);
					int max = slabs.getInt("max_students");
					assertThat(slabs.wasNull() ? null : (Integer) max).isEqualTo(maxes[i]);
					assertThat(slabs.getBigDecimal("per_student_per_month")).isEqualByComparingTo(String.valueOf(prices[i]));
					assertThat(slabs.getBigDecimal("setup_fee")).isEqualByComparingTo(String.valueOf(setups[i]));
				}
				assertThat(slabs.next()).isFalse();
			}
		}
	}

	@Test
	void validSaveCreatesNextVersionAndKeepsThePreviousOne() {
		TenantContext.set(null, 42L);
		PricingModel v1 = service.save(request("WHOLE_SCHOOL", validSlabs()));
		PricingModel v2 = service.save(request("WHOLE_SCHOOL", List.of(slab("All", 1, null, "9", "0"))));

		assertThat(v1.getVersion()).isEqualTo(1);
		assertThat(v2.getVersion()).isEqualTo(2);
		assertThat(v2.getCreatedByPlatformAdminId()).isEqualTo(42L);
		assertThat(service.current().getId()).isEqualTo(v2.getId());
		assertThat(service.current().getSlabs()).hasSize(1);

		List<PricingModel> history = service.history();
		assertThat(history).extracting(PricingModel::getVersion).containsExactly(2, 1);
		PricingModel old = history.get(1);
		assertThat(old.getSlabs()).extracting(PricingModelSlab::getLabel).containsExactly("Small", "Medium", "Large");
		assertThat(old.getNotes()).isEqualTo("a note\nanother");
	}

	@Test
	void perBandMethodSaves() {
		assertThat(service.save(request("PER_BAND", validSlabs())).getCalculationMethod()).isEqualTo(PricingCalculationMethod.PER_BAND);
	}

	@Test
	void rejectsInvalidTopLevelFields() {
		assertRejected(request("MONTHLY", validSlabs()), "WHOLE_SCHOOL or PER_BAND");
		assertRejected(request(null, validSlabs()), "WHOLE_SCHOOL or PER_BAND");
		assertRejected(new SavePricingModelRequest("WHOLE_SCHOOL", new BigDecimal("-1"), 3, List.of(), validSlabs()), "Minimum annual price");
		assertRejected(new SavePricingModelRequest("WHOLE_SCHOOL", new BigDecimal("0"), 0, List.of(), validSlabs()), "Terms per year");
		assertRejected(new SavePricingModelRequest("WHOLE_SCHOOL", new BigDecimal("0"), 13, List.of(), validSlabs()), "Terms per year");
	}

	@Test
	void rejectsInvalidSlabCounts() {
		assertRejected(request("WHOLE_SCHOOL", List.of()), "between 1 and 10 slabs");
		List<Slab> eleven = new ArrayList<>();
		for (int i = 0; i < 10; i++) {
			eleven.add(slab("S" + i, i * 10 + 1, (i + 1) * 10, "1", "0"));
		}
		eleven.add(slab("Top", 101, null, "1", "0"));
		assertRejected(request("WHOLE_SCHOOL", eleven), "between 1 and 10 slabs");
	}

	@Test
	void rejectsInvalidSlabFields() {
		assertSlabsRejected(s -> s.set(0, slab(" ", 1, 500, "12", "5000")), "label is required");
		assertSlabsRejected(s -> s.set(0, slab("x".repeat(51), 1, 500, "12", "5000")), "at most 50");
		assertSlabsRejected(s -> s.set(0, slab("Small", 1, 500, "-1", "5000")), "per-student");
		assertSlabsRejected(s -> s.set(0, slab("Small", 1, 500, "12", "-1")), "setup fee");
	}

	@Test
	void rejectsBrokenRanges() {
		assertSlabsRejected(s -> s.set(0, slab("Small", 2, 500, "12", "5000")), "must be 1");
		assertSlabsRejected(s -> s.set(0, slab("Small", 1, 0, "12", "5000")), "at least the minimum");
		assertSlabsRejected(s -> s.set(1, slab("Medium", 502, 1500, "10", "10000")), "must be 501");
		assertSlabsRejected(s -> s.set(0, slab("Small", 1, null, "12", "5000")), "only the last slab may be open-ended");
		assertSlabsRejected(s -> s.set(2, slab("Large", 1501, 3000, "8", "20000")), "must be open-ended");
	}

	@Test
	void rejectsTooManyOrTooLongNotes() {
		List<String> eleven = new ArrayList<>();
		for (int i = 0; i < 11; i++) {
			eleven.add("note " + i);
		}
		assertRejected(new SavePricingModelRequest("WHOLE_SCHOOL", BigDecimal.ZERO, 3, eleven, validSlabs()), "At most 10 notes");
		assertRejected(new SavePricingModelRequest("WHOLE_SCHOOL", BigDecimal.ZERO, 3, List.of("x".repeat(301)), validSlabs()), "at most 300");
	}
}
