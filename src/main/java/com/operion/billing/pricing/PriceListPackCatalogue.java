package com.operion.billing.pricing;

import java.util.List;

import com.operion.common.persistence.PlatformTransactional;
import com.operion.platform.crm.WalkthroughPackCatalogue;
import org.springframework.stereotype.Component;

/** Supplies the CRM with the packs of the current price list; empty (never an error) when nothing is published. */
@Component
public class PriceListPackCatalogue implements WalkthroughPackCatalogue {

	private final PriceListRepository repository;

	public PriceListPackCatalogue(PriceListRepository repository) {
		this.repository = repository;
	}

	@Override
	@PlatformTransactional(readOnly = true)
	public List<Pack> currentPacks() {
		return repository.findTopByOrderByListVersionDesc()
				.map(list -> list.getPacks().stream().map(p -> new Pack(p.getCode(), p.getName(), p.isCore())).toList())
				.orElse(List.of());
	}
}
