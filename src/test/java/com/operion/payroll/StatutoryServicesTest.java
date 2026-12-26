package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.ObjectMapper;

/** Statutory settings (effective-dating, slab seeding, validation) and staff statutory details (format validation). */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
class StatutoryServicesTest {

	@Autowired private PayrollStatutorySettingsRepository settingsRepository;
	@Autowired private PtSlabRepository slabRepository;
	@Autowired private StaffStatutoryDetailRepository detailRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;

	private StatutorySettingsService settings;
	private StaffStatutoryDetailService details;
	private StaffProfile asha;

	@BeforeEach
	void setUp() {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", "st-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), 11L);
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		settings = new StatutorySettingsService(settingsRepository, slabRepository, audit);
		details = new StaffStatutoryDetailService(detailRepository, audit);
		Designation designation = designationRepository.save(new Designation("Teacher"));
		asha = staffProfileRepository.save(new StaffProfile(personRepository.save(new Person("Asha", "Rao")), null, "EMP-1",
				designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private static StatutoryCalculator.Settings on(String ptState, boolean pt) {
		StatutoryCalculator.Settings d = StatutoryCalculator.Settings.disabled();
		return new StatutoryCalculator.Settings(true, true, pt, d.pfEmployeeRate(), d.pfEmployerRate(), d.pfWageCeiling(), true,
				d.esiEmployeeRate(), d.esiEmployerRate(), d.esiWageThreshold(), ptState);
	}

	@Test
	void anOrganisationWithNoSettingsHasEverythingDisabled() {
		StatutorySettingsService.Effective effective = settings.effectiveFor(YearMonth.of(2026, 3));
		assertThat(effective.effectiveFrom()).isNull();
		assertThat(effective.settings().anyEnabled()).isFalse();
		assertThat(effective.settings().pfEmployeeRate()).isEqualByComparingTo("12.00");
	}

	@Test
	void eachMonthUsesTheLatestVersionEffectiveOnOrBeforeIt() {
		settings.save(LocalDate.of(2026, 1, 1), on(null, false));
		StatutoryCalculator.Settings off = StatutoryCalculator.Settings.disabled();
		settings.save(LocalDate.of(2026, 4, 1), off);

		assertThat(settings.effectiveFor(YearMonth.of(2025, 12)).settings().anyEnabled()).isFalse();
		assertThat(settings.effectiveFor(YearMonth.of(2026, 3)).settings().pfEnabled()).isTrue();
		assertThat(settings.effectiveFor(YearMonth.of(2026, 4)).settings().pfEnabled()).isFalse();
		assertThat(settings.versions()).containsExactly(LocalDate.of(2026, 4, 1), LocalDate.of(2026, 1, 1));
	}

	@Test
	void savingTheSameEffectiveDateReplacesThatVersion() {
		settings.save(LocalDate.of(2026, 1, 1), on(null, false));
		settings.save(LocalDate.of(2026, 1, 1), StatutoryCalculator.Settings.disabled());
		assertThat(settings.versions()).hasSize(1);
		assertThat(settings.effectiveFor(YearMonth.of(2026, 2)).settings().pfEnabled()).isFalse();
	}

	@Test
	void choosingABuiltInStateSeedsItsSlabsOnceAndCanonicalisesTheName() {
		settings.save(LocalDate.of(2026, 1, 1), on("karnataka", true));

		StatutorySettingsService.Effective effective = settings.effectiveFor(YearMonth.of(2026, 2));
		assertThat(effective.settings().ptState()).isEqualTo("Karnataka");
		assertThat(effective.slabs()).hasSize(2);
		settings.save(LocalDate.of(2026, 4, 1), on("Karnataka", true));
		assertThat(slabRepository.findAll()).hasSize(2);
	}

	@Test
	void slabsCanBeReplacedForANewEffectiveDateAndAreValidated() {
		settings.save(LocalDate.of(2026, 1, 1), on("Telangana", true));
		List<StatutoryCalculator.Slab> next = List.of(new StatutoryCalculator.Slab(new BigDecimal("0"), null, new BigDecimal("100"), null, null));
		settings.saveSlabs(LocalDate.of(2026, 4, 1), next);

		assertThat(settings.slabsFor("Telangana", LocalDate.of(2026, 3, 1))).hasSize(3);
		assertThat(settings.slabsFor("Telangana", LocalDate.of(2026, 4, 1))).hasSize(1);

		List<StatutoryCalculator.Slab> overlapping = List.of(
				new StatutoryCalculator.Slab(new BigDecimal("0"), new BigDecimal("100"), BigDecimal.ZERO, null, null),
				new StatutoryCalculator.Slab(new BigDecimal("100"), null, BigDecimal.TEN, null, null));
		assertThatThrownBy(() -> settings.saveSlabs(LocalDate.of(2026, 6, 1), overlapping))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("overlap");
		assertThatThrownBy(() -> settings.saveSlabs(LocalDate.of(2026, 6, 1),
				List.of(new StatutoryCalculator.Slab(BigDecimal.ZERO, null, BigDecimal.TEN, 13, BigDecimal.ONE))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("month override");
	}

	@Test
	void settingsAreValidated() {
		assertThatThrownBy(() -> settings.save(LocalDate.of(2026, 1, 15), on(null, false)))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("1st of a month");
		assertThatThrownBy(() -> settings.save(LocalDate.of(2026, 1, 1), on(null, true)))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("state");
		StatutoryCalculator.Settings d = StatutoryCalculator.Settings.disabled();
		StatutoryCalculator.Settings badRate = new StatutoryCalculator.Settings(true, false, false, new BigDecimal("120"),
				d.pfEmployerRate(), d.pfWageCeiling(), true, d.esiEmployeeRate(), d.esiEmployerRate(), d.esiWageThreshold(), null);
		assertThatThrownBy(() -> settings.save(LocalDate.of(2026, 1, 1), badRate))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("PF employee rate");
		assertThatThrownBy(() -> settings.saveSlabs(LocalDate.of(2026, 1, 1), List.of()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("state");
	}

	@Test
	void staffDetailsAreStoredNormalisedAndUpdatedInPlace() {
		StaffStatutoryDetail saved = details.upsert(asha, " abcde1234f ", "123456789012", "12345678901234567", false, null, null);
		assertThat(saved.getPan()).isEqualTo("ABCDE1234F");
		assertThat(saved.getTaxRegime()).isEqualTo("NEW");

		details.upsert(asha, null, true, null, false, null, false, true, "old", new BigDecimal("150000"));
		assertThat(detailRepository.findAll()).hasSize(1);
		StaffStatutoryDetail updated = details.find(asha.getId()).orElseThrow();
		assertThat(updated.getPan()).isNull();
		assertThat(updated.getUan()).isEqualTo("123456789012");
		assertThat(updated.isPfOptOut()).isTrue();
		assertThat(updated.getTaxRegime()).isEqualTo("OLD");
	}

	@Test
	void identifierFormatsAreValidated() {
		assertThatThrownBy(() -> details.upsert(asha, "ABCDE12345", null, null, false, null, null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("PAN");
		assertThatThrownBy(() -> details.upsert(asha, null, "12345", null, false, null, null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("UAN");
		assertThatThrownBy(() -> details.upsert(asha, null, null, "123", false, null, null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("ESI number");
		assertThatThrownBy(() -> details.upsert(asha, null, null, null, false, "MIXED", null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("regime");
		assertThatThrownBy(() -> details.upsert(asha, null, null, null, false, null, new BigDecimal("-1")))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("negative");
	}

	@Test
	void aNullOrBlankIdentifierLeavesTheStoredOneAndOnlyAnExplicitClearErasesIt() {
		details.upsert(asha, "ABCDE1234F", "123456789012", "12345678901234567", false, null, null);

		details.upsert(asha, null, "", null, true, "NEW", null);
		StaffStatutoryDetail unchanged = details.find(asha.getId()).orElseThrow();
		assertThat(unchanged.getPan()).isEqualTo("ABCDE1234F");
		assertThat(unchanged.getUan()).isEqualTo("123456789012");
		assertThat(unchanged.getEsiNumber()).isEqualTo("12345678901234567");
		assertThat(unchanged.isPfOptOut()).isTrue();

		details.upsert(asha, null, true, null, false, null, true, true, "NEW", null);
		StaffStatutoryDetail cleared = details.find(asha.getId()).orElseThrow();
		assertThat(cleared.getPan()).isNull();
		assertThat(cleared.getUan()).isEqualTo("123456789012");
		assertThat(cleared.getEsiNumber()).isNull();
	}

	@Test
	void seededDefaultSlabsAreDatedFarBackSoBackDatedSettingsStillFindThem() {
		settings.save(LocalDate.of(2026, 6, 1), on("Karnataka", true));
		assertThat(slabRepository.findAll()).allSatisfy(slab -> assertThat(slab.getEffectiveFrom()).isEqualTo(LocalDate.of(2000, 1, 1)));

		settings.save(LocalDate.of(2026, 1, 1), on("Karnataka", true));

		assertThat(settings.effectiveFor(YearMonth.of(2026, 2)).slabs()).hasSize(2);
	}

	@Test
	void slabsAreSavedForThePtStateInForceAtTheirEffectiveDate() {
		settings.save(LocalDate.of(2026, 1, 1), on("Telangana", true));
		settings.save(LocalDate.of(2026, 7, 1), on("Karnataka", true));
		List<StatutoryCalculator.Slab> custom = List.of(new StatutoryCalculator.Slab(new BigDecimal("0"), null, new BigDecimal("100"), null, null));

		settings.saveSlabs(LocalDate.of(2026, 2, 1), custom);

		// The latest settings say Karnataka, but February 2026 was Telangana.
		assertThat(settings.slabsFor("Telangana", LocalDate.of(2026, 2, 1))).hasSize(1);
		assertThat(settings.slabsFor("Karnataka", LocalDate.of(2026, 2, 1))).hasSize(2);
	}
}
