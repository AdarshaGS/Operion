package com.operion.performance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * Decides whether a person meets their group's rules. Pure: the same inputs always give the same answer, so an open
 * cycle (live) and a closed one (stored at close) can never disagree about the rule itself. The score is compared as
 * shown on screen (one decimal, half up), so what a person reads and the result always agree.
 */
public final class EligibilityRule {

	private static final int SCORE_SCALE = 1;

	/** {@code reasons} lists every unmet condition, in a fixed order; it is empty when {@code eligible}. */
	public record Eligibility(boolean eligible, List<String> reasons) {
	}

	private EligibilityRule() {
	}

	/** The score as shown on screen: one decimal, rounded half up. Null when there is no score. */
	public static BigDecimal shown(Double score) {
		return score == null || score.isNaN() || score.isInfinite() ? null : BigDecimal.valueOf(score).setScale(SCORE_SCALE, RoundingMode.HALF_UP);
	}

	public static Eligibility evaluate(GroupRules rules, Double overallScore, int scoredMetrics, Double managerRating) {
		List<String> reasons = new ArrayList<>();
		BigDecimal score = shown(overallScore);
		if (score == null) {
			reasons.add("No score yet");
		} else {
			if (score.compareTo(rules.minScore()) < 0) {
				reasons.add("Score " + score.toPlainString() + "%, needs " + plain(rules.minScore()) + "%");
			}
			if (scoredMetrics < rules.minMetrics()) {
				reasons.add(scoredMetrics + (scoredMetrics == 1 ? " metric has a score, needs " : " metrics have scores, needs ") + rules.minMetrics());
			}
		}
		if (rules.requireManagerRating() && managerRating == null) {
			reasons.add("No manager rating");
		}
		return new Eligibility(reasons.isEmpty(), List.copyOf(reasons));
	}

	private static String plain(BigDecimal value) {
		BigDecimal stripped = value.stripTrailingZeros();
		return (stripped.scale() < 0 ? stripped.setScale(0) : stripped).toPlainString();
	}
}
