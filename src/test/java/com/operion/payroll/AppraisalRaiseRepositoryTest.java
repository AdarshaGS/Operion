package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;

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

/** The raise row round-trips through the schema and there is one per person and cycle. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
class AppraisalRaiseRepositoryTest {

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private AppraisalRaiseRepository repository;

	@BeforeEach
	void setUp() {
		String suffix = String.valueOf(System.nanoTime());
		Organisation org = organisationRepository.save(new Organisation("Org " + suffix, "Org Legal", "o-" + suffix));
		TenantContext.set(org.getId(), 1L);
	}

	@AfterEach
	void tearDown() {
		TenantContext.clear();
	}

	private AppraisalRaise raise(long cycleId, long personId) {
		return new AppraisalRaise(cycleId, personId, 5L, 9L, new BigDecimal("30000.00"), new BigDecimal("36000.50"), LocalDate.of(2027, 6, 1));
	}

	@Test
	void aRaiseIsStoredAndReadBack() {
		repository.saveAndFlush(raise(1L, 11L));

		AppraisalRaise read = repository.findByCycleIdAndPersonId(1L, 11L).orElseThrow();

		assertThat(read.getStaffProfileId()).isEqualTo(5L);
		assertThat(read.getSalaryStructureId()).isEqualTo(9L);
		assertThat(read.getOldBasic()).isEqualByComparingTo("30000");
		assertThat(read.getNewBasic()).isEqualByComparingTo("36000.50");
		assertThat(read.getEffectiveFrom()).isEqualTo(LocalDate.of(2027, 6, 1));
		assertThat(read.getCreatedAt()).isNotNull();
	}

	@Test
	void thereIsOneRaisePerPersonPerCycle() {
		repository.saveAndFlush(raise(1L, 11L));
		repository.saveAndFlush(raise(1L, 12L));
		repository.saveAndFlush(raise(2L, 11L));

		assertThatThrownBy(() -> repository.saveAndFlush(raise(1L, 11L))).isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void theOverrideReasonIsStoredWhenGivenAndNullOtherwise() {
		repository.saveAndFlush(new AppraisalRaise(1L, 11L, 5L, 9L, new BigDecimal("1.00"), new BigDecimal("2.00"), LocalDate.of(2027, 6, 1), "Took over the exam cell"));
		repository.saveAndFlush(raise(1L, 12L));

		assertThat(repository.findByCycleIdAndPersonId(1L, 11L).orElseThrow().getOverrideReason()).isEqualTo("Took over the exam cell");
		assertThat(repository.findByCycleIdAndPersonId(1L, 12L).orElseThrow().getOverrideReason()).isNull();
	}

	@Test
	void theBatchFindersAreLimitedToTheCycleAndThePeopleAsked() {
		repository.saveAndFlush(raise(1L, 11L));
		repository.saveAndFlush(raise(1L, 12L));
		repository.saveAndFlush(raise(2L, 11L));

		assertThat(repository.findByCycleId(1L)).extracting(AppraisalRaise::getPersonId).containsExactlyInAnyOrder(11L, 12L);
		assertThat(repository.findByCycleIdAndPersonIdIn(1L, java.util.List.of(11L, 99L))).extracting(AppraisalRaise::getPersonId).containsExactly(11L);
	}

	@Test
	void anOverrideReasonOfMoreThanFiveHundredCharactersDoesNotFit() {
		assertThatThrownBy(() -> repository.saveAndFlush(new AppraisalRaise(1L, 11L, 5L, 9L, BigDecimal.ONE, BigDecimal.TEN, LocalDate.of(2027, 6, 1), "x".repeat(501))))
				.isInstanceOf(Exception.class);
	}
}
