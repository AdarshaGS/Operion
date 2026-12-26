package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.operion.common.InvalidRequestException;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class GstCalculatorTest {

	private static BigDecimal d(String v) {
		return new BigDecimal(v);
	}

	private static GstCalculator.LineInput line(String qty, String price, String discount, String rate) {
		return new GstCalculator.LineInput(d(qty), d(price), d(discount), d(rate));
	}

	@Test
	void workedExampleIntra() {
		var r = GstCalculator.calculate(SupplyType.INTRA, List.of(line("120", "83.33", "0", "18")));
		assertThat(r.taxableTotal()).isEqualByComparingTo("9999.60");
		assertThat(r.cgstTotal()).isEqualByComparingTo("899.96");
		assertThat(r.sgstTotal()).isEqualByComparingTo("899.96");
		assertThat(r.igstTotal()).isEqualByComparingTo("0.00");
		assertThat(r.exactTotal()).isEqualByComparingTo("11799.52");
		assertThat(r.roundOff()).isEqualByComparingTo("0.48");
		assertThat(r.grandTotal()).isEqualByComparingTo("11800.00");
		assertThat(r.lines().get(0).lineTotal()).isEqualByComparingTo("11799.52");
	}

	@Test
	void workedExampleInter() {
		var r = GstCalculator.calculate(SupplyType.INTER, List.of(line("120", "83.33", "0", "18")));
		assertThat(r.igstTotal()).isEqualByComparingTo("1799.93");
		assertThat(r.cgstTotal()).isEqualByComparingTo("0.00");
		assertThat(r.exactTotal()).isEqualByComparingTo("11799.53");
		assertThat(r.roundOff()).isEqualByComparingTo("0.47");
		assertThat(r.grandTotal()).isEqualByComparingTo("11800.00");
	}

	@Test
	void supplyTypeFromStates() {
		assertThat(GstCalculator.supplyType("29", "29")).isEqualTo(SupplyType.INTRA);
		assertThat(GstCalculator.supplyType("29", "27")).isEqualTo(SupplyType.INTER);
	}

	@Test
	void multipleLinesAreSummed() {
		var r = GstCalculator.calculate(SupplyType.INTRA, List.of(line("1", "1000", "0", "18"), line("2", "500", "0", "12")));
		assertThat(r.lines()).hasSize(2);
		assertThat(r.taxableTotal()).isEqualByComparingTo("2000.00");
		assertThat(r.cgstTotal()).isEqualByComparingTo("150.00"); // 90 + 60
		assertThat(r.sgstTotal()).isEqualByComparingTo("150.00");
		assertThat(r.grandTotal()).isEqualByComparingTo("2300.00");
		assertThat(r.roundOff()).isEqualByComparingTo("0.00");
	}

	@Test
	void discountReducesTaxableValue() {
		var r = GstCalculator.calculate(SupplyType.INTER, List.of(line("1", "1000", "100", "18")));
		assertThat(r.taxableTotal()).isEqualByComparingTo("900.00");
		assertThat(r.igstTotal()).isEqualByComparingTo("162.00");
		assertThat(r.grandTotal()).isEqualByComparingTo("1062.00");
	}

	@Test
	void zeroRateLineHasNoTax() {
		var r = GstCalculator.calculate(SupplyType.INTRA, List.of(line("1", "500", "0", "0")));
		assertThat(r.cgstTotal()).isEqualByComparingTo("0.00");
		assertThat(r.grandTotal()).isEqualByComparingTo("500.00");
	}

	@Test
	void negativeTaxableIsRejected() {
		assertThatThrownBy(() -> GstCalculator.calculate(SupplyType.INTRA, List.of(line("1", "100", "150", "18"))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> GstCalculator.calculate(SupplyType.INTRA, List.of(line("-1", "100", "0", "18"))))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void halfUpAtPaiseBoundary() {
		// 0.05 * 10 / 100 = 0.005 -> 0.01 (HALF_UP); 0.04 * 10 / 100 = 0.004 -> 0.00
		var up = GstCalculator.calculate(SupplyType.INTER, List.of(line("1", "0.05", "0", "10")));
		assertThat(up.igstTotal()).isEqualByComparingTo("0.01");
		var down = GstCalculator.calculate(SupplyType.INTER, List.of(line("1", "0.04", "0", "10")));
		assertThat(down.igstTotal()).isEqualByComparingTo("0.00");
	}

	@Test
	void roundsGrandTotalHalfUpAtHalfRupee() {
		// exact 100.50 -> 101, round_off +0.50 ; exact 100.49 -> 100, round_off -0.49
		var half = GstCalculator.calculate(SupplyType.INTER, List.of(line("1", "100.50", "0", "0")));
		assertThat(half.grandTotal()).isEqualByComparingTo("101.00");
		assertThat(half.roundOff()).isEqualByComparingTo("0.50");
		var below = GstCalculator.calculate(SupplyType.INTER, List.of(line("1", "100.49", "0", "0")));
		assertThat(below.grandTotal()).isEqualByComparingTo("100.00");
		assertThat(below.roundOff()).isEqualByComparingTo("-0.49");
	}

	@Test
	void amountInWords() {
		var r = GstCalculator.calculate(SupplyType.INTRA, List.of(line("120", "83.33", "0", "18")));
		assertThat(r.amountInWords()).isEqualTo(com.operion.document.pdf.MoneyText.inWords(new BigDecimal("11800"), "INR"));
		assertThat(r.amountInWords()).startsWith("Rupees ").endsWith(" Only");
	}
}
