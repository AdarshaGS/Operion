package com.operion.platform.crm;

import java.util.List;

/**
 * Narrow seam onto the current published price list, so the CRM does not depend on the billing.pricing package.
 * The pricing package supplies the implementation (a Spring bean); when none exists, walkthrough packs are ignored.
 */
public interface WalkthroughPackCatalogue {

	record Pack(String code, String name, boolean core) {
	}

	/** Packs of the current price list in display order; empty when no price list is published. */
	List<Pack> currentPacks();
}
