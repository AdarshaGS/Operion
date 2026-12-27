package com.operion.performance;

import java.math.BigDecimal;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A set of staff scored on the same metrics and held to the same eligibility rules. Staff belong to a group through
 * their designation; everyone else is in the organisation's default group, which cannot be deleted.
 */
@Getter
@Entity
@Table(name = "appraisal_groups", uniqueConstraints = @UniqueConstraint(name = "uq_appraisal_groups_org_name", columnNames = { "organisation_id", "name" }))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppraisalGroup extends TenantScopedEntity {

	@Column(nullable = false, length = 100)
	private String name;

	@Column(name = "is_default", nullable = false)
	private boolean isDefault;

	@Column(name = "min_score", nullable = false, precision = 5, scale = 2)
	private BigDecimal minScore;

	@Column(name = "min_metrics", nullable = false)
	private int minMetrics;

	@Column(name = "require_manager_rating", nullable = false)
	private boolean requireManagerRating;

	@Column(name = "raise_percent", precision = 5, scale = 2)
	private BigDecimal raisePercent;

	public AppraisalGroup(String name, boolean isDefault, BigDecimal minScore, int minMetrics, boolean requireManagerRating, BigDecimal raisePercent) {
		this.isDefault = isDefault;
		update(name, minScore, minMetrics, requireManagerRating, raisePercent);
	}

	/** The default group of an organisation that has none yet. */
	public static AppraisalGroup newDefault() {
		return new AppraisalGroup(GroupRules.DEFAULT_NAME, true, GroupRules.DEFAULT_MIN_SCORE, 1, true, null);
	}

	public void update(String name, BigDecimal minScore, int minMetrics, boolean requireManagerRating, BigDecimal raisePercent) {
		this.name = name;
		this.minScore = minScore;
		this.minMetrics = minMetrics;
		this.requireManagerRating = requireManagerRating;
		this.raisePercent = raisePercent;
	}

	public GroupRules rules() {
		return new GroupRules(getId(), name, minScore, minMetrics, requireManagerRating, raisePercent);
	}
}
