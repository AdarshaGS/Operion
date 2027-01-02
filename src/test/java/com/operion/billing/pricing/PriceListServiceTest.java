package com.operion.billing.pricing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.billing.BillingTestConfig;
import com.operion.billing.pricing.PriceListService.PackInput;
import com.operion.billing.pricing.PriceListService.SlabInput;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.platform.crm.WalkthroughPackCatalogue;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Publishing price list versions and the CRM pack catalogue; Flyway is off in H2, so v1 is published through the service. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, BillingTestConfig.class, PriceListService.class, PriceListPackCatalogue.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PriceListServiceTest {

	@Autowired
	private PriceListService service;
	@Autowired
	private PriceListRepository repository;
	@Autowired
	private AuditLogRepository auditLogRepository;
	@Autowired
	private PriceListPackCatalogue catalogue;

	@BeforeEach
	void setUp() {
		repository.deleteAll();
		auditLogRepository.deleteAll();
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private List<PackInput> packsWith(String code, java.util.function.UnaryOperator<PackInput> change) {
		List<PackInput> packs = new ArrayList<>(PriceListFixtures.packs());
		for (int i = 0; i < packs.size(); i++) {
			if (packs.get(i).code().equals(code)) {
				packs.set(i, change.apply(packs.get(i)));
			}
		}
		return packs;
	}

	private void assertRejected(int basedOn, List<PackInput> packs) {
		assertThatThrownBy(() -> service.publish(PriceListFixtures.command(basedOn, packs, List.of(), 3)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void publishCreatesNextVersionAndKeepsThePreviousOne() {
		PriceList v1 = service.publish(PriceListFixtures.command(0));
		PriceList v2 = service.publish(PriceListFixtures.command(1));
		assertThat(v1.getListVersion()).isEqualTo(1);
		assertThat(v2.getListVersion()).isEqualTo(2);
		assertThat(service.current().getListVersion()).isEqualTo(2);
		assertThat(service.get(1).getPacks()).hasSize(5);
		assertThat(service.history()).extracting(PriceList::getListVersion).containsExactly(2, 1);
		assertThatThrownBy(() -> service.get(9)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void staleBasedOnVersionIsAConflict() {
		service.publish(PriceListFixtures.command(0));
		assertThatThrownBy(() -> service.publish(PriceListFixtures.command(0))).isInstanceOf(StaleUpdateException.class);
	}

	@Test
	void exactlyOneCorePackIsRequired() {
		assertRejected(0, packsWith("CORE", p -> new PackInput(p.code(), p.name(), null, false, p.pricePerStudentPerYear(), 1, p.modules())));
		assertRejected(0, packsWith("STAFF", p -> new PackInput(p.code(), p.name(), null, true, p.pricePerStudentPerYear(), 5, p.modules())));
	}

	@Test
	void aModuleInTwoPacksIsRejected() {
		assertRejected(0, packsWith("STORES", p -> new PackInput(p.code(), p.name(), null, false, p.pricePerStudentPerYear(), 4,
				List.of("INVENTORY", "PURCHASE", "SALES", "HR"))));
	}

	@Test
	void anUnassignedModuleIsRejected() {
		assertRejected(0, packsWith("STORES", p -> new PackInput(p.code(), p.name(), null, false, p.pricePerStudentPerYear(), 4,
				List.of("INVENTORY", "PURCHASE"))));
	}

	@Test
	void aPackWhoseDependenciesLeaveItAndCoreIsRejected() {
		// TRANSPORT needs FEES; move FEES out of FEES_OPS into STORES.
		List<PackInput> packs = packsWith("FEES_OPS", p -> new PackInput(p.code(), p.name(), null, false, p.pricePerStudentPerYear(), 3,
				List.of("TRANSPORT", "HOSTEL", "COMMUNICATION", "MESSAGING", "REPORTS")));
		packs = new ArrayList<>(packs);
		for (int i = 0; i < packs.size(); i++) {
			PackInput p = packs.get(i);
			if (p.code().equals("STORES")) {
				packs.set(i, new PackInput(p.code(), p.name(), null, false, p.pricePerStudentPerYear(), 4,
						List.of("INVENTORY", "PURCHASE", "SALES", "FEES")));
			}
		}
		assertRejected(0, packs);
	}

	@Test
	void invalidTermsAndSlabsAreRejected() {
		assertThatThrownBy(() -> service.publish(PriceListFixtures.command(0, PriceListFixtures.packs(), List.of(), 5)))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.publish(PriceListFixtures.command(0, PriceListFixtures.packs(),
				List.of(new SlabInput(100, new BigDecimal("5")), new SlabInput(100, new BigDecimal("6"))), 3)))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.publish(PriceListFixtures.command(0, PriceListFixtures.packs(),
				List.of(new SlabInput(100, new BigDecimal("95"))), 3))).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void publishWritesAnAuditRowWithNoOrganisation() {
		TenantContext.set(77L, 5L);
		PriceList v1 = service.publish(PriceListFixtures.command(0));
		List<AuditLog> audits = auditLogRepository.findAll().stream()
				.filter(a -> a.getEntityType().equals("PriceList") && a.getAction().equals("PUBLISH")).toList();
		assertThat(audits).hasSize(1);
		assertThat(audits.get(0).getEntityId()).isEqualTo(v1.getId());
		assertThat(audits.get(0).getOrganisationId()).isNull();
		assertThat(audits.get(0).getBeforeValue()).contains("0");
		assertThat(audits.get(0).getAfterValue()).contains("1");
		assertThat(TenantContext.getOrganisationId()).isEqualTo(77L);
	}

	@Test
	void catalogueIsEmptyWhenNothingIsPublishedAndListsPacksInOrderOtherwise() {
		assertThat(catalogue.currentPacks()).isEmpty();
		service.publish(PriceListFixtures.command(0));
		assertThat(catalogue.currentPacks()).extracting(WalkthroughPackCatalogue.Pack::code)
				.containsExactly("CORE", "ACADEMICS_PLUS", "FEES_OPS", "STORES", "STAFF");
		assertThat(catalogue.currentPacks()).filteredOn(WalkthroughPackCatalogue.Pack::core).extracting(WalkthroughPackCatalogue.Pack::code)
				.containsExactly("CORE");
	}
}
