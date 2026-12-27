package com.operion.performance;

import java.math.BigDecimal;

/**
 * The rules of one appraisal group that decide eligibility: the lowest score, how many metrics must have a score,
 * whether a manager rating is needed, and the suggested raise. Stored with each frozen result, so a closed cycle keeps
 * the rules it was closed under. {@code id} is null for the in-memory default of an organisation with no default row.
 */
public record GroupRules(Long id, String name, BigDecimal minScore, int minMetrics, boolean requireManagerRating, BigDecimal raisePercent) {

	public static final String DEFAULT_NAME = "All staff";
	public static final BigDecimal DEFAULT_MIN_SCORE = BigDecimal.valueOf(80);

	/** What an organisation without a default group row is treated as: nothing tracked, a score of 80, one scored metric, a rating. */
	public static GroupRules inMemoryDefault() {
		return new GroupRules(null, DEFAULT_NAME, DEFAULT_MIN_SCORE, 1, true, null);
	}
}
