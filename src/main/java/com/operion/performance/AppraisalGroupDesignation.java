package com.operion.performance;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Puts one designation in one appraisal group. A designation is in at most one group. */
@Getter
@Entity
@Table(name = "appraisal_group_designations",
		uniqueConstraints = @UniqueConstraint(name = "uq_appraisal_group_designations_org_designation", columnNames = { "organisation_id", "designation_id" }))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppraisalGroupDesignation extends TenantScopedEntity {

	@Column(name = "group_id", nullable = false)
	private Long groupId;

	@Column(name = "designation_id", nullable = false)
	private Long designationId;

	public AppraisalGroupDesignation(Long groupId, Long designationId) {
		this.groupId = groupId;
		this.designationId = designationId;
	}
}
