package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;

import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Groups, their designations and metric rows are tenant scoped by the entities themselves, against a real schema. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AppraisalGroupRepositoryTest {

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private AppraisalGroupRepository groupRepository;

	@Autowired
	private AppraisalGroupDesignationRepository linkRepository;

	@Autowired
	private KpiDefinitionRepository definitionRepository;

	@AfterEach
	void tearDown() {
		TenantContext.clear();
	}

	private Long organisation(String label) {
		String suffix = label + System.nanoTime();
		return organisationRepository.save(new Organisation("Org " + suffix, "Org Legal", "o-" + suffix)).getId();
	}

	@Test
	void anotherOrganisationsGroupMetricsAndDesignationsAreNotReachable() {
		Long orgA = organisation("a");
		Long orgB = organisation("b");
		TenantContext.set(orgA, 1L);
		AppraisalGroup group = groupRepository.saveAndFlush(new AppraisalGroup("Teachers", false, BigDecimal.valueOf(80), 1, true, null));
		linkRepository.saveAndFlush(new AppraisalGroupDesignation(group.getId(), 10L));
		definitionRepository.saveAndFlush(new KpiDefinition(group.getId(), KpiMetric.STAFF_PRESENCE));
		assertThat(groupRepository.findById(group.getId())).isPresent();

		TenantContext.set(orgB, 1L);

		assertThat(groupRepository.findById(group.getId())).isEmpty();
		assertThat(groupRepository.findAll()).isEmpty();
		assertThat(linkRepository.findByGroupId(group.getId())).isEmpty();
		assertThat(definitionRepository.findByGroupId(group.getId())).isEmpty();
		assertThat(definitionRepository.findByGroupIdAndMetric(group.getId(), KpiMetric.STAFF_PRESENCE)).isEmpty();
	}

	@Test
	void theDefaultGroupIsFoundPerOrganisationAndNamesAreUniquePerOrganisation() {
		Long orgA = organisation("a");
		Long orgB = organisation("b");
		TenantContext.set(orgA, 1L);
		groupRepository.saveAndFlush(AppraisalGroup.newDefault());
		assertThat(groupRepository.findDefault()).get().satisfies(g -> assertThat(g.rules().minScore()).isEqualByComparingTo("80"));

		TenantContext.set(orgB, 1L);
		assertThat(groupRepository.findDefault()).isEmpty();
		groupRepository.saveAndFlush(AppraisalGroup.newDefault());
		assertThat(groupRepository.findDefault()).isPresent();

		assertThatThrownBy(() -> groupRepository.saveAndFlush(AppraisalGroup.newDefault())).isInstanceOf(DataIntegrityViolationException.class);
	}
}
