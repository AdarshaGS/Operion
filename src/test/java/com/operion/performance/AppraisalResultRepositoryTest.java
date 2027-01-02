package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import tools.jackson.databind.json.JsonMapper;

/** The frozen-result row round-trips through a real schema: scorecard JSON, acknowledgement, one row per person and cycle. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
class AppraisalResultRepositoryTest {

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private AppraisalCycleRepository cycleRepository;

	@Autowired
	private AppraisalResultRepository repository;

	private final AppraisalResultStoreHolder holder = new AppraisalResultStoreHolder();

	private Long cycleId;

	/** Builds the store lazily once the repository is injected. */
	private final class AppraisalResultStoreHolder {
		AppraisalResultStore store() {
			return new AppraisalResultStore(repository, JsonMapper.builder().build());
		}
	}

	@BeforeEach
	void setUp() {
		String suffix = String.valueOf(System.nanoTime());
		Organisation org = organisationRepository.save(new Organisation("Org " + suffix, "Org Legal", "o-" + suffix));
		TenantContext.set(org.getId(), 1L);
		cycleId = cycleRepository.save(new AppraisalCycle("Year " + suffix, LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31))).getId();
	}

	@AfterEach
	void tearDown() {
		TenantContext.clear();
	}

	private AppraisalResult result(long personId) {
		return holder.store().newResult(cycleId, personId, 82.5, new MetricValue(91.0, 20), 4.0, "Asha Nair", "EMP-1", "Teacher", "Science", 3L,
				new AppraisalResultStore.Frozen(
						List.of(new KpiService.Definition(KpiMetric.STAFF_PRESENCE, true, 2, java.math.BigDecimal.valueOf(95), null)),
						List.of(new KpiService.Cell(KpiMetric.STAFF_PRESENCE, 91.0, 20, 95.8, null)),
						new GroupRules(7L, "Teachers", java.math.BigDecimal.valueOf(80), 1, true, java.math.BigDecimal.valueOf(5)),
						new EligibilityRule.Eligibility(true, List.of())));
	}

	@Test
	void aFrozenResultIsStoredAndReadBackWithItsScorecard() {
		repository.saveAndFlush(result(11L));

		AppraisalResult read = repository.findByCycleIdAndPersonId(cycleId, 11L).orElseThrow();

		assertThat(read.getOverallScore()).isEqualTo(82.5);
		assertThat(read.getPresencePercent()).isEqualTo(91.0);
		assertThat(read.getPresenceSample()).isEqualTo(20);
		assertThat(read.getManagerRating()).isEqualTo(4.0);
		assertThat(read.getPersonName()).isEqualTo("Asha Nair");
		assertThat(read.getCampusId()).isEqualTo(3L);
		var frozen = holder.store().decode(read);
		assertThat(frozen.metrics()).singleElement().satisfies(d -> {
			assertThat(d.metric()).isEqualTo(KpiMetric.STAFF_PRESENCE);
			assertThat(d.weight()).isEqualTo(2);
			assertThat(d.target()).isEqualByComparingTo("95");
		});
		assertThat(frozen.cells()).singleElement().satisfies(c -> assertThat(c.score()).isEqualTo(95.8));
		assertThat(frozen.group().name()).isEqualTo("Teachers");
		assertThat(frozen.group().raisePercent()).isEqualByComparingTo("5");
		assertThat(frozen.eligibility().eligible()).isTrue();
		assertThat(repository.findByCycleId(cycleId)).hasSize(1);
		assertThat(repository.existsByCycleId(cycleId)).isTrue();
	}

	@Test
	void acknowledgementIsStoredOnceAndKeepsTheFirstTime() {
		AppraisalResult saved = repository.saveAndFlush(result(11L));
		Instant first = Instant.parse("2027-04-02T10:00:00Z");
		assertThat(saved.acknowledge(first)).isTrue();
		assertThat(saved.acknowledge(first.plusSeconds(3600))).isFalse();
		repository.saveAndFlush(saved);

		assertThat(repository.findByCycleIdAndPersonId(cycleId, 11L).orElseThrow().getAcknowledgedAt()).isEqualTo(first);
	}

	@Test
	void thereIsOneResultPerPersonPerCycle() {
		repository.saveAndFlush(result(11L));
		repository.saveAndFlush(result(12L));
		assertThat(repository.findByCycleId(cycleId)).hasSize(2);

		assertThatThrownBy(() -> repository.saveAndFlush(result(11L))).isInstanceOf(DataIntegrityViolationException.class);
	}
}
