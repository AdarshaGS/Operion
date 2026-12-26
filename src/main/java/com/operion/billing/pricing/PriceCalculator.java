package com.operion.billing.pricing;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import com.operion.common.InvalidRequestException;

/** Pure price maths shared by the price-list preview, quotations and subscriptions. Every figure is rounded HALF_UP to the paise. */
public final class PriceCalculator {

	public static final int MAX_STUDENTS = 100_000;
	public static final BigDecimal MAX_DISCOUNT = new BigDecimal("90");

	private static final BigDecimal HUNDRED = new BigDecimal("100");

	private PriceCalculator() {
	}

	public record PackLine(String code, String name, boolean core, BigDecimal listPrice, BigDecimal agreedPrice, BigDecimal annualAmount) {
	}

	public record Quote(List<PackLine> packs, BigDecimal discountPercent, BigDecimal ratePerStudent, BigDecimal packsAnnual,
			BigDecimal minimumAnnual, BigDecimal minimumTopUp, BigDecimal yearlyValue, BigDecimal setupFee) {
	}

	/** The core pack is always included; an unknown pack code, a bad student count or a bad discount override is a 400. */
	public static Quote quote(PriceList list, Set<String> packCodes, int students, BigDecimal discountOverride) {
		if (students < 1 || students > MAX_STUDENTS) {
			throw new InvalidRequestException("Students must be between 1 and " + MAX_STUDENTS);
		}
		if (discountOverride != null && (discountOverride.signum() < 0 || discountOverride.compareTo(MAX_DISCOUNT) > 0)) {
			throw new InvalidRequestException("Discount must be between 0 and 90 percent");
		}
		Set<String> wanted = new LinkedHashSet<>(packCodes == null ? Set.of() : packCodes);
		for (String code : wanted) {
			if (list.getPacks().stream().noneMatch(p -> p.getCode().equals(code))) {
				throw new InvalidRequestException("Unknown pack: " + code);
			}
		}
		wanted.add(list.corePack().getCode());

		BigDecimal discount = discountOverride != null ? discountOverride : slabDiscount(list, students);
		BigDecimal factor = HUNDRED.subtract(discount);
		BigDecimal studentCount = BigDecimal.valueOf(students);

		List<PackLine> lines = new ArrayList<>();
		BigDecimal rate = BigDecimal.ZERO;
		BigDecimal packsAnnual = BigDecimal.ZERO;
		for (PriceListPack pack : list.getPacks()) {
			if (!wanted.contains(pack.getCode())) {
				continue;
			}
			BigDecimal agreed = r2(pack.getPricePerStudentPerYear().multiply(factor).divide(HUNDRED));
			BigDecimal annual = r2(studentCount.multiply(agreed));
			lines.add(new PackLine(pack.getCode(), pack.getName(), pack.isCore(), pack.getPricePerStudentPerYear(), agreed, annual));
			rate = rate.add(agreed);
			packsAnnual = packsAnnual.add(annual);
		}
		BigDecimal minimum = r2(list.getMinimumAnnualAmount());
		BigDecimal yearly = packsAnnual.max(minimum);
		return new Quote(lines, r2(discount), r2(rate), r2(packsAnnual), minimum, r2(yearly.subtract(packsAnnual)), r2(yearly),
				r2(list.getSetupFee()));
	}

	/** The slab with the largest minStudents at or below the student count, else 0. */
	public static BigDecimal slabDiscount(PriceList list, int students) {
		return list.getDiscountSlabs().stream().filter(s -> s.minStudents() <= students)
				.max((a, b) -> Integer.compare(a.minStudents(), b.minStudents())).map(PriceList.DiscountSlab::discountPercent)
				.orElse(BigDecimal.ZERO);
	}

	static BigDecimal r2(BigDecimal value) {
		return value.setScale(2, RoundingMode.HALF_UP);
	}
}
