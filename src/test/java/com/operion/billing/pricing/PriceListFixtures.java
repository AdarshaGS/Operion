package com.operion.billing.pricing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import com.operion.billing.pricing.PriceListService.PackInput;
import com.operion.billing.pricing.PriceListService.PublishPriceListCommand;
import com.operion.billing.pricing.PriceListService.SlabInput;

/** The seeded v1 shape (packs, modules, slab) as plain objects and as a publish command. */
final class PriceListFixtures {

	private PriceListFixtures() {
	}

	static List<PackInput> packs() {
		return new ArrayList<>(List.of(
				new PackInput("CORE", "Core", null, true, new BigDecimal("100.00"), 1,
						List.of("DASHBOARD", "STUDENTS", "ACADEMICS", "ATTENDANCE", "COMPLIANCE")),
				new PackInput("ACADEMICS_PLUS", "Academics+", null, false, new BigDecimal("30.00"), 2,
						List.of("EXAMINATIONS", "LEARNING", "LIBRARY")),
				new PackInput("FEES_OPS", "Fees & operations", null, false, new BigDecimal("40.00"), 3,
						List.of("FEES", "TRANSPORT", "HOSTEL", "COMMUNICATION", "MESSAGING", "REPORTS")),
				new PackInput("STORES", "Stores", null, false, new BigDecimal("10.00"), 4, List.of("INVENTORY", "PURCHASE", "SALES")),
				new PackInput("STAFF", "Staff", null, false, new BigDecimal("15.00"), 5, List.of("HR", "PAYROLL", "PERFORMANCE"))));
	}

	static PublishPriceListCommand command(int basedOn, List<PackInput> packs, List<SlabInput> slabs, int terms) {
		return new PublishPriceListCommand(basedOn, new BigDecimal("20000"), new BigDecimal("10000"), terms, "Prices exclude GST.", "note",
				packs, slabs);
	}

	static PublishPriceListCommand command(int basedOn) {
		return command(basedOn, packs(), List.of(new SlabInput(2000, new BigDecimal("10"))), 3);
	}

	/** In-memory v1 (no database) for the pure calculator tests. */
	static PriceList list() {
		List<PriceListPack> packs = packs().stream()
				.map(p -> new PriceListPack(p.code(), p.name(), p.description(), p.core(), p.pricePerStudentPerYear(), p.sortOrder(),
						Set.copyOf(p.modules())))
				.toList();
		return new PriceList(1, new BigDecimal("20000.00"), new BigDecimal("10000.00"), 3, "terms", null, Instant.EPOCH, null, packs,
				List.of(new PriceList.DiscountSlab(2000, new BigDecimal("10.00"))));
	}
}
