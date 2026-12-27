package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;

/** The eligibility rule on its own: every unmet condition is a reason, in a fixed order, and the score is compared as shown. */
class EligibilityRuleTest {

	private static GroupRules rules(String minScore, int minMetrics, boolean requireRating) {
		return new GroupRules(1L, "Teachers", new BigDecimal(minScore), minMetrics, requireRating, null);
	}

	@Test
	void aPersonWhoMeetsEveryConditionIsEligibleWithNoReasons() {
		var result = EligibilityRule.evaluate(rules("80", 3, true), 85.0, 3, 4.0);

		assertThat(result.eligible()).isTrue();
		assertThat(result.reasons()).isEmpty();
	}

	@Test
	void noScoreIsOneReasonAndTheMetricCountIsNotListedBesideIt() {
		var result = EligibilityRule.evaluate(rules("80", 3, false), null, 0, null);

		assertThat(result.eligible()).isFalse();
		assertThat(result.reasons()).containsExactly("No score yet");
	}

	@Test
	void aScoreBelowTheMinimumNamesBothNumbersWithoutTrailingZeros() {
		assertThat(EligibilityRule.evaluate(rules("80.00", 1, false), 72.0, 2, null).reasons()).containsExactly("Score 72.0%, needs 80%");
		assertThat(EligibilityRule.evaluate(rules("82.5", 1, false), 72.04, 2, null).reasons()).containsExactly("Score 72.0%, needs 82.5%");
	}

	@Test
	void tooFewScoredMetricsIsAReason() {
		assertThat(EligibilityRule.evaluate(rules("80", 3, false), 90.0, 2, null).reasons()).containsExactly("2 metrics have scores, needs 3");
		assertThat(EligibilityRule.evaluate(rules("80", 3, false), 90.0, 1, null).reasons()).containsExactly("1 metric has a score, needs 3");
	}

	@Test
	void aMissingRatingIsAReasonOnlyWhenTheGroupRequiresOne() {
		assertThat(EligibilityRule.evaluate(rules("80", 1, true), 90.0, 1, null).reasons()).containsExactly("No manager rating");
		assertThat(EligibilityRule.evaluate(rules("80", 1, false), 90.0, 1, null).eligible()).isTrue();
	}

	@Test
	void everyUnmetConditionIsListedInTheFixedOrder() {
		var result = EligibilityRule.evaluate(rules("80", 3, true), 72.0, 2, null);

		assertThat(result.eligible()).isFalse();
		assertThat(result.reasons()).containsExactly("Score 72.0%, needs 80%", "2 metrics have scores, needs 3", "No manager rating");
		assertThat(EligibilityRule.evaluate(rules("80", 3, true), null, 0, null).reasons()).containsExactly("No score yet", "No manager rating");
	}

	@Test
	void theScoreIsRoundedHalfUpToOneDecimalBeforeComparing() {
		// 79.95 shows as 80.0 on screen, so it passes 80; 79.94 shows as 79.9 and does not.
		assertThat(EligibilityRule.evaluate(rules("80", 1, false), 79.95, 1, null).eligible()).isTrue();
		var below = EligibilityRule.evaluate(rules("80", 1, false), 79.94, 1, null);
		assertThat(below.eligible()).isFalse();
		assertThat(below.reasons()).containsExactly("Score 79.9%, needs 80%");
		assertThat(EligibilityRule.evaluate(rules("80", 1, false), 80.0, 1, null).eligible()).isTrue();
	}
}
