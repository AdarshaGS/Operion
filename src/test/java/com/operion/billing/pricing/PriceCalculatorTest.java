package com.operion.billing.pricing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import com.operion.billing.pricing.PriceCalculator.Quote;
import com.operion.common.InvalidRequestException;
import org.junit.jupiter.api.Test;

class PriceCalculatorTest {

	private final PriceList list = PriceListFixtures.list();

	@Test
	void coreIsAddedAutomatically() {
		Quote q = PriceCalculator.quote(list, Set.of(), 500, null);
		assertThat(q.packs()).extracting(PriceCalculator.PackLine::code).containsExactly("CORE");
		assertThat(q.ratePerStudent()).isEqualByComparingTo("100.00");
		assertThat(q.packsAnnual()).isEqualByComparingTo("50000.00");
		assertThat(q.setupFee()).isEqualByComparingTo("10000.00");
	}

	@Test
	void unknownPackIsRejected() {
		assertThatThrownBy(() -> PriceCalculator.quote(list, Set.of("NOPE"), 500, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void studentsAndOverrideAreBounded() {
		assertThatThrownBy(() -> PriceCalculator.quote(list, Set.of(), 0, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PriceCalculator.quote(list, Set.of(), 100_001, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PriceCalculator.quote(list, Set.of(), 10, new BigDecimal("91"))).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PriceCalculator.quote(list, Set.of(), 10, new BigDecimal("-1"))).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void slabAppliesFromItsThresholdAndOverrideBeatsIt() {
		assertThat(PriceCalculator.quote(list, Set.of(), 1999, null).discountPercent()).isEqualByComparingTo("0");
		assertThat(PriceCalculator.quote(list, Set.of(), 2000, null).discountPercent()).isEqualByComparingTo("10");
		assertThat(PriceCalculator.quote(list, Set.of(), 5000, null).discountPercent()).isEqualByComparingTo("10");
		assertThat(PriceCalculator.quote(list, Set.of(), 5000, new BigDecimal("0")).discountPercent()).isEqualByComparingTo("0");
		assertThat(PriceCalculator.quote(list, Set.of(), 100, new BigDecimal("25")).ratePerStudent()).isEqualByComparingTo("75.00");
	}

	@Test
	void ratesRoundHalfUpToThePaise() {
		Quote q = PriceCalculator.quote(list, Set.of("FEES_OPS", "STAFF"), 2000, null); // 10% off
		assertThat(q.packs()).extracting(PriceCalculator.PackLine::agreedPrice).usingComparatorForType(BigDecimal::compareTo, BigDecimal.class)
				.containsExactly(new BigDecimal("90.00"), new BigDecimal("36.00"), new BigDecimal("13.50"));

		// 33.33 x 0.9 = 29.997 -> 30.00
		PriceListPack odd = new PriceListPack("ODD", "Odd", null, false, new BigDecimal("33.33"), 2, Set.of());
		PriceListPack core = new PriceListPack("CORE", "Core", null, true, new BigDecimal("100.00"), 1, Set.of());
		PriceList custom = new PriceList(1, new BigDecimal("0"), new BigDecimal("0"), 3, "t", null, Instant.EPOCH, null, List.of(core, odd),
				List.of(new PriceList.DiscountSlab(1, new BigDecimal("10"))));
		assertThat(PriceCalculator.quote(custom, Set.of("ODD"), 10, null).packs().get(1).agreedPrice()).isEqualByComparingTo("30.00");
	}

	@Test
	void minimumTopUpApplies() {
		Quote q = PriceCalculator.quote(list, Set.of(), 100, null); // 100 x 100 = 10,000 < 20,000
		assertThat(q.packsAnnual()).isEqualByComparingTo("10000.00");
		assertThat(q.minimumTopUp()).isEqualByComparingTo("10000.00");
		assertThat(q.yearlyValue()).isEqualByComparingTo("20000.00");
		Quote big = PriceCalculator.quote(list, Set.of(), 500, null);
		assertThat(big.minimumTopUp()).isEqualByComparingTo("0.00");
		assertThat(big.yearlyValue()).isEqualByComparingTo("50000.00");
	}
}
